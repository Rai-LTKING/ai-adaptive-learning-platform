import { Response, Router } from 'express';
import { highRiskAcrossCourses, myDailyAcrossCourses } from '../queries/aggregate-queries';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { cached, cacheGet, cacheSet, firstTime, publishRealtime, staffRoom, userRoom } from '../redis';
import { requestRiskRecompute } from '../risk';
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
  const kpi = await cached(`analytics:course:${courseId}:overview`, OVERVIEW_TTL, () => computeCourseKpi(courseId));
  res.json({ success: true, data: { kpi } });
}));

router.get('/courses/:courseId/students', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  const students = await cached(`analytics:course:${courseId}:students`, OVERVIEW_TTL, () => courseStudentRows(courseId));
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

/** Giảng viên tính lại ngay toàn bộ chỉ số và nguy cơ của khóa (tối đa 1 lần/phút). */
router.post('/courses/:courseId/recompute', asyncHandler(async (req: AuthedRequest, res) => {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return;
  if (!(await firstTime(`analytics:recompute:${courseId}`, 60))) {
    return res.status(429).json({ success: false, message: 'Chỉ số vừa được tính lại, vui lòng thử lại sau 1 phút.' });
  }
  const count = await recomputeAll(courseId);
  const risk = await requestRiskRecompute({ course_id: courseId });
  const riskText = risk?.summary ? ` Nguy cơ: ${risk.summary.HIGH} cao, ${risk.summary.MEDIUM} trung bình.` : ' (Chưa tính được nguy cơ: dịch vụ AI chưa sẵn sàng.)';
  res.json({ success: true, message: `Đã tính lại chỉ số cho ${count} sinh viên.${riskText}`, data: { recomputed: count, risk } });
}));

// ── Nguy cơ & can thiệp (chỉ giảng viên / admin) ────────────────────────────

const INTERVENTION_ACTIONS = ['REMINDER_SENT', 'CONTACTED', 'DISMISSED', 'NOTE'] as const;
const interventionSchema = z.object({
  action: z.enum(INTERVENTION_ACTIONS),
  note: z.string().trim().max(1000).optional(),
  message: z.string().trim().max(1000).optional(),
}).superRefine((body, ctx) => {
  if (body.action === 'REMINDER_SENT' && (body.message?.length ?? 0) < 10) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['message'], message: 'Nội dung nhắc nhở cần ít nhất 10 ký tự.' });
  }
  if ((body.action === 'DISMISSED' || body.action === 'NOTE') && (body.note?.length ?? 0) < 5) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['note'], message: body.action === 'DISMISSED' ? 'Vui lòng nhập lý do bỏ qua cảnh báo.' : 'Vui lòng nhập ghi chú.' });
  }
});

async function requireStudentOfCourse(req: AuthedRequest, res: Response): Promise<{ courseId: string; userId: string } | null> {
  const courseId = await requireCourseStaff(req, res);
  if (!courseId) return null;
  const userId = uuid.safeParse(req.params.userId);
  if (!userId.success) {
    badId(res);
    return null;
  }
  const enrollment = await prisma.enrollments.findUnique({ where: { user_id_course_id: { user_id: userId.data, course_id: courseId } }, select: { status: true } });
  if (!enrollment) {
    res.status(404).json({ success: false, message: 'Sinh viên không thuộc khóa học này.' });
    return null;
  }
  return { courseId, userId: userId.data };
}

/** Diễn biến nguy cơ và lịch sử can thiệp của 1 sinh viên. */
router.get('/courses/:courseId/students/:userId/risk', asyncHandler(async (req: AuthedRequest, res) => {
  const target = await requireStudentOfCourse(req, res);
  if (!target) return;
  const where = { user_id: target.userId, course_id: target.courseId };
  const [history, interventions] = await Promise.all([
    prisma.aI_Analytics_Predictions.findMany({
      where,
      orderBy: { computed_at: 'desc' },
      take: 60,
      select: { id: true, computed_at: true, risk_level: true, dropout_risk_score: true, performance_risk_score: true, cutoff_day: true, top_factors: true, model_version: true },
    }),
    prisma.risk_Interventions.findMany({
      where: { course_id: target.courseId, student_id: target.userId },
      orderBy: { created_at: 'desc' },
      take: 50,
      include: { instructor: { select: { id: true, full_name: true } } },
    }),
  ]);
  res.json({ success: true, data: { history: history.reverse(), interventions } });
}));

/**
 * Giảng viên xử lý cảnh báo: gửi nhắc nhở (SV nhận thông báo REMINDER realtime, tối đa 1 lần/ngày),
 * đánh dấu đã liên hệ, bỏ qua (bắt buộc lý do; không báo lại trong 7 ngày trừ khi mức tăng) hoặc ghi chú.
 */
