import { prisma } from '../prisma';
import { studentSafeMetrics } from '../metrics/recompute';
import { isQuizResultReleased } from '../metrics/result-visibility';

/** Chỉ hiện số trung bình của lớp khi lớp đủ đông, tránh suy ra số liệu của từng bạn. */
export const MIN_CLASS_SIZE_FOR_AVERAGE = 5;

export interface ClassAverage {
  students: number;
  progress_percentage: number;
  engagement_score: number;
  active_minutes_14d: number;
}

/**
 * Trung bình lớp cho nhiều khóa từ đúng 2 truy vấn (trước đây 2 truy vấn mỗi khóa). Lớp dưới
 * MIN_CLASS_SIZE_FOR_AVERAGE sinh viên trả null. Chỉ số của sinh viên đã rút khỏi lớp không được tính.
 */
export function summarizeClasses(
  enrollments: Array<{ course_id: string; user_id: string; progress_percentage: number }>,
  metrics: Array<{ course_id: string; user_id: string; engagement_score: number; active_minutes_14d: number }>,
): Map<string, ClassAverage | null> {
  const round1 = (value: number) => Math.round(value * 10) / 10;
  const members = new Map<string, Set<string>>();
  const progress = new Map<string, number>();
  for (const e of enrollments) {
    if (!members.has(e.course_id)) members.set(e.course_id, new Set());
    members.get(e.course_id)!.add(e.user_id);
    progress.set(e.course_id, (progress.get(e.course_id) ?? 0) + e.progress_percentage);
  }
  const engagement = new Map<string, number>();
  const minutes = new Map<string, number>();
  for (const m of metrics) {
    if (!members.get(m.course_id)?.has(m.user_id)) continue;
    engagement.set(m.course_id, (engagement.get(m.course_id) ?? 0) + m.engagement_score);
    minutes.set(m.course_id, (minutes.get(m.course_id) ?? 0) + m.active_minutes_14d);
  }
  const result = new Map<string, ClassAverage | null>();
  for (const [courseId, ids] of members) {
    const n = ids.size;
    result.set(courseId, n < MIN_CLASS_SIZE_FOR_AVERAGE ? null : {
      students: n,
      progress_percentage: round1((progress.get(courseId) ?? 0) / n),
      engagement_score: round1((engagement.get(courseId) ?? 0) / n),
      active_minutes_14d: Math.round((minutes.get(courseId) ?? 0) / n),
    });
  }
  return result;
}

export async function classAverages(courseIds: string[]): Promise<Map<string, ClassAverage | null>> {
  if (!courseIds.length) return new Map();
  const [enrollments, metrics] = await Promise.all([
    prisma.enrollments.findMany({
      where: { course_id: { in: courseIds }, status: { not: 'DROPPED' }, user: { role: 'STUDENT' } },
      select: { course_id: true, user_id: true, progress_percentage: true },
    }),
    prisma.student_Course_Metrics.findMany({
      where: { course_id: { in: courseIds } },
      select: { course_id: true, user_id: true, engagement_score: true, active_minutes_14d: true },
    }),
  ]);
  return summarizeClasses(enrollments, metrics);
}

export async function classAverage(courseId: string) {
  return (await classAverages([courseId])).get(courseId) ?? null;
}

/** Các khóa sinh viên đang học kèm chỉ số của bản thân (đã ẩn điểm chưa công bố). */
export async function myCourses(userId: string) {
  const enrollments = await prisma.enrollments.findMany({
    where: { user_id: userId, status: { not: 'DROPPED' }, course: { deleted_at: null } },
    select: {
      course_id: true, status: true, progress_percentage: true, last_accessed_at: true,
      course: { select: { id: true, title: true, thumbnail_url: true, course_code: true, instructor: { select: { full_name: true } } } },
    },
    orderBy: { last_accessed_at: 'desc' },
  });
  const [metrics, averages] = await Promise.all([
    prisma.student_Course_Metrics.findMany({ where: { user_id: userId } }),
    classAverages(enrollments.map((e) => e.course_id)),
  ]);
  const byCourse = new Map(metrics.map((row) => [row.course_id, row]));
  return enrollments.map((enrollment) => {
    const row = byCourse.get(enrollment.course_id);
    return {
      course: enrollment.course,
      status: enrollment.status,
      progress_percentage: enrollment.progress_percentage,
      metrics: row ? studentSafeMetrics(row) : null,
      class_average: averages.get(enrollment.course_id) ?? null,
    };
  });
}

/** Bài tập / quiz sắp tới hạn (7 ngày tới) mà sinh viên chưa nộp. */
export async function upcomingDeadlines(userId: string, courseId: string, now = new Date()) {
  const until = new Date(now.getTime() + 7 * 86_400_000);
  const [assignments, quizzes] = await Promise.all([
    prisma.assignments.findMany({
      where: { course_id: courseId, due_date: { gte: now, lte: until }, submissions: { none: { user_id: userId } } },
      select: { id: true, title: true, due_date: true },
    }),
    prisma.quizzes.findMany({
      where: {
        status: 'PUBLISHED', due_date: { gte: now, lte: until },
        OR: [{ course_id: courseId }, { lesson: { course_id: courseId } }],
        attempts: { none: { user_id: userId, submitted_at: { not: null } } },
      },
      select: { id: true, title: true, due_date: true },
    }),
  ]);
  return [
    ...assignments.map((item) => ({ type: 'ASSIGNMENT' as const, id: item.id, title: item.title, due_date: item.due_date })),
    ...quizzes.map((item) => ({ type: 'QUIZ' as const, id: item.id, title: item.title, due_date: item.due_date as Date })),
  ].sort((a, b) => a.due_date.getTime() - b.due_date.getTime());
}

/** Diễn biến điểm (thang 10) theo thời gian chấm; với sinh viên chỉ gồm điểm đã công bố. */
export async function scoreTrend(userId: string, courseId: string, onlyReleased: boolean) {
  const grades = await prisma.grades.findMany({
    where: { user_id: userId, assessment: { course_id: courseId, type: { not: 'PRACTICE' } } },
    select: {
      score: true, graded_at: true,
      assessment: { select: { title: true, type: true, max_score: true, quiz: { select: { result_visibility: true, due_date: true, grades_released_at: true } } } },
    },
    orderBy: { graded_at: 'asc' },
  });
  return grades
    .filter((grade) => grade.assessment.max_score > 0 && (!onlyReleased || !grade.assessment.quiz || isQuizResultReleased(grade.assessment.quiz)))
    .map((grade) => ({
      title: grade.assessment.title,
      type: grade.assessment.type,
      graded_at: grade.graded_at,
      score_on_10: Math.round((grade.score / grade.assessment.max_score) * 100) / 10,
    }));
}
