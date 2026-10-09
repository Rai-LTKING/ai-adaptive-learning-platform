import { Prisma, Student_Course_Metrics } from '@prisma/client';
import { COLLABORATION_EVENT_TYPES } from '@khoaluanlms/learning-events';
import { prisma } from '../prisma';
import { getLastSeen } from '../redis';
import { dateOnly, windowStartInstant, windowStartKey } from '../time';
import { computeEngagement, ENGAGEMENT_WINDOW_DAYS, expectedProgress } from './engagement';
import { isQuizResultReleased } from './result-visibility';

const CONTENT_EVENTS = ['LESSON_VIEW', 'LESSON_COMPLETE', 'MATERIAL_OPEN'];
const COLLAB_EVENTS = [...COLLABORATION_EVENT_TYPES];

const round2 = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

interface DueItem { dueAt: Date; submittedAt: Date | null }

/**
 * Bài tập và quiz đã tới hạn của sinh viên. Bài có hạn trước ngày sinh viên ghi danh
 * không tính, vì sinh viên vào lớp muộn không thể nộp đúng hạn những bài đó.
 */
async function dueItems(userId: string, courseId: string, enrolledAt: Date, now: Date): Promise<DueItem[]> {
  const [assignments, quizzes] = await Promise.all([
    prisma.assignments.findMany({
      where: { course_id: courseId, due_date: { lte: now, gte: enrolledAt } },
      select: { due_date: true, submissions: { where: { user_id: userId }, select: { first_submitted_at: true, submitted_at: true } } },
    }),
    prisma.quizzes.findMany({
      where: { status: 'PUBLISHED', due_date: { lte: now, gte: enrolledAt }, OR: [{ course_id: courseId }, { lesson: { course_id: courseId } }] },
      select: {
        due_date: true,
        attempts: { where: { user_id: userId, submitted_at: { not: null } }, select: { submitted_at: true }, orderBy: { submitted_at: 'asc' }, take: 1 },
      },
    }),
  ]);
  return [
    ...assignments.map((assignment) => {
      const submission = assignment.submissions[0];
      return { dueAt: assignment.due_date, submittedAt: submission ? submission.first_submitted_at ?? submission.submitted_at : null };
    }),
    ...quizzes.map((quiz) => ({ dueAt: quiz.due_date as Date, submittedAt: quiz.attempts[0]?.submitted_at ?? null })),
  ];
}

const onTime = (item: DueItem) => item.submittedAt !== null && item.submittedAt <= item.dueAt;

async function scoreSummary(userId: string, courseId: string) {
  const grades = await prisma.grades.findMany({
    where: { user_id: userId, assessment: { course_id: courseId, type: { not: 'PRACTICE' } } },
    select: {
      score: true,
      assessment: { select: { max_score: true, quiz: { select: { result_visibility: true, due_date: true, grades_released_at: true } } } },
    },
  });
  const all: number[] = [];
  const visible: number[] = [];
  for (const grade of grades) {
    if (!grade.assessment.max_score) continue;
    const onTen = (grade.score / grade.assessment.max_score) * 10;
    all.push(onTen);
    if (!grade.assessment.quiz || isQuizResultReleased(grade.assessment.quiz)) visible.push(onTen);
  }
  const avg = mean(all);
  const visibleAvg = mean(visible);
  return { avgScore: avg === null ? null : round2(avg), visibleAvgScore: visibleAvg === null ? null : round2(visibleAvg) };
}

async function lastActiveAt(userId: string, courseId: string): Promise<Date | null> {
  const [log, seen] = await Promise.all([
    prisma.activity_Logs.findFirst({
      // Người này đã được xác nhận là sinh viên của khóa; log cũ có thể chưa có actor_role.
      where: { user_id: userId, course_id: courseId },
      orderBy: { created_at: 'desc' },
      select: { created_at: true },
    }),
    getLastSeen(userId, courseId),
  ]);
  const candidates = [log?.created_at, seen].filter((value): value is Date => Boolean(value));
  return candidates.length ? new Date(Math.max(...candidates.map((date) => date.getTime()))) : null;
}

/**
 * Tính lại bản chụp chỉ số của 1 sinh viên × 1 khóa và lưu vào Student_Course_Metrics.
 * Trả về null (và xóa bản chụp cũ) nếu người này không còn là sinh viên của khóa.
 */
