/** Quy tắc "đang học thật" cho trang học bài (dùng tính phút học và số sinh viên đang học). */

/** Gửi ping mỗi 60 giây khi sinh viên đang học. */
export const PRESENCE_PING_INTERVAL_MS = 60_000;

/** Không có thao tác chuột / phím / cuộn trong 2 phút thì coi như đã rời máy. */
export const PRESENCE_IDLE_AFTER_MS = 2 * 60_000;

export function isActivelyLearning(state: { visible: boolean; lastInteractionAt: number; videoPlaying?: boolean }, now: number): boolean {
  if (!state.visible) return false;
  // Đang xem video thì không cần thao tác chuột/phím.
  if (state.videoPlaying) return true;
  return now - state.lastInteractionAt <= PRESENCE_IDLE_AFTER_MS;
}
