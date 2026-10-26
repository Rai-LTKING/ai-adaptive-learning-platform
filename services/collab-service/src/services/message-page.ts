export const MESSAGE_PAGE_DEFAULT = 60;
export const MESSAGE_PAGE_MAX = 100;

/**
 * Trang lịch sử tin nhắn: `limit` bị chặn trong [1, 100]; con trỏ `before` (thời điểm gửi) kèm `beforeId`
 * để không bỏ sót các tin gửi cùng một mili-giây khi tải trang trước.
 */
export function messagePage(query: { limit?: unknown; before?: unknown; beforeId?: unknown }, defaultLimit = MESSAGE_PAGE_DEFAULT) {
  const parsed = Number.parseInt(String(query.limit ?? ''), 10);
  const take = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, MESSAGE_PAGE_MAX) : defaultLimit;
  const before = typeof query.before === 'string' && query.before ? new Date(query.before) : null;
  if (!before || Number.isNaN(before.getTime())) return { take, cursor: null };
  const beforeId = typeof query.beforeId === 'string' && query.beforeId ? query.beforeId : null;
  const cursor = beforeId ? { OR: [{ sent_at: { lt: before } }, { sent_at: before, id: { lt: beforeId } }] } : { sent_at: { lt: before } };
  return { take, cursor };
}
