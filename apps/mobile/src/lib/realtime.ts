/**
 * Kết nối thời gian thực tới collab-service (Socket.IO). Màn hình chỉ dùng `realtime.on/emit/request`,
 * nên ở chế độ mock có thể thay bằng bộ giả lập trong bộ nhớ (src/mocks/collab.ts) mà không đổi UI.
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
  emit(event: string, payload: unknown, ack?: (response: any) => void): void;
  /** Đăng ký nghe sự kiện từ máy chủ; trả về hàm hủy. */
  subscribe(event: string, handler: Handler): () => void;
  onState(listener: (state: ConnectionState) => void): () => void;
}

/** Sự kiện màn hình đã đăng ký — gắn lại sau mỗi lần kết nối. */
const registered = new Set<string>();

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
      socket.on('connect_error', () => setState('offline'));
      socket.io.on('reconnect_attempt', () => setState('connecting'));
      // Nghe lại các sự kiện mà màn hình đã đăng ký trước khi kết nối.
      for (const event of registered) bind(event);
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

/** Cho phép chế độ mock thay transport (gọi một lần lúc khởi động, xem mocks/collab). */
export function setRealtimeTransport(next: RealtimeTransport) {
  transport = next;
}

function current(): RealtimeTransport {
  if (!transport) {
    transport = config.useMock ? mockTransport : socketTransport();
  }
  return transport;
}

export const realtime = {
  connect: (token: string) => current().connect(token),
  disconnect: () => current().disconnect(),
  on: (event: string, handler: Handler) => current().subscribe(event, handler),
  emit: (event: string, payload: unknown) => current().emit(event, payload),
  onState: (listener: (state: ConnectionState) => void) => current().onState(listener),
  /** Gửi và chờ ack `{ success, data, error }` của collab-service. */
  request<T>(event: string, payload: unknown): Promise<T> {
    return new Promise((resolve, reject) => {
      current().emit(event, payload, (response: { success?: boolean; data?: T; error?: string } | undefined) => {
        if (response?.success) resolve(response.data as T);
        else reject(new Error(response?.error || 'Thao tác chưa thành công. Vui lòng thử lại.'));
      });
    });
  },
};
