import { LearningEventPublisher, LearningEventType } from '@khoaluanlms/learning-events';
import { prisma } from './prisma';

/**
 * Phát sự kiện cộng tác lên exchange `learning.events` cho analytics-service
 * (thành phần "Cộng tác" của Engagement Score).
 *
 * Best-effort giống redis.ts: RabbitMQ lỗi thì bỏ qua, không bao giờ chặn hay làm
 * hỏng luồng socket realtime. collab-service không ghi fallback vào DB vì sự kiện
 * cộng tác không quyết định tiến độ hay điểm số.
 */

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const CACHE_TTL_MS = 10 * 60 * 1000;

const publisher = new LearningEventPublisher({ url: RABBITMQ_URL, source: 'collab-service', logPrefix: '⚠️ [Collab Service]' });

interface CacheEntry<T> { value: T; expiresAt: number }
const workspaceCourseCache = new Map<string, CacheEntry<string | null>>();
const userRoleCache = new Map<string, CacheEntry<string>>();

async function cached<T>(cache: Map<string, CacheEntry<T>>, key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await load();
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

/** Workspace con (subgroup) thuộc khóa học của workspace cha. */
export function courseIdOfWorkspace(workspaceId: string): Promise<string | null> {
  return cached(workspaceCourseCache, workspaceId, async () => {
    const workspace = await prisma.workspaces.findUnique({
      where: { id: workspaceId },
      select: { course_id: true, parent: { select: { course_id: true } } },
    });
    return workspace?.course_id ?? workspace?.parent?.course_id ?? null;
  });
}

function roleOfUser(userId: string): Promise<string> {
  return cached(userRoleCache, userId, async () => {
    const user = await prisma.users.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role ?? 'STUDENT';
  });
}

export async function publishCollabEvent(
  eventType: LearningEventType,
  params: { userId: string; workspaceId: string; entityId?: string; metadata?: Record<string, unknown> },
): Promise<void> {
  try {
    const [courseId, role] = await Promise.all([courseIdOfWorkspace(params.workspaceId), roleOfUser(params.userId)]);
    await publisher.publish({
      event_type: eventType,
      user_id: params.userId,
      actor_role: role as 'STUDENT' | 'INSTRUCTOR' | 'ADMIN',
      course_id: courseId,
      entity_type: 'WORKSPACE',
      entity_id: params.entityId ?? params.workspaceId,
      metadata: { workspace_id: params.workspaceId, ...(params.metadata ?? {}) },
    });
  } catch (err: any) {
    console.warn('⚠️ [Collab Service] Failed to publish activity event:', err.message);
  }
}

/** Sự kiện "đang học" (metric-only): dùng tính phút học thực, không lưu từng dòng. */
export async function publishPresencePing(params: { userId: string; courseId: string; lessonId?: string | null }): Promise<void> {
  await publisher.publish({
    event_type: 'PRESENCE_PING',
    user_id: params.userId,
    actor_role: 'STUDENT',
    course_id: params.courseId,
    entity_type: params.lessonId ? 'LESSON' : 'COURSE',
    entity_id: params.lessonId ?? params.courseId,
  });
}
