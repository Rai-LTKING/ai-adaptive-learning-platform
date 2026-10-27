/**
 * Kết nối thời gian thực tới collab-service (Socket.IO). Màn hình chỉ dùng `realtime.on/emit/request/join`,
 * nên ở chế độ mock có thể thay bằng bộ giả lập trong bộ nhớ (src/mocks/collab.ts) mà không đổi UI.
 *
 * Lớp `realtime` lo các việc mà từng màn không nên tự làm:
 *  - Phòng (workspace / cuộc trò chuyện) được đếm tham chiếu: hai màn cùng mở một workspace (Chat + Kanban)
 *    thì màn này đóng không kéo màn kia ra khỏi phòng; mỗi lần kết nối (lại) tự vào lại mọi phòng đang mở.
 *  - Sự kiện gửi lúc chưa kết nối được xếp hàng và gửi khi có kết nối (trừ sự kiện tạm thời như "đang gõ").
 *  - Đổi token tại chỗ, không tạo lại socket; máy chủ báo token hết hạn thì gọi `onAuthError` để làm mới.
 */
import { io, type Socket } from 'socket.io-client';
import { mockTransport } from '@/mocks/collab';
import { config } from './config';
import { Emitter } from './emitter';

type Handler = (payload: any) => void;
export type ConnectionState = 'offline' | 'connecting' | 'online';

export interface RealtimeTransport {
  connect(token: string): void;
  disconnect(): void;
  /** Token mới cho lần bắt tay tiếp theo; nối lại nếu đang mất kết nối. Không cắt kết nối đang chạy. */
  setToken?(token: string): void;
  /** App chạy nền lâu: ngắt tạm, giữ nguyên đăng ký; `resume` nối lại. */
  pause?(): void;
  resume?(): void;
  emit(event: string, payload: unknown, ack?: (response: any) => void): void;
  /** Đăng ký nghe sự kiện từ máy chủ; trả về hàm hủy. */
  subscribe(event: string, handler: Handler): () => void;
  onState(listener: (state: ConnectionState) => void): () => void;
}

/** Sự kiện màn hình đã đăng ký — gắn lại sau mỗi lần kết nối. */
const registered = new Set<string>();
let authErrorHandler: (() => void) | null = null;

/** Thông điệp collab-service trả khi token sai / hết hạn lúc bắt tay. */
export function isAuthConnectError(message: string | undefined): boolean {
  return !!message && /invalid or expired token|authentication token required|session revoked/i.test(message);
}

