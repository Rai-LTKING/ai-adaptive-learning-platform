import { prisma } from '../prisma';
import { isBehindSchedule } from './engagement';

const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

export interface CourseKpi {
  courseId: string;
  enrolled: number;
  active7d: number;
  notStarted: number;
  avgProgress: number;
  completionRate: number;
  avgEngagement: number;
  engagementDistribution: { HIGH: number; MEDIUM: number; LOW: number };
  /** Mức nguy cơ do ai-service tính; INSUFFICIENT = chưa đủ dữ liệu hoặc chưa tính. */
  riskDistribution: { HIGH: number; MEDIUM: number; LOW: number; INSUFFICIENT: number };
  behindSchedule: number;
  onTimeRate: number | null;
  avgScore: number | null;
  expectedProgress: number | null;
  updated_at: string;
}

/**
 * KPI của khóa tính từ ghi danh của sinh viên và bản chụp Student_Course_Metrics.
 * Sinh viên mới ghi danh chưa có bản chụp được tính như chưa hoạt động.
 */
export async function computeCourseKpi(courseId: string, now = new Date()): Promise<CourseKpi> {
  const enrollments = await prisma.enrollments.findMany({
    where: { course_id: courseId, status: { not: 'DROPPED' }, user: { role: 'STUDENT' } },
    select: { user_id: true, status: true, progress_percentage: true },
  });
  const metrics = await prisma.student_Course_Metrics.findMany({ where: { course_id: courseId, user_id: { in: enrollments.map((e) => e.user_id) } } });
  const byUser = new Map(metrics.map((row) => [row.user_id, row]));
  const weekAgo = now.getTime() - 7 * 86_400_000;

  const distribution = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  const risk = { HIGH: 0, MEDIUM: 0, LOW: 0, INSUFFICIENT: 0 };
  let active7d = 0;
  let notStarted = 0;
  let behind = 0;
  for (const enrollment of enrollments) {
    const row = byUser.get(enrollment.user_id);
    const level = (row?.engagement_level as keyof typeof distribution) || 'LOW';
    distribution[level] = (distribution[level] ?? 0) + 1;
    risk[(row?.risk_level as keyof typeof risk) || 'INSUFFICIENT'] += 1;
    if (row?.last_active_at && row.last_active_at.getTime() >= weekAgo) active7d++;
    if (!row?.last_active_at && enrollment.progress_percentage === 0) notStarted++;
    if (row && isBehindSchedule(enrollment.progress_percentage, row.expected_progress)) behind++;
  }

  const total = enrollments.length;
  const onTime = mean(metrics.flatMap((row) => (row.on_time_rate === null ? [] : [row.on_time_rate])));
  const score = mean(metrics.flatMap((row) => (row.avg_score === null ? [] : [row.avg_score])));
  return {
    courseId,
    enrolled: total,
    active7d,
    notStarted,
    avgProgress: total ? round1(enrollments.reduce((sum, e) => sum + e.progress_percentage, 0) / total) : 0,
    completionRate: total ? round1((enrollments.filter((e) => e.status === 'COMPLETED').length / total) * 100) : 0,
    avgEngagement: total ? round1(enrollments.reduce((sum, e) => sum + (byUser.get(e.user_id)?.engagement_score ?? 0), 0) / total) : 0,
    engagementDistribution: distribution,
    riskDistribution: risk,
    behindSchedule: behind,
    onTimeRate: onTime === null ? null : Math.round(onTime * 1000) / 10,
    avgScore: score === null ? null : Math.round(score * 100) / 100,
    expectedProgress: metrics[0]?.expected_progress ?? null,
    updated_at: now.toISOString(),
  };
}