router.post('/courses/:courseId/students/:userId/interventions', asyncHandler(async (req: AuthedRequest, res) => {
  const target = await requireStudentOfCourse(req, res);
  if (!target) return;
  const parsed = interventionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: parsed.error.issues[0].message });
  const body = parsed.data;
  const { courseId, userId } = target;

  if (body.action === 'REMINDER_SENT' && !(await firstTime(`analytics:reminder:${courseId}:${userId}`, 86_400))) {
    return res.status(429).json({ success: false, message: 'Sinh viên này đã nhận nhắc nhở trong 24 giờ qua.' });
  }
  const [course, latest, metrics] = await Promise.all([
    prisma.courses.findUnique({ where: { id: courseId }, select: { title: true } }),
    prisma.aI_Analytics_Predictions.findFirst({ where: { user_id: userId, course_id: courseId }, orderBy: { computed_at: 'desc' }, select: { id: true } }),
    prisma.student_Course_Metrics.findUnique({ where: { user_id_course_id: { user_id: userId, course_id: courseId } }, select: { risk_level: true } }),
  ]);

  const intervention = await prisma.risk_Interventions.create({
    data: {
      course_id: courseId,
      student_id: userId,
      instructor_id: req.user!.id,
      prediction_id: latest?.id ?? null,
      action: body.action,
      note: body.action === 'REMINDER_SENT' ? body.message! : body.note || null,
    },
    include: { instructor: { select: { id: true, full_name: true } } },
  });

  if (body.action === 'REMINDER_SENT') {
    // Sinh viên chỉ thấy lời nhắc mang tính hỗ trợ, không thấy mức / xác suất nguy cơ.
    const notification = await prisma.notifications.create({
      data: {
        user_id: userId,
        title: `Nhắc nhở từ giảng viên — ${course?.title ?? 'khóa học'}`.slice(0, 255),
        message: body.message!,
        type: 'REMINDER',
        link_url: `/courses/${courseId}/learn`,
      },
    });
    await publishRealtime(userRoom(userId), 'notification:new', notification);
  }
  if (body.action === 'DISMISSED' && metrics?.risk_level) {
    await prisma.student_Course_Metrics.update({
      where: { user_id_course_id: { user_id: userId, course_id: courseId } },
      data: { risk_alerted_level: metrics.risk_level, risk_alerted_at: new Date() },
    });
  }
  await publishRealtime(staffRoom(courseId), 'risk:intervention', { courseId, userId, intervention });
  res.status(201).json({ success: true, data: { intervention } });
}));

// ── Sinh viên: số liệu của bản thân ─────────────────────────────────────────

router.get('/me', asyncHandler(async (req: AuthedRequest, res) => {
  res.json({ success: true, data: { courses: await myCourses(req.user!.id) } });
}));

/** Phút học theo ngày cộng mọi khóa đang học (Home của app: chuỗi ngày học & mục tiêu hôm nay) — 2 truy vấn. */
router.get('/me/daily', asyncHandler(async (req: AuthedRequest, res) => {
  const days = Math.min(60, Math.max(1, Number(req.query.days) || 14));
  const requested = typeof req.query.courses === 'string' ? req.query.courses.split(',').filter((id) => uuid.safeParse(id).success) : undefined;
  res.json({ success: true, data: await myDailyAcrossCourses(req.user!.id, days, requested) });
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
  // Dùng chung cache KPI từng khóa với GET /courses/:id/overview (trước đây tính lại mọi khóa mỗi lần mở).
  const items = await Promise.all(courses.map(async (course) => ({ course, kpi: await cached(`analytics:course:${course.id}:overview`, OVERVIEW_TTL, () => computeCourseKpi(course.id)) })));
  res.json({ success: true, data: { courses: items } });
}));

/** Sinh viên nguy cơ cao ở mọi khóa đang mở (Tổng quan giảng viên), thay cho danh sách sinh viên của từng khóa. */
router.get('/instructor/high-risk', requireRole([Role.INSTRUCTOR, Role.ADMIN]), asyncHandler(async (req: AuthedRequest, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 3));
  res.json({ success: true, data: await highRiskAcrossCourses(req.user!, limit) });
}));

router.get('/admin/overview', requireRole([Role.ADMIN]), asyncHandler(async (_req: AuthedRequest, res) => {
  const now = new Date();
  const since7 = new Date(now.getTime() - 7 * 86_400_000);
  const since14 = new Date(now.getTime() - 14 * 86_400_000);
  // Tài khoản / khóa đã xóa (xóa mềm) không tính, để khớp số trên trang Quản trị người dùng & danh mục.
  const live = { user: { deleted_at: null }, course: { deleted_at: null } };
  const [usersByRole, courses, enrollments, active7d, eventsPerDay, engagement] = await Promise.all([
    prisma.users.groupBy({ by: ['role'], where: { deleted_at: null }, _count: { _all: true } }),
    prisma.courses.groupBy({ by: ['status'], where: { deleted_at: null }, _count: { _all: true } }),
    prisma.enrollments.count({ where: { status: { not: 'DROPPED' }, ...live } }),
    prisma.$queryRaw<Array<{ users: bigint }>>`SELECT COUNT(DISTINCT user_id) AS users FROM activity_logs WHERE created_at >= ${since7}`,
    prisma.$queryRaw<Array<{ day: Date; events: number }>>`
      SELECT date AS day, SUM(events)::int AS events FROM learning_daily_stats WHERE date >= ${since14}::date GROUP BY date ORDER BY date`,
    prisma.student_Course_Metrics.aggregate({ where: live, _avg: { engagement_score: true } }),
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
