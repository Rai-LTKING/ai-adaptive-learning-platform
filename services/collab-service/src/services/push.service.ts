/**
 * Thông báo đẩy khi app đã tắt (Expo Push → FCM): tin nhắn mới và mọi thông báo trong chuông (nhắc hạn nộp bài,
 * chấm điểm, lịch học…). Mọi `notification:new` của các service đều đi qua collab-service, nên chỉ gửi đẩy ở đây.
 *
 * - Token lưu ở bảng `push_tokens` (tự tạo khi khởi động nếu DB chưa chạy migration).
 * - Chạy nhiều instance: sự kiện từ Redis tới mọi instance, khóa Redis `push:sent:<id>` bảo đảm mỗi thông báo chỉ đẩy 1 lần.
 * - `PUSH_NOTIFICATIONS=off` để tắt; `EXPO_ACCESS_TOKEN` nếu bật "Enhanced push security" trên Expo.
 */
import { randomUUID } from 'crypto';
import { prisma } from '../prisma';
import { pubClient, redisAvailable } from '../redis';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_BATCH = 100;

export type PushChannel = 'messages' | 'reminders' | 'default';

export interface PushPayload {
  title: string;
  body: string;
  /** Kênh Android (app tạo sẵn): tin nhắn / nhắc hạn hiện nổi trên màn hình. */
  channelId: PushChannel;
  /** App đọc khi người dùng chạm: `href` là route của app, `link_url` là link web của thông báo. */
  data: { href?: string; link_url?: string | null; notification_id?: string };
}

export interface ExpoMessage extends PushPayload {
  to: string;
  sound: 'default';
  priority: 'high';
}

export function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token) && token.length <= 255;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function buildMessages(tokens: string[], payload: PushPayload): ExpoMessage[] {
  return [...new Set(tokens)].map((to) => ({ to, sound: 'default', priority: 'high', ...payload, title: clip(payload.title, 120), body: clip(payload.body, 240) }));
}

const URGENT_TYPES = new Set(['ASSIGNMENT_DUE', 'REMINDER', 'CLASS_SESSION_REMINDER']);
export function notificationPayload(n: { id: string; title: string; message: string; type?: string | null; link_url?: string | null }): PushPayload {
  return {
    title: n.title,
    body: n.message,
    channelId: n.type && URGENT_TYPES.has(n.type) ? 'reminders' : 'default',
    data: { link_url: n.link_url ?? null, notification_id: n.id },
  };
}

export function messagePreview(msg: { type?: string | null; message?: string | null; file_name?: string | null }): string {
  switch (msg.type) {
    case 'IMAGE':
      return 'Đã gửi một ảnh';
    case 'AUDIO':
      return 'Đã gửi một tin nhắn thoại';
    case 'FILE':
      return msg.file_name ? `Đã gửi tệp ${msg.file_name}` : 'Đã gửi một tệp';
    case 'POLL':
      return 'Đã tạo một bình chọn';
    default:
      return (msg.message ?? '').replace(/\s+/g, ' ').trim() || 'Tin nhắn mới';
  }
}

export function messagePayload(
  msg: { conversation_id: string; type?: string | null; message?: string | null; file_name?: string | null; user?: { full_name?: string | null } | null },
  conversation: { type: string; title?: string | null; workspace?: { name: string } | null },
): PushPayload {
  const sender = msg.user?.full_name || 'Tin nhắn mới';
  const preview = messagePreview(msg);
  const group = conversation.type === 'GROUP';
  return {
    title: group ? conversation.title || conversation.workspace?.name || 'Nhóm chat' : sender,
    body: group ? `${sender}: ${preview}` : preview,
    channelId: 'messages',
    data: { href: `/chat/${msg.conversation_id}` },
  };
}

/** Thành viên cần nhận đẩy: đang hoạt động, không phải người gửi, không tắt thông báo (hoặc đã hết hạn tắt). */
export function messageRecipients(
  members: { user_id: string; status: string; is_muted: boolean; mute_until: Date | null }[],
  senderId: string,
  now = new Date(),
): string[] {
  return members
    .filter((m) => m.user_id !== senderId && m.status === 'ACTIVE' && !(m.is_muted && (!m.mute_until || m.mute_until > now)))
    .map((m) => m.user_id);
}

/** Ticket lỗi `DeviceNotRegistered` = app đã gỡ / token hết hạn: xóa token tương ứng. */
export function staleTokens(messages: { to: string }[], tickets: { status?: string; details?: { error?: string } }[]): string[] {
  return tickets.flatMap((t, i) => (t?.status === 'error' && t.details?.error === 'DeviceNotRegistered' && messages[i] ? [messages[i].to] : []));
}

// ---------------------------------------------------------------- lưu token

let tableReady: Promise<void> | null = null;

