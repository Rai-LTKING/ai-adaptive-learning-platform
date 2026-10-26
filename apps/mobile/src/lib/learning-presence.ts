/** Quy tắc "đang học thật" (giống web apps/web/lib/learning-presence.ts) cho số phút học và "Đang học: N". */

/** Gửi `learning:ping` mỗi 60 giây khi sinh viên đang học. */
export const PRESENCE_PING_INTERVAL_MS = 60_000;

/** Không chạm / cuộn / xem video trong 2 phút thì coi như đã rời máy. */
export const PRESENCE_IDLE_AFTER_MS = 2 * 60_000;

/** App ở tiền cảnh, màn bài học đang mở và có hoạt động (chạm, cuộn, nhịp xem video) trong 2 phút gần nhất. */
export function isActivelyLearning(state: { foreground: boolean; lastActivityAt: number }, now: number): boolean {
  if (!state.foreground) return false;
  return now - state.lastActivityAt <= PRESENCE_IDLE_AFTER_MS;
}
