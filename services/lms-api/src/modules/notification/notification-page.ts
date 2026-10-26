export const NOTIFICATION_PAGE_DEFAULT = 30;
export const NOTIFICATION_PAGE_MAX = 100;

/**
 * Trang thông báo: `limit` trong [1, 100] (trước đây ?limit=100000 trả toàn bộ); con trỏ `before` (created_at của
 * thông báo cuối trang trước) kèm `before_id` để không bỏ sót thông báo tạo cùng mili-giây.
 */
export function notificationPage(query: { limit?: unknown; before?: unknown; before_id?: unknown }) {
  const parsed = Number.parseInt(String(query.limit ?? ''), 10);
  const take = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, NOTIFICATION_PAGE_MAX) : NOTIFICATION_PAGE_DEFAULT;
  const before = typeof query.before === 'string' && query.before ? new Date(query.before) : null;
  if (!before || Number.isNaN(before.getTime())) return { take, cursor: null };
  const beforeId = typeof query.before_id === 'string' && query.before_id ? query.before_id : null;
  return {
    take,
    cursor: beforeId ? { OR: [{ created_at: { lt: before } }, { created_at: before, id: { lt: beforeId } }] } : { created_at: { lt: before } },
  };
}
