import { Response, Router } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { cacheGet, cacheSet, firstTime } from '../redis';
import { asyncHandler, authenticate, AuthedRequest, canManageCourse, requireRole } from '../middlewares/auth';
import { computeCourseKpi } from '../metrics/course-kpi';
import { recomputeStudentCourse, studentSafeMetrics } from '../metrics/recompute';
import { recomputeAll } from '../jobs/nightly';
import { activityHeatmap, courseStudentRows, dailySeries, lessonFunnel, recentActivity } from '../queries/course-queries';
import { classAverage, myCourses, scoreTrend, upcomingDeadlines } from '../queries/student-queries';

const router = Router();
router.use(authenticate);

const uuid = z.string().uuid();
const OVERVIEW_TTL = 60;

function badId(res: Response) {
  return res.status(400).json({ success: false, message: 'Mã khóa học hoặc sinh viên không hợp lệ.' });
}

async function requireCourseStaff(req: AuthedRequest, res: Response): Promise<string | null> {
  const parsed = uuid.safeParse(req.params.courseId);
  if (!parsed.success) {
    badId(res);
    return null;
  }
  if (!(await canManageCourse(req.user!, parsed.data))) {
    res.status(403).json({ success: false, message: 'Bạn không có quyền xem phân tích của khóa học này.' });
    return null;
  }
  return parsed.data;
}

// ── Giảng viên / Admin: phân tích một khóa ──────────────────────────────────

router.get('/courses/:courseId/overview', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  const key = `analytics:course:${courseId}:overview`;
  const kpi = (await cacheGet(key)) ?? (await computeCourseKpi(courseId));
  await cacheSet(key, kpi, OVERVIEW_TTL);
  res.json({ success: true, data: { kpi } });
}));

router.get('/courses/:courseId/students', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  const key = `analytics:course:${courseId}:students`;
  const students = (await cacheGet(key)) ?? (await courseStudentRows(courseId));
  await cacheSet(key, students, OVERVIEW_TTL);
  res.json({ success: true, data: { students } });
}));

router.get('/courses/:courseId/lessons', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  res.json({ success: true, data: await lessonFunnel(courseId) });
}));

router.get('/courses/:courseId/heatmap', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
  res.json({ success: true, data: await activityHeatmap(courseId, days) });
}));

router.get('/courses/:courseId/activity-feed', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  res.json({ success: true, data: { items: await recentActivity(courseId, limit) } });
}));

/** Chi tiết 1 sinh viên: giảng viên của khóa, admin, hoặc chính sinh viên đó. */
router.get('/courses/:courseId/students/:userId', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = uuid.safeParse(req.params.courseId);
  const userId = uuid.safeParse(req.params.userId);
  if (!courseId.success || !userId.success) return badId(res);
  const isSelf = req.user!.id === userId.data;
  const isStaff = await canManageCourse(req.user!, courseId.data);
  if (!isSelf && !isStaff) return res.status(403).json({ success: false, message: 'Bạn không có quyền xem chỉ số của sinh viên này.' });

  const [student, enrollment] = await Promise.all([
    prisma.users.findUnique({ where: { id: userId.data }, select: { id: true, full_name: true, student_code: true, email: true, avatar_url: true } }),
    prisma.enrollments.findUnique({ where: { user_id_course_id: { user_id: userId.data, course_id: courseId.data } }, select: { status: true, enrolled_at: true, progress_percentage: true } }),
  ]);
  if (!student || !enrollment) return res.status(404).json({ success: false, message: 'Sinh viên không thuộc khóa học này.' });

  const metrics = await prisma.student_Course_Metrics.findUnique({ where: { user_id_course_id: { user_id: userId.data, course_id: courseId.data } } });
  const [series, activity, scores] = await Promise.all([
    dailySeries(userId.data, courseId.data, 30),
    recentActivity(courseId.data, 30, userId.data),
    scoreTrend(userId.data, courseId.data, !isStaff),
  ]);
  res.json({
    success: true,
    data: {
      student,
      enrollment,
      metrics: metrics && !isStaff ? studentSafeMetrics(metrics) : metrics,
      daily: series,
      activity,
      scores,
    },
  });
}));

