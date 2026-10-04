import { Router } from 'express';
import { z } from 'zod';
import { EnrollmentStatus, Role } from '@prisma/client';
import { CLIENT_EVENT_RULES, ClientEvent, clientEventDedupeKey, clientEventSchema } from '@khoaluanlms/learning-events';
import { prisma } from '../prisma';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { isFirstWithin, trackEvent } from '../services/learning-events.service';
import { getRedisClient, isRedisConnected } from '../services/redis.service';

const router = Router();

const CLIENT_EVENTS_PER_MINUTE = 120;

async function withinRateLimit(userId: string): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis || !isRedisConnected()) return true;
  try {
    const key = `evt:rate:${userId}:${Math.floor(Date.now() / 60_000)}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, 60);
    return count <= CLIENT_EVENTS_PER_MINUTE;
  } catch {
    return true;
  }
}

/** Entity phải thuộc đúng khóa học được khai báo, tránh ghi nhận chéo khóa. */
async function entityBelongsToCourse(event: ClientEvent, userId: string): Promise<boolean> {
  switch (event.event_type) {
    case 'COURSE_VIEW':
      return event.entity_id === event.course_id;
    case 'MATERIAL_OPEN': {
      const material = await prisma.course_Materials.findUnique({
        where: { id: event.entity_id },
        select: { course_id: true, lesson: { select: { course_id: true } } },
      });
      return (material?.course_id ?? material?.lesson?.course_id) === event.course_id;
    }
    case 'RECOMMENDATION_CLICKED':
    case 'RECOMMENDATION_SKIPPED': {
      const recommendation = await prisma.adaptive_Learning_Paths.findUnique({
        where: { id: event.entity_id },
        select: { user_id: true, course_id: true },
      });
      return recommendation?.user_id === userId && recommendation.course_id === event.course_id;
    }
    default:
      return false;
  }
}

/** Sinh viên phải đang theo học; giảng viên phụ trách và admin vẫn được ghi (lọc khi phân tích). */
async function hasCourseAccess(courseId: string, user: NonNullable<AuthenticatedRequest['user']>): Promise<boolean> {
  if (user.role === Role.ADMIN) return true;
  if (user.role === Role.INSTRUCTOR) {
    const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { instructor_id: true } });
    return course?.instructor_id === user.id;
  }
  const enrollment = await prisma.enrollments.findUnique({
    where: { user_id_course_id: { user_id: user.id, course_id: courseId } },
    select: { status: true },
  });
  return Boolean(enrollment && enrollment.status !== EnrollmentStatus.DROPPED);
}

/**
 * POST /api/activity-logs
 * Chỉ nhận các sự kiện trình duyệt được phép gửi (xem CLIENT_EVENT_RULES).
 * Sự kiện nghiệp vụ như hoàn thành bài, nộp bài, chấm điểm chỉ do server phát.
 */
router.post('/', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const event = clientEventSchema.parse(req.body);
    const user = req.user!;

    if (!(await withinRateLimit(user.id))) {
      return res.status(429).json({ success: false, message: 'Gửi sự kiện quá nhanh, vui lòng thử lại sau.' });
    }
    if (!(await hasCourseAccess(event.course_id, user)) || !(await entityBelongsToCourse(event, user.id))) {
      return res.status(202).json({ success: true, data: { recorded: false } });
    }

    const rule = CLIENT_EVENT_RULES[event.event_type];
    if (!(await isFirstWithin(clientEventDedupeKey(user.id, event), rule.dedupeSeconds))) {
      return res.status(202).json({ success: true, data: { recorded: false, deduplicated: true } });
    }

    void trackEvent({
      event_type: event.event_type,
      user_id: user.id,
      actor_role: user.role,
      course_id: event.course_id,
      entity_type: rule.entityType,
      entity_id: event.entity_id,
      metadata: { ...(event.metadata ?? {}), client: true },
    });
    return res.status(202).json({ success: true, data: { recorded: true } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: 'Sự kiện không hợp lệ hoặc không được phép gửi từ trình duyệt.' });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/my', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const logs = await prisma.activity_Logs.findMany({
      where: { user_id: req.user!.id },
      orderBy: { created_at: 'desc' },
      take: 50
    });

    return res.json({ success: true, data: { logs } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
