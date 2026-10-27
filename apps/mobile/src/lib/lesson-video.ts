/** Tiện ích cho trình phát video bài học: tua lùi được, không tua vượt phần đã xem (cùng luật với web). */

export interface VideoProgressSummary {
  watched_seconds: number;
  duration_seconds: number;
  last_position: number;
  required_ratio: number;
  requirement_met: boolean;
}

/** Khoảng chênh thời gian tối đa giữa hai lần đo vẫn được coi là phát bình thường (không phải tua). */
export const MAX_NATURAL_STEP_SECONDS = 1.5;
/** Chu kỳ gửi heartbeat — giống web. */
export const HEARTBEAT_MS = 8000;
/** Backend nhận tối đa 60 giây cho mỗi lần gửi. */
export const MAX_HEARTBEAT_SECONDS = 60;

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

/** Vị trí phát lệch khỏi mốc được phép (đã xem tới) quá xa theo cả hai chiều: coi là tua. */
export function isSeekAttempt(allowedTime: number, currentTime: number): boolean {
  return Math.abs(currentTime - allowedTime) > MAX_NATURAL_STEP_SECONDS;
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

/**
 * Theo dõi thời gian xem "tự nhiên" và chặn tua tới phần chưa xem.
 * Được phép tua lùi; tua tới quá mốc đã xem sẽ bị kéo về `maxReached`.
 */
export class WatchTracker {
  private lastTime: number;
  private pendingSeconds = 0;
  maxReached: number;

  constructor(startAt = 0, alreadyWatchedUntil = 0) {
    this.lastTime = startAt;
    this.maxReached = Math.max(startAt, alreadyWatchedUntil);
  }

  /** Gọi mỗi lần cập nhật thời gian. Trả về vị trí cần kéo về nếu phát hiện tua tới. */
  tick(currentTime: number, playing: boolean): { snapBackTo: number | null } {
    if (currentTime > this.maxReached + MAX_NATURAL_STEP_SECONDS) {
      this.lastTime = this.maxReached;
      return { snapBackTo: this.maxReached };
    }
    if (playing) {
      const delta = naturalWatchDelta(this.lastTime, currentTime);
      this.pendingSeconds += delta;
      if (delta > 0) this.maxReached = Math.max(this.maxReached, currentTime);
    }
    this.lastTime = currentTime;
    return { snapBackTo: null };
  }

  get pending(): number {
    return this.pendingSeconds;
  }

  /** Lấy phần thời gian để gửi (tối đa 60s); phần dư giữ lại cho lần sau. */
  take(): number {
    const delta = Math.min(MAX_HEARTBEAT_SECONDS, this.pendingSeconds);
    this.pendingSeconds -= delta;
    return Math.round(delta * 100) / 100;
  }

  /** Gửi thất bại: cộng trả lại để lần sau gửi bù. */
  restore(delta: number): void {
    this.pendingSeconds += delta;
  }
}
