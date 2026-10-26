import { prisma } from '../prisma';
import { dateOnly, localDateKey } from '../time';
import { isBehindSchedule } from '../metrics/engagement';

/**
 * Truy vấn gộp nhiều khóa cho màn hình đầu của app (thay cho việc app gọi từng khóa một).
 */

export interface DailyRow {
  date: Date;
  active_minutes: number;
  video_seconds: number;
  events: number;
  lessons_completed: number;
  quiz_submits: number;
  assignment_submits: number;
}

export interface DailyPoint {
  date: string;
  active_minutes: number;
  events: number;
  lessons_completed: number;
  submissions: number;
}

/** Cộng số liệu theo ngày của nhiều khóa thành một chuỗi `days` ngày liên tục (ngày không học = 0). */
export function sumDailySeries(rows: DailyRow[], days: number, now = new Date()): DailyPoint[] {
  const start = new Date(dateOnly(localDateKey(now)).getTime() - (days - 1) * 86_400_000);
  const byDate = new Map<string, DailyPoint>();
  for (const row of rows) {
    const key = row.date.toISOString().slice(0, 10);
    const point = byDate.get(key) ?? { date: key, active_minutes: 0, events: 0, lessons_completed: 0, submissions: 0 };
    point.active_minutes += Math.max(row.active_minutes, Math.round(row.video_seconds / 60));
    point.events += row.events;
    point.lessons_completed += row.lessons_completed;
    point.submissions += row.quiz_submits + row.assignment_submits;
    byDate.set(key, point);
  }
  return Array.from({ length: days }, (_, index) => {
    const key = new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
    return byDate.get(key) ?? { date: key, active_minutes: 0, events: 0, lessons_completed: 0, submissions: 0 };
  });
}

/** Số liệu học theo ngày của sinh viên, cộng mọi khóa đang học (hoặc các khóa chỉ định), một truy vấn. */
export async function myDailyAcrossCourses(userId: string, days: number, courseIds?: string[], now = new Date()) {
  const start = new Date(dateOnly(localDateKey(now)).getTime() - (days - 1) * 86_400_000);
  const active = await prisma.enrollments.findMany({
    where: { user_id: userId, status: { not: 'DROPPED' }, ...(courseIds?.length ? { course_id: { in: courseIds } } : {}) },
    select: { course_id: true },
  });
  const ids = active.map((e) => e.course_id);
  if (!ids.length) return { courses: [], daily: sumDailySeries([], days, now) };
  const rows = await prisma.learning_Daily_Stats.findMany({
    where: { user_id: userId, course_id: { in: ids }, date: { gte: start } },
    select: { date: true, active_minutes: true, video_seconds: true, events: true, lessons_completed: true, quiz_submits: true, assignment_submits: true },
  });
  return { courses: ids, daily: sumDailySeries(rows, days, now) };
}

export interface RiskCandidate {
  dropout_risk: number | null;
  inactive_days: number | null;
}

/** Nặng nhất trước: xác suất bỏ học cao hơn, rồi lâu không học hơn (giống thứ tự trên app). */
export function compareRisk(a: RiskCandidate, b: RiskCandidate): number {
  return (b.dropout_risk ?? 0) - (a.dropout_risk ?? 0) || (b.inactive_days ?? 0) - (a.inactive_days ?? 0);
}

/**
 * Sinh viên nguy cơ cao ở mọi khóa đang mở của giảng viên (admin: mọi khóa): 3 truy vấn cố định thay vì
 * gọi danh sách sinh viên của từng khóa. Mỗi dòng cùng định dạng với GET /courses/:id/students, thêm `courseId`.
 */
export async function highRiskAcrossCourses(user: { id: string; role: string }, limit: number, now = new Date()) {
  const courses = await prisma.courses.findMany({
    where: { status: 'PUBLISHED', ...(user.role === 'ADMIN' ? {} : { instructor_id: user.id }) },
    select: { id: true, title: true, course_code: true },
  });
  if (!courses.length) return { total: 0, students: [] };
  const metrics = await prisma.student_Course_Metrics.findMany({
    where: { course_id: { in: courses.map((c) => c.id) }, risk_level: 'HIGH' },
  });
  if (!metrics.length) return { total: 0, students: [] };
  const enrollments = await prisma.enrollments.findMany({
    where: {
      course_id: { in: [...new Set(metrics.map((m) => m.course_id))] },
      user_id: { in: [...new Set(metrics.map((m) => m.user_id))] },
      status: { not: 'DROPPED' },
      user: { role: 'STUDENT' },
    },
    select: {
      user_id: true, course_id: true, status: true, enrolled_at: true, progress_percentage: true,
      user: { select: { id: true, full_name: true, student_code: true, email: true, avatar_url: true } },
    },
  });
  const enrollmentOf = new Map(enrollments.map((e) => [`${e.course_id}:${e.user_id}`, e]));
  const courseOf = new Map(courses.map((c) => [c.id, c]));
  const rows = metrics.flatMap((row) => {
    const enrollment = enrollmentOf.get(`${row.course_id}:${row.user_id}`);
    if (!enrollment) return [];
    const lastActive = row.last_active_at ?? null;
    return [{
      courseId: row.course_id,
      course: courseOf.get(row.course_id) ?? null,
      student: enrollment.user,
      enrollment: { status: enrollment.status, enrolled_at: enrollment.enrolled_at },
      progress_percentage: enrollment.progress_percentage,
      metrics: row,
      inactive_days: lastActive ? Math.floor((now.getTime() - lastActive.getTime()) / 86_400_000) : null,
      behind_schedule: isBehindSchedule(enrollment.progress_percentage, row.expected_progress),
    }];
  });
  rows.sort((a, b) => compareRisk({ dropout_risk: a.metrics.dropout_risk, inactive_days: a.inactive_days }, { dropout_risk: b.metrics.dropout_risk, inactive_days: b.inactive_days }));
  return { total: rows.length, students: rows.slice(0, limit) };
}
