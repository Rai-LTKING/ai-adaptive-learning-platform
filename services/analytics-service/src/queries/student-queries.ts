import { prisma } from '../prisma';
import { studentSafeMetrics } from '../metrics/recompute';
import { isQuizResultReleased } from '../metrics/result-visibility';

/** Chỉ hiện số trung bình của lớp khi lớp đủ đông, tránh suy ra số liệu của từng bạn. */
export const MIN_CLASS_SIZE_FOR_AVERAGE = 5;

export async function classAverage(courseId: string) {
  const enrollments = await prisma.enrollments.findMany({
    where: { course_id: courseId, status: { not: 'DROPPED' }, user: { role: 'STUDENT' } },
    select: { user_id: true, progress_percentage: true },
  });
  if (enrollments.length < MIN_CLASS_SIZE_FOR_AVERAGE) return null;
  const metrics = await prisma.student_Course_Metrics.findMany({
    where: { course_id: courseId, user_id: { in: enrollments.map((e) => e.user_id) } },
    select: { engagement_score: true, active_minutes_14d: true },
  });
  const round1 = (value: number) => Math.round(value * 10) / 10;
  return {
    students: enrollments.length,
    progress_percentage: round1(enrollments.reduce((sum, e) => sum + e.progress_percentage, 0) / enrollments.length),
    engagement_score: round1(metrics.reduce((sum, m) => sum + m.engagement_score, 0) / enrollments.length),
    active_minutes_14d: Math.round(metrics.reduce((sum, m) => sum + m.active_minutes_14d, 0) / enrollments.length),
  };
}

/** Các khóa sinh viên đang học kèm chỉ số của bản thân (đã ẩn điểm chưa công bố). */
export async function myCourses(userId: string) {
  const enrollments = await prisma.enrollments.findMany({
    where: { user_id: userId, status: { not: 'DROPPED' } },
    select: {
      course_id: true, status: true, progress_percentage: true, last_accessed_at: true,
      course: { select: { id: true, title: true, thumbnail_url: true, course_code: true, instructor: { select: { full_name: true } } } },
    },
    orderBy: { last_accessed_at: 'desc' },
  });
  const metrics = await prisma.student_Course_Metrics.findMany({ where: { user_id: userId } });
  const byCourse = new Map(metrics.map((row) => [row.course_id, row]));
  return Promise.all(enrollments.map(async (enrollment) => {
    const row = byCourse.get(enrollment.course_id);
    return {
      course: enrollment.course,
      status: enrollment.status,
      progress_percentage: enrollment.progress_percentage,
      metrics: row ? studentSafeMetrics(row) : null,
      class_average: await classAverage(enrollment.course_id),
    };
  }));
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