/** Cùng câu lệnh với migration 202611290001_push_tokens (idempotent). */
export function ensurePushTable(): Promise<void> {
  tableReady ??= (async () => {
    const statements = [
      `CREATE TABLE IF NOT EXISTS "push_tokens" ("id" TEXT NOT NULL, "user_id" TEXT NOT NULL, "token" TEXT NOT NULL, "platform" TEXT NOT NULL DEFAULT 'android', "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL, CONSTRAINT "push_tokens_pkey" PRIMARY KEY ("id"))`,
      `CREATE UNIQUE INDEX IF NOT EXISTS "push_tokens_token_key" ON "push_tokens"("token")`,
      `CREATE INDEX IF NOT EXISTS "push_tokens_user_id_idx" ON "push_tokens"("user_id")`,
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_tokens_user_id_fkey') THEN ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$`,
    ];
    for (const sql of statements) await prisma.$executeRawUnsafe(sql);
  })().catch((error) => {
    tableReady = null;
    console.warn('⚠️ [Push] Không tạo được bảng push_tokens:', error?.message ?? error);
  });
  return tableReady;
}

export async function registerPushToken(userId: string, token: string, platform: string): Promise<void> {
  await ensurePushTable();
  await prisma.push_Tokens.upsert({
    where: { token },
    create: { id: randomUUID(), user_id: userId, token, platform },
    update: { user_id: userId, platform },
  });
}

export async function removePushToken(userId: string, token: string): Promise<void> {
  await ensurePushTable();
  await prisma.push_Tokens.deleteMany({ where: { token, user_id: userId } });
}

// ---------------------------------------------------------------- gửi

const enabled = () => process.env.PUSH_NOTIFICATIONS !== 'off';

/** Chỉ một instance gửi cho mỗi khóa (thông báo / tin nhắn). Không có Redis thì luôn gửi. */
async function claim(key: string | undefined): Promise<boolean> {
  if (!key || !redisAvailable || !pubClient) return true;
  try {
    return (await pubClient.set(`push:sent:${key}`, '1', 'EX', 600, 'NX')) === 'OK';
  } catch {
    return true;
  }
}

async function postToExpo(messages: ExpoMessage[]): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  for (const batch of chunk(messages, EXPO_BATCH)) {
    const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(batch), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      console.warn(`⚠️ [Push] Expo trả ${res.status}: ${(await res.text()).slice(0, 200)}`);
      continue;
    }
    const json = (await res.json()) as { data?: { status?: string; details?: { error?: string } }[] };
    const stale = staleTokens(batch, json.data ?? []);
    if (stale.length) await prisma.push_Tokens.deleteMany({ where: { token: { in: stale } } });
  }
}

/** Gửi đẩy tới mọi thiết bị của các người dùng; lỗi chỉ ghi log (không làm hỏng luồng gửi tin / tạo thông báo). */
export async function sendPushToUsers(userIds: string[], payload: PushPayload | null, dedupeKey?: string): Promise<void> {
  if (!enabled() || !payload || !userIds.length) return;
  try {
    if (!(await claim(dedupeKey))) return;
    await ensurePushTable();
    const rows = await prisma.push_Tokens.findMany({ where: { user_id: { in: [...new Set(userIds)] } }, select: { token: true } });
    if (!rows.length) return;
    await postToExpo(buildMessages(rows.map((r) => r.token), payload));
  } catch (error: any) {
    console.warn('⚠️ [Push] Gửi thông báo đẩy lỗi:', error?.message ?? error);
  }
}

/** `notification:new` gửi tới phòng `user:<id>` (từ service nào cũng vậy) → đẩy tới thiết bị của người đó. */
export function pushForRoomEvent(room: string, event: string, data: any): void {
  if (event !== 'notification:new' || !room.startsWith('user:') || !data?.id) return;
  void sendPushToUsers([room.slice('user:'.length)], notificationPayload(data), `n:${data.id}`);
}

/** Tin nhắn mới trong cuộc trò chuyện → đẩy tới các thành viên khác (bỏ người đã tắt thông báo). */
export async function pushForMessage(msg: {
  id: string;
  conversation_id: string | null;
  user_id: string;
  type?: string | null;
  message?: string | null;
  file_name?: string | null;
  user?: { full_name?: string | null } | null;
}): Promise<void> {
  if (!enabled() || !msg.conversation_id || msg.type === 'SYSTEM') return;
  try {
    const conversation = await prisma.direct_Conversations.findUnique({
      where: { id: msg.conversation_id },
      select: { type: true, title: true, workspace: { select: { name: true } }, members: { select: { user_id: true, status: true, is_muted: true, mute_until: true } } },
    });
    if (!conversation) return;
    const recipients = messageRecipients(conversation.members, msg.user_id);
    await sendPushToUsers(recipients, messagePayload({ ...msg, conversation_id: msg.conversation_id }, conversation), `m:${msg.id}`);
  } catch (error: any) {
    console.warn('⚠️ [Push] Đẩy tin nhắn lỗi:', error?.message ?? error);
  }
}
