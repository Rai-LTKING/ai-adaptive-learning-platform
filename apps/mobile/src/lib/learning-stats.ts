import type { DailyPoint, RecommendationReason } from '@/types/domain';

/** Ngày hôm nay theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè) dạng YYYY-MM-DD, khớp ngày analytics-service ghi. */
export function vnToday(now: number = Date.now()): string {
  return new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Chuỗi ngày học liên tục tính tới hôm nay (hôm nay chưa học thì tính tới hôm qua). */
export function learningStreak(daily: Pick<DailyPoint, 'date' | 'active_minutes'>[], today: string = vnToday()): number {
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

/** Cộng dồn số phút theo ngày từ nhiều khóa. */
export function mergeDaily(series: Pick<DailyPoint, 'date' | 'active_minutes'>[][]): { date: string; active_minutes: number }[] {
  const map = new Map<string, number>();
  series.flat().forEach((point) => map.set(point.date, (map.get(point.date) ?? 0) + point.active_minutes));
  return Array.from(map, ([date, active_minutes]) => ({ date, active_minutes })).sort((a, b) => a.date.localeCompare(b.date));
}

export function minutesOn(daily: Pick<DailyPoint, 'date' | 'active_minutes'>[], date: string = vnToday()): number {
  return daily.filter((d) => d.date === date).reduce((sum, d) => sum + d.active_minutes, 0);
}

export const DAILY_GOAL_MINUTES = 30;

/** Ưu tiên hiển thị của hero card: hạn chót > ôn chủ đề yếu > thẻ đến hạn > học tiếp > luyện tập. */
const PRIORITY: Record<RecommendationReason, number> = { DEADLINE: 0, REMEDIATE: 1, REVIEW_FLASHCARDS: 2, NEXT: 3, PRACTICE: 4 };

export function pickHeroRecommendation<T extends { reason_code: RecommendationReason; score: number; status: string }>(items: T[]): T | null {
  const pending = items.filter((item) => item.status === 'PENDING');
  if (pending.length === 0) return null;
  return [...pending].sort((a, b) => PRIORITY[a.reason_code] - PRIORITY[b.reason_code] || b.score - a.score)[0];
}

export const ENGAGEMENT_LABEL: Record<string, string> = {
  regularity: 'Đều đặn',
  time: 'Thời gian',
  content: 'Nội dung',
  assessment: 'Đánh giá',
  collaboration: 'Cộng tác',
};

/**
 * Lời khuyên tích cực từ chỉ số (không hiển thị xác suất rủi ro thô cho sinh viên). `courseTitle`: khi tổng hợp nhiều
 * khóa, nói rõ lời khuyên dành cho khóa nào (không thì "chậm hơn lộ trình" đọc như nói về mọi khóa).
 */
export function studyAdvice(
  metrics: { engagement_score: number; progress_percentage: number; expected_progress: number | null; active_days_14d: number } | null,
  courseTitle?: string,
): string {
  const where = courseTitle ? `Ở khóa “${courseTitle}”, b` : 'B';
  if (!metrics) return 'Hãy bắt đầu với bài học đầu tiên — mỗi ngày 15 phút là đủ để tạo thói quen.';
  if (metrics.expected_progress != null && metrics.progress_percentage + 10 < metrics.expected_progress) {
    return `${where}ạn đang chậm hơn lộ trình khoảng ${Math.round(metrics.expected_progress - metrics.progress_percentage)}%. Thử dành thêm 20 phút mỗi ngày trong tuần này nhé.`;
  }
  if (metrics.active_days_14d < 5) return `${courseTitle ? `Ở khóa “${courseTitle}”, h` : 'H'}ọc đều đặn quan trọng hơn học dồn. Đặt nhắc nhở mỗi tối để giữ chuỗi ngày học.`;
  if (metrics.engagement_score >= 70) return 'Bạn đang học rất đều! Hãy thử luyện tập các chủ đề còn yếu để bứt phá điểm số.';
  return 'Bạn đang đi đúng hướng. Hoàn thành bài tiếp theo và ôn thẻ ghi nhớ để củng cố kiến thức.';
}

/** Tổng hợp nhiều khóa cho màn "Phân tích học tập": gắn kết trung bình, tổng phút 14 ngày, lời khuyên cho khóa yếu nhất. */
export function learningOverview(
  metrics: ({ engagement_score: number; progress_percentage: number; expected_progress: number | null; active_days_14d: number; active_minutes_14d: number } | null)[],
  titles: (string | undefined)[] = [],
): { engagement: number | null; minutes: number; advice: string } {
  const present = metrics.filter((m): m is NonNullable<typeof m> => m != null);
  const engagement = present.length ? Math.round(present.reduce((sum, m) => sum + m.engagement_score, 0) / present.length) : null;
  const minutes = present.reduce((sum, m) => sum + m.active_minutes_14d, 0);
  const weakest = present.length ? [...present].sort((a, b) => a.engagement_score - b.engagement_score)[0] : null;
  const title = weakest && present.length > 1 ? titles[metrics.indexOf(weakest)] : undefined;
  return { engagement, minutes, advice: studyAdvice(weakest, title) };
}
