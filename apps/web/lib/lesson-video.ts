/** Tiện ích cho trình phát video bài học: được tua lùi, không tua vượt phần đã xem (giống mobile). */

export interface VideoProgressSummary {
  watched_seconds: number;
  duration_seconds: number;
  last_position: number;
  required_ratio: number;
  requirement_met: boolean;
}

/** Khoảng chênh thời gian tối đa giữa hai lần đo vẫn được coi là phát bình thường (không phải tua). */
export const MAX_NATURAL_STEP_SECONDS = 1.5;

export function youtubeVideoId(url: string): string | null {
  const trimmed = url.trim();
  const match = trimmed.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|v\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  return match ? match[1] : null;
}

export function formatClock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = hours ? String(minutes).padStart(2, '0') : String(minutes);
  return `${hours ? `${hours}:` : ''}${mm}:${String(seconds).padStart(2, '0')}`;
}

/** Thời gian xem thật giữa hai lần đo: chỉ tính khi video chạy tiến bình thường, bỏ qua các cú nhảy. */
export function naturalWatchDelta(previousTime: number, currentTime: number): number {
  const delta = currentTime - previousTime;
  return delta > 0 && delta <= MAX_NATURAL_STEP_SECONDS ? delta : 0;
}

/** Vị trí phát vượt quá mốc đã xem tới: coi là tua tới. Tua lùi luôn được phép. */
export function isSkipAhead(maxReached: number, currentTime: number): boolean {
  return currentTime > maxReached + MAX_NATURAL_STEP_SECONDS;
}

export function watchedPercent(progress: Pick<VideoProgressSummary, 'watched_seconds' | 'duration_seconds'> | null): number {
  if (!progress || progress.duration_seconds <= 0) return 0;
  return Math.min(100, Math.floor((progress.watched_seconds / progress.duration_seconds) * 100));
}

/** Tiếp tục từ chỗ đã xem, trừ khi gần hết video (khi đó xem lại từ đầu). */
export function resumePosition(lastPosition: number, duration: number): number {
  if (!(lastPosition > 1) || !(duration > 0) || lastPosition >= duration - 2) return 0;
  return lastPosition;
}
