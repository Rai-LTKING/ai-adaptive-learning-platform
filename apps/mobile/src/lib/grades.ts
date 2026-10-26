import { weightedAverage } from '@/services/assignments';
import type { CourseGrades } from '@/types/domain';

/** Tổng hợp bảng điểm: điểm trung bình các khóa (ưu tiên điểm tổng kết, nếu chưa có thì điểm tạm tính). */
export function transcriptSummary(courses: CourseGrades[]): { average: number | null; finished: number } {
  const scores = courses.map((c) => c.final_score ?? weightedAverage(c.columns).average).filter((s): s is number => s != null);
  const average = scores.length ? Math.round((scores.reduce((sum, s) => sum + s, 0) / scores.length) * 100) / 100 : null;
  return { average, finished: courses.filter((c) => c.final_score != null).length };
}

/** Xếp loại học lực hệ 10 (quy chế tín chỉ). */
export function gradeLetter(score: number | null | undefined): string {
  if (score == null) return '—';
  if (score >= 8.5) return 'A';
  if (score >= 7) return 'B';
  if (score >= 5.5) return 'C';
  if (score >= 4) return 'D';
  return 'F';
}
