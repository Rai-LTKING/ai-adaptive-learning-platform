/** Bù trễ mạng: ứng dụng tự nộp đúng lúc hết giờ nên yêu cầu có thể tới server muộn vài giây. */
export const DEADLINE_GRACE_MS = 30_000;

/** Hạn nộp của một lượt làm, chốt ngay khi bắt đầu. time_limit <= 0 → không giới hạn thời gian. */
export function attemptDeadline(startedAt: Date, timeLimitMinutes: number | null | undefined): Date | null {
  if (!timeLimitMinutes || timeLimitMinutes <= 0) return null;
  return new Date(startedAt.getTime() + timeLimitMinutes * 60_000);
}

/** Lượt làm cũ chưa có deadline_at (null) được coi là không giới hạn, không bị chặn ngược. */
export function isPastDeadline(deadlineAt: Date | null | undefined, now: Date = new Date()): boolean {
  return Boolean(deadlineAt) && now.getTime() > deadlineAt!.getTime() + DEADLINE_GRACE_MS;
}
