/**
 * Chính sách bộ nhớ đệm & làm mới dữ liệu cho TanStack Query trên web (thuần, dễ test). Cùng tư tưởng với
 * apps/mobile/src/lib/query-policy.ts: dữ liệu ít đổi giữ "tươi" lâu để chuyển trang không tải lại.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const STALE_BY_ROOT: Record<string, number> = {
  categories: 10 * MINUTE,
  'teaching-courses': 2 * MINUTE,
  'teaching-quizzes': 2 * MINUTE,
  'my-courses': 1 * MINUTE,
  'my-daily': 5 * MINUTE,
  course: 1 * MINUTE,
  'enroll-status': 30 * SECOND,
  lesson: 30 * SECOND,
  upcoming: 1 * MINUTE,
  'admin-users': 1 * MINUTE,
  profile: 2 * MINUTE,
  transcript: 2 * MINUTE,
};
export const DEFAULT_STALE_MS = 30 * SECOND;

/** Các nhóm khóa có staleTime riêng, để QueryClient đăng ký bằng setQueryDefaults. */
export function staleRoots(): Array<[string, number]> {
  return Object.entries(STALE_BY_ROOT);
}

export function staleTimeFor(queryKey: readonly unknown[]): number {
  return STALE_BY_ROOT[String(queryKey[0])] ?? DEFAULT_STALE_MS;
}

/** Lỗi 4xx (thiếu quyền, không tìm thấy, dữ liệu sai) thử lại cũng vô ích; lỗi mạng / 5xx thử lại tối đa 2 lần. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) return false;
  return failureCount < 2;
}

export function retryDelay(attempt: number): number {
  return Math.min(8 * SECOND, 1000 * 2 ** attempt);
}
