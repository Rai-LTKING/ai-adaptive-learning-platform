/**
 * Khi một người rời/bị xóa khỏi nhóm hoặc cuộc trò chuyện: đưa mọi socket của họ ra khỏi phòng ngay và quên quyền đã
 * cache (createAccessCache giữ "được phép" 5 phút), để họ không còn nhận tin hay gửi sự kiện vào phòng cũ.
 */
import type { Server } from 'socket.io';
import type { AccessCache } from './access.service';

const cachesByUser = new Map<string, Set<Pick<AccessCache, 'forget'>>>();

/** Gắn cache quyền của một socket; trả hàm gỡ khi socket ngắt. */
export function trackAccessCache(userId: string, cache: Pick<AccessCache, 'forget'>): () => void {
  let set = cachesByUser.get(userId);
  if (!set) cachesByUser.set(userId, (set = new Set()));
  set.add(cache);
  return () => {
    set!.delete(cache);
    if (set!.size === 0) cachesByUser.delete(userId);
  };
}

/** `rooms` là tên phòng Socket.IO (`workspace:<id>`, `conv:<id>`) — trùng khóa của cache quyền. */
export function revokeRoomAccess(io: Pick<Server, 'in'> | null | undefined, userId: string, rooms: (string | null | undefined)[]): void {
  const targets = rooms.filter((room): room is string => !!room);
  if (!targets.length) return;
  for (const cache of cachesByUser.get(userId) ?? []) for (const room of targets) cache.forget(room);
  if (io) io.in(`user:${userId}`).socketsLeave(targets);
}

/** Sự kiện từ lms-api (bridge `collab:sync`) báo xóa thành viên → phòng cần thu hồi. */
export function roomsRevokedBySync(event: string, data: unknown): { userId: string; rooms: string[] } | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { userId?: unknown; workspaceId?: unknown; conversationId?: unknown };
  if (typeof d.userId !== 'string') return null;
  if (event === 'member_removed' && typeof d.workspaceId === 'string') return { userId: d.userId, rooms: [`workspace:${d.workspaceId}`] };
  if (event === 'conversation_member_removed' && typeof d.conversationId === 'string') return { userId: d.userId, rooms: [`conv:${d.conversationId}`] };
  return null;
}
