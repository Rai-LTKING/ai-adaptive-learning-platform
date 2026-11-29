/**
 * Chính sách bộ nhớ đệm & làm mới dữ liệu cho React Query (thuần, dễ test).
 */
import type { Query } from '@tanstack/react-query';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** Dữ liệu ít đổi giữ "tươi" lâu hơn để chuyển tab không tải lại; mặc định 30s. */
const STALE_BY_ROOT: Record<string, number> = {
  categories: 10 * MINUTE,
  courses: 5 * MINUTE,
  course: 5 * MINUTE,
  lesson: 5 * MINUTE,
  'teaching-courses': 2 * MINUTE,
  grades: 2 * MINUTE,
  transcript: 2 * MINUTE,
  mastery: 2 * MINUTE,
  'admin-courses': 2 * MINUTE,
};
export const DEFAULT_STALE_MS = 30 * SECOND;

export function staleTimeFor(queryKey: readonly unknown[]): number {
  return STALE_BY_ROOT[String(queryKey[0])] ?? DEFAULT_STALE_MS;
}

/** Truy vấn được lưu xuống máy để mở app (kể cả khi offline) thấy ngay nội dung đã tải, không phải màn chờ. */
const PERSISTED_ROOTS = new Set([
  'my-courses', 'course', 'lesson', 'calendar', 'grades', 'transcript', 'notifications', 'analytics-me',
  'categories', 'assignments', 'assignment', 'conversations', 'workspaces', 'teaching-courses', 'instructor-overview', 'grading-queue',
]);
export const PERSIST_MAX_AGE_MS = 24 * 60 * MINUTE;
/** Đổi giá trị này khi shape dữ liệu lưu trên máy thay đổi để bỏ cache cũ. */
export const PERSIST_BUSTER = 'v1';

export function shouldPersistQuery(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  return query.state.status === 'success' && PERSISTED_ROOTS.has(String(query.queryKey[0]));
}

/**
 * Nhịp hỏi lại có giãn dần cho việc chờ máy chủ xử lý (chấm bài, AI tạo nội dung): 3s, 6s, 12s… tối đa `max`,
 * dừng hẳn sau `giveUpMs` kể từ lần hỏi đầu (người dùng kéo để tải lại nếu cần).
 */
export function backoffInterval(fetchCount: number, firstFetchAt: number, now: number, { base = 3 * SECOND, max = 12 * SECOND, giveUpMs = 5 * MINUTE } = {}): number | false {
  if (now - firstFetchAt > giveUpMs) return false;
  const step = Math.max(0, fetchCount - 1);
  return Math.min(max, base * 2 ** Math.min(step, 10));
}

/**
 * Nhịp polling dự phòng: chỉ khi màn đang hiển thị, và với dữ liệu đã có sự kiện realtime thì chỉ khi socket mất
 * kết nối (socket online đã tự làm mới qua sự kiện).
 */
export function pollInterval(base: number, { focused, realtimeOnline, coveredByRealtime }: { focused: boolean; realtimeOnline: boolean; coveredByRealtime: boolean }): number | false {
  if (!focused) return false;
  if (coveredByRealtime && realtimeOnline) return false;
  return base;
}

/**
 * Lúc app bắt đầu chờ một tác vụ AI (để dừng hỏi lại sau một lúc). Tính bằng giờ của máy khi thấy tác vụ lần đầu, không dựa
 * vào `created_at` của server: trước đây giờ server không kèm múi giờ bị hiểu lệch 7 tiếng, app tưởng tác vụ đã quá hạn
 * chờ nên ngừng hỏi lại và kẹt ở "Đang xếp hàng…" dù server đã làm xong.
 */
const firstSeenAt = new Map<string, number>();
export function jobStartedAt(jobId: string, now = Date.now()): number {
  if (!firstSeenAt.has(jobId)) firstSeenAt.set(jobId, now);
  return firstSeenAt.get(jobId) as number;
}