/** Giảng viên tính lại ngay toàn bộ chỉ số của khóa (tối đa 1 lần/phút). */
router.post('/courses/:courseId/recompute', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  if (!(await firstTime(`analytics:recompute:${courseId}`, 60))) {
    return res.status(429).json({ success: false, message: 'Chỉ số vừa được tính lại, vui lòng thử lại sau 1 phút.' });
  }
  const count = await recomputeAll(courseId);
  res.json({ success: true, message: `Đã tính lại chỉ số cho ${count} sinh viên.`, data: { recomputed: count } });
}));

// ── Sinh viên: số liệu của bản thân ─────────────────────────────────────────

router.get('/me', asyncHandler(async (req: AuthedRequest, res) => {
  res.json({ success: true, data: { courses: await myCourses(req.user!.id) } });
}));

router.get('/me/courses/:courseId', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = uuid.safeParse(req.params.courseId);
  if (!courseId.success) return badId(res);
  const userId = req.user!.id;
  const enrollment = await prisma.enrollments.findUnique({
    where: { user_id_course_id: { user_id: userId, course_id: courseId.data } },
    select: { status: true, progress_percentage: true, course: { select: { id: true, title: true } } },
  });
  if (!enrollment || enrollment.status === 'DROPPED') return res.status(404).json({ success: false, message: 'Bạn không theo học khóa học này.' });

  let metrics = await prisma.student_Course_Metrics.findUnique({ where: { user_id_course_id: { user_id: userId, course_id: courseId.data } } });
  if (!metrics) metrics = await recomputeStudentCourse(userId, courseId.data);
  const [daily, deadlines, scores, average] = await Promise.all([
    dailySeries(userId, courseId.data, 14),
    upcomingDeadlines(userId, courseId.data),
    scoreTrend(userId, courseId.data, true),
    classAverage(courseId.data),
  ]);
  res.json({
    success: true,
    data: {
      course: enrollment.course,
      progress_percentage: enrollment.progress_percentage,
      metrics: metrics ? studentSafeMetrics(metrics) : null,
      class_average: average,
      daily,
      deadlines,
      scores,
    },
  });
}));

// ── Tổng quan nhiều khóa ────────────────────────────────────────────────────

router.get('/instructor/overview', requireRole([Role.INSTRUCTOR, Role.ADMIN]), asyncHandler(async (req: AuthedRequest, res) => {
  const courses = await prisma.courses.findMany({
    where: req.user!.role === Role.ADMIN ? {} : { instructor_id: req.user!.id },
    select: { id: true, title: true, status: true, course_code: true },
    orderBy: { created_at: 'desc' },
  });
  const items = await Promise.all(courses.map(async (course) => ({ course, kpi: await computeCourseKpi(course.id) })));
  res.json({ success: true, data: { courses: items } });
}));

router.get('/admin/overview', requireRole([Role.ADMIN]), asyncHandler(async (_req: AuthedRequest, res) => {
  const now = new Date();
  const since7 = new Date(now.getTime() - 7 * 86_400_000);
  const since14 = new Date(now.getTime() - 14 * 86_400_000);
  const [usersByRole, courses, enrollments, active7d, eventsPerDay, engagement] = await Promise.all([
    prisma.users.groupBy({ by: ['role'], _count: { _all: true } }),
    prisma.courses.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.enrollments.count({ where: { status: { not: 'DROPPED' } } }),
    prisma.$queryRaw<Array<{ users: bigint }>>`SELECT COUNT(DISTINCT user_id) AS users FROM activity_logs WHERE created_at >= ${since7}`,
    prisma.$queryRaw<Array<{ day: Date; events: number }>>`
      SELECT date AS day, SUM(events)::int AS events FROM learning_daily_stats WHERE date >= ${since14}::date GROUP BY date ORDER BY date`,
    prisma.student_Course_Metrics.aggregate({ _avg: { engagement_score: true } }),
  ]);
  res.json({
    success: true,
    data: {
      users: Object.fromEntries(usersByRole.map((row) => [row.role, row._count._all])),
      courses: Object.fromEntries(courses.map((row) => [row.status, row._count._all])),
      enrollments,
      active_users_7d: Number(active7d[0]?.users ?? 0),
      events_per_day: eventsPerDay.map((row) => ({ date: row.day.toISOString().slice(0, 10), events: row.events })),
      avg_engagement: engagement._avg.engagement_score === null ? null : Math.round(engagement._avg.engagement_score * 10) / 10,
    },
  });
}));

export default router;