function socketTransport(): RealtimeTransport {
  let socket: Socket | null = null;
  const local = new Emitter();
  const listeners = new Set<(state: ConnectionState) => void>();
  const setState = (state: ConnectionState) => listeners.forEach((l) => l(state));
  const bound = new Set<string>();

  const bind = (event: string) => {
    if (!socket || bound.has(event)) return;
    bound.add(event);
    socket.on(event, (payload: unknown) => local.emit(event, payload));
  };

  return {
    connect(token) {
      if (socket) socket.disconnect();
      bound.clear();
      setState('connecting');
      socket = io(config.collabUrl, { auth: { token }, transports: ['websocket'], reconnectionDelayMax: 10_000 });
      socket.on('connect', () => setState('online'));
      socket.on('disconnect', () => setState('offline'));
      socket.on('connect_error', (error: Error) => {
        setState('offline');
        // Lỗi xác thực từ middleware: socket.io không tự thử lại, cần token mới rồi setToken() sẽ nối lại.
        if (isAuthConnectError(error?.message)) authErrorHandler?.();
      });
      socket.io.on('reconnect_attempt', () => setState('connecting'));
      // Nghe lại các sự kiện mà màn hình đã đăng ký trước khi kết nối.
      for (const event of registered) bind(event);
    },
    setToken(token) {
      if (!socket) return;
      socket.auth = { token };
      if (!socket.active) {
        setState('connecting');
        socket.connect();
      }
    },
    pause() {
      socket?.disconnect();
    },
    resume() {
      if (socket && !socket.active) {
        setState('connecting');
        socket.connect();
      }
    },
    disconnect() {
      socket?.disconnect();
      socket = null;
      bound.clear();
      setState('offline');
    },
    emit(event, payload, ack) {
      if (!socket?.connected) {
        ack?.({ success: false, error: 'Mất kết nối máy chủ trò chuyện. Đang thử kết nối lại…' });
        return;
      }
      if (ack) socket.timeout(10_000).emit(event, payload, (err: Error | null, response: unknown) => ack(err ? { success: false, error: 'Máy chủ không phản hồi. Vui lòng thử lại.' } : response));
      else socket.emit(event, payload);
    },
    subscribe(event, handler) {
      registered.add(event);
      bind(event);
      return local.on(event, handler);
    },
    onState(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let transport: RealtimeTransport | null = null;

/** Cho phép chế độ mock / test thay transport (gọi trước khi dùng `realtime`). */
export function setRealtimeTransport(next: RealtimeTransport) {
  transport = next;
  tracking = null;
  state = 'offline';
}

function current(): RealtimeTransport {
  if (!transport) {
    transport = config.useMock ? mockTransport : socketTransport();
  }
  return transport;
}

// ---------------------------------------------------------------- phòng & hàng đợi

export type RoomKind = 'workspace' | 'conversation';
const ROOM_EVENTS: Record<RoomKind, { join: string; leave: string; key: string }> = {
  workspace: { join: 'join_workspace', leave: 'leave_workspace', key: 'workspaceId' },
  conversation: { join: 'join_conversation', leave: 'leave_conversation', key: 'conversationId' },
};

/** Sự kiện chỉ có nghĩa ngay lúc đó — mất kết nối thì bỏ, không gửi bù. */
const VOLATILE = new Set(['typing_start', 'typing_stop', 'learning:ping', 'learning:leave']);
export const QUEUE_LIMIT = 50;

let state: ConnectionState = 'offline';
let tracking: (() => void) | null = null;
const rooms = new Map<string, { kind: RoomKind; id: string; count: number }>();
const queue: Array<{ event: string; payload: unknown }> = [];

function sendJoin(kind: RoomKind, id: string, join: boolean) {
  const spec = ROOM_EVENTS[kind];
  current().emit(join ? spec.join : spec.leave, { [spec.key]: id });
}

/** Theo dõi trạng thái kết nối: mỗi lần online thì vào lại phòng đang mở rồi gửi hàng đợi. */
function ensureTracking() {
  if (tracking) return;
  tracking = current().onState((next) => {
    const cameOnline = next === 'online' && state !== 'online';
    state = next;
    if (!cameOnline) return;
    for (const room of rooms.values()) sendJoin(room.kind, room.id, true);
    const pending = queue.splice(0, queue.length);
    for (const item of pending) current().emit(item.event, item.payload);
  });
}

export const realtime = {
  connect: (token: string) => {
    ensureTracking();
    current().connect(token);
  },
  disconnect: () => {
    queue.length = 0;
    current().disconnect();
  },
  setToken: (token: string) => current().setToken?.(token),
  pause: () => current().pause?.(),
  resume: () => current().resume?.(),
  on: (event: string, handler: Handler) => current().subscribe(event, handler),
  /** Gửi không cần ack. Chưa kết nối: sự kiện thường vào hàng đợi (tối đa QUEUE_LIMIT), sự kiện tạm thời bị bỏ. */
  emit: (event: string, payload: unknown) => {
    ensureTracking();
    if (state === 'online') return current().emit(event, payload);
    if (VOLATILE.has(event)) return;
    if (queue.length >= QUEUE_LIMIT) queue.shift();
    queue.push({ event, payload });
  },
  /** Vào phòng (đếm tham chiếu); trả về hàm rời phòng. Gọi nhiều lần cho cùng phòng chỉ gửi join một lần. */
  join: (kind: RoomKind, id: string): (() => void) => {
    ensureTracking();
    const key = `${kind}:${id}`;
    const room = rooms.get(key);
    if (room) room.count += 1;
    else {
      rooms.set(key, { kind, id, count: 1 });
      if (state === 'online') sendJoin(kind, id, true);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const entry = rooms.get(key);
      if (!entry) return;
      entry.count -= 1;
      if (entry.count > 0) return;
      rooms.delete(key);
      if (state === 'online') sendJoin(kind, id, false);
    };
  },
  onState: (listener: (state: ConnectionState) => void) => current().onState(listener),
  /** Máy chủ từ chối token lúc bắt tay (hết hạn): RealtimeBridge làm mới token rồi gọi setToken. */
  onAuthError: (handler: (() => void) | null) => {
    authErrorHandler = handler;
  },
  /** Gửi và chờ ack `{ success, data, error }` của collab-service. */
  request<T>(event: string, payload: unknown): Promise<T> {
    return new Promise((resolve, reject) => {
      current().emit(event, payload, (response: { success?: boolean; data?: T; error?: string } | undefined) => {
        if (response?.success) resolve(response.data as T);
        else reject(new Error(response?.error || 'Thao tác chưa thành công. Vui lòng thử lại.'));
      });
    });
  },
  /** Chỉ dùng cho test: số phòng đang mở và độ dài hàng đợi. */
  debug: () => ({ rooms: [...rooms.entries()].map(([key, r]) => ({ key, count: r.count })), queued: queue.length, state }),
};
