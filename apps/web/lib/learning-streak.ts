/** Số phút học theo ngày (analytics-service `GET /me/daily`). */
export interface DailyMinutes {
  date: string;
  active_minutes: number;
}

/** Ngày hôm nay theo giờ Việt Nam (UTC+7) dạng YYYY-MM-DD, khớp ngày analytics-service ghi. */
export function vnToday(now: number = Date.now()): string {
  return new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Chuỗi ngày học liên tục tính tới hôm nay (hôm nay chưa học thì tính tới hôm qua). Cùng cách tính với app mobile. */
export function learningStreak(daily: DailyMinutes[], today: string = vnToday()): number {
  const active = new Set(daily.filter((d) => d.active_minutes > 0).map((d) => d.date));
  const cursor = new Date(`${today}T00:00:00Z`);
  if (!active.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (active.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}