export async function recomputeStudentCourse(userId: string, courseId: string, now = new Date()): Promise<Student_Course_Metrics | null> {
  const enrollment = await prisma.enrollments.findUnique({
    where: { user_id_course_id: { user_id: userId, course_id: courseId } },
    select: { status: true, progress_percentage: true, enrolled_at: true, user: { select: { role: true } } },
  });
  if (!enrollment || enrollment.status === 'DROPPED' || enrollment.user.role !== 'STUDENT') {
    await prisma.student_Course_Metrics.deleteMany({ where: { user_id: userId, course_id: courseId } });
    return null;
  }

  const since = windowStartInstant(now, ENGAGEMENT_WINDOW_DAYS);
  const [course, stats, contentRows, collabCount, courseCollabCount, items, scores, lastActive] = await Promise.all([
    prisma.courses.findUnique({ where: { id: courseId }, select: { start_date: true, end_date: true, _count: { select: { lessons: true, materials: true } } } }),
    prisma.learning_Daily_Stats.findMany({ where: { user_id: userId, course_id: courseId, date: { gte: dateOnly(windowStartKey(now, ENGAGEMENT_WINDOW_DAYS)) } } }),
    prisma.$queryRaw<Array<{ touched: bigint }>>`
      SELECT COUNT(DISTINCT entity_id) AS touched FROM activity_logs
      WHERE user_id = ${userId} AND course_id = ${courseId} AND created_at >= ${since}
        AND event_type IN (${Prisma.join(CONTENT_EVENTS)})`,
    prisma.activity_Logs.count({ where: { user_id: userId, course_id: courseId, created_at: { gte: since }, event_type: { in: COLLAB_EVENTS } } }),
    prisma.activity_Logs.count({ where: { course_id: courseId, created_at: { gte: since }, event_type: { in: COLLAB_EVENTS }, actor_role: 'STUDENT' } }),
    dueItems(userId, courseId, enrollment.enrolled_at, now),
    scoreSummary(userId, courseId),
    lastActiveAt(userId, courseId),
  ]);
  if (!course) return null;

  const activeDays = stats.filter((day) => day.events > 0 || day.active_minutes > 0 || day.video_seconds > 0).length;
  // Phút học thực đến từ ping; nếu socket bị ngắt vẫn có thời gian xem video làm cận dưới.
  const activeMinutes = stats.reduce((sum, day) => sum + Math.max(day.active_minutes, Math.round(day.video_seconds / 60)), 0);
  const windowItems = items.filter((item) => item.dueAt >= since);

  const engagement = computeEngagement({
    activeDays,
    activeMinutes,
    contentItemsTouched: Number(contentRows[0]?.touched ?? 0),
    contentItemsAvailable: course._count.lessons + course._count.materials,
    assessmentsDue: windowItems.length,
    assessmentsOnTime: windowItems.filter(onTime).length,
    collabActions: collabCount,
    courseUsesCollaboration: courseCollabCount > 0,
  });

  const data = {
    engagement_score: engagement.score,
    engagement_level: engagement.level,
    engagement_breakdown: engagement.components as unknown as Prisma.InputJsonValue,
    progress_percentage: enrollment.progress_percentage,
    expected_progress: expectedProgress(course.start_date, course.end_date, now),
    avg_score: scores.avgScore,
    visible_avg_score: scores.visibleAvgScore,
    on_time_rate: items.length ? round2(items.filter(onTime).length / items.length) : null,
    submitted_count: items.filter((item) => item.submittedAt !== null).length,
    due_count: items.length,
    active_days_14d: activeDays,
    active_minutes_14d: activeMinutes,
    last_active_at: lastActive,
    computed_at: now,
  };

  return prisma.student_Course_Metrics.upsert({
    where: { user_id_course_id: { user_id: userId, course_id: courseId } },
    create: { user_id: userId, course_id: courseId, ...data },
    update: data,
  });
}

/** Chỉ số sinh viên được xem: ẩn điểm của các quiz chưa công bố. */
/**
 * Bản chụp an toàn cho chính sinh viên: điểm chỉ gồm bài đã công bố, và bỏ mọi cột nguy cơ
 * (sinh viên không bao giờ thấy xác suất / mức nguy cơ của mình; dự báo tiến độ thì vẫn xem được).
 */
export function studentSafeMetrics(metrics: Student_Course_Metrics) {
  const {
    avg_score, dropout_risk, performance_risk, risk_level, risk_factors, risk_model_version, risk_updated_at,
    risk_below_count, risk_alerted_level, risk_alerted_at, ...rest
  } = metrics;
  return { ...rest, avg_score: metrics.visible_avg_score };
}
