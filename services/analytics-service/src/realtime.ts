import { LearningEvent } from '@khoaluanlms/learning-events';
import { config } from './env';
import { prisma } from './prisma';
import { cacheDel, publishRealtime, staffRoom, userRoom } from './redis';
import { recomputeStudentCourse, studentSafeMetrics } from './metrics/recompute';
import { computeCourseKpi } from './metrics/course-kpi';

/**
 * Điều phối cập nhật realtime cho dashboard:
 * - nhiều sự kiện của cùng sinh viên × khóa trong vài giây chỉ tính lại 1 lần;
 * - KPI của khóa gửi tối đa 1 lần / `courseKpiDelayMs` cho room giảng viên.
 */

const pendingStudents = new Map<string, NodeJS.Timeout>();
const pendingCourses = new Map<string, NodeJS.Timeout>();

export function scheduleStudentRecompute(userId: string, courseId: string): void {
  const key = `${userId}|${courseId}`;
  if (pendingStudents.has(key)) return;
  pendingStudents.set(key, setTimeout(() => {
    pendingStudents.delete(key);
    void recomputeAndPush(userId, courseId);
  }, config.recomputeDelayMs));
}

export function scheduleCourseKpi(courseId: string): void {
  if (pendingCourses.has(courseId)) return;
  pendingCourses.set(courseId, setTimeout(() => {
    pendingCourses.delete(courseId);
    void pushCourseKpi(courseId);
  }, config.courseKpiDelayMs));
}

export async function recomputeAndPush(userId: string, courseId: string): Promise<void> {
  try {
    const metrics = await recomputeStudentCourse(userId, courseId);
    await cacheDel(`analytics:course:${courseId}:overview`, `analytics:course:${courseId}:students`, `analytics:me:${userId}`);
    if (metrics) {
      const student = await studentInfo(userId);
      await publishRealtime(staffRoom(courseId), 'analytics:student_updated', { courseId, student, metrics, updated_at: metrics.updated_at });
      await publishRealtime(userRoom(userId), 'analytics:me_updated', { courseId, metrics: studentSafeMetrics(metrics), updated_at: metrics.updated_at });
    } else {
      await publishRealtime(staffRoom(courseId), 'analytics:student_removed', { courseId, userId });
    }
    scheduleCourseKpi(courseId);
  } catch (error: any) {
    console.warn(`⚠️ [Analytics] Recompute ${userId}/${courseId} failed:`, error.message);
  }
}

async function pushCourseKpi(courseId: string): Promise<void> {
  try {
    const kpi = await computeCourseKpi(courseId);
    await publishRealtime(staffRoom(courseId), 'analytics:course_kpi', kpi);
  } catch (error: any) {
    console.warn(`⚠️ [Analytics] Course KPI ${courseId} failed:`, error.message);
  }
}

// ── Luồng "Hoạt động mới" cho giảng viên ─────────────────────────────────────

interface CacheEntry<T> { value: T; expiresAt: number }
const nameCache = new Map<string, CacheEntry<{ id: string; full_name: string; student_code: string | null; avatar_url: string | null }>>();
const titleCache = new Map<string, CacheEntry<string | null>>();
const TTL_MS = 10 * 60 * 1000;

async function studentInfo(userId: string) {
  const hit = nameCache.get(userId);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const user = await prisma.users.findUnique({ where: { id: userId }, select: { id: true, full_name: true, student_code: true, avatar_url: true } });
  const value = user ?? { id: userId, full_name: 'Sinh viên', student_code: null, avatar_url: null };
  nameCache.set(userId, { value, expiresAt: Date.now() + TTL_MS });
  return value;
}

async function entityTitle(entityType: string, entityId: string | null | undefined): Promise<string | null> {
  if (!entityId) return null;
  const key = `${entityType}:${entityId}`;
  const hit = titleCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  let title: string | null = null;
  switch (entityType) {
    case 'LESSON': title = (await prisma.lessons.findUnique({ where: { id: entityId }, select: { title: true } }))?.title ?? null; break;
    case 'MATERIAL': title = (await prisma.course_Materials.findUnique({ where: { id: entityId }, select: { file_name: true } }))?.file_name ?? null; break;
    case 'QUIZ': title = (await prisma.quizzes.findUnique({ where: { id: entityId }, select: { title: true } }))?.title ?? null; break;
    case 'ASSIGNMENT': title = (await prisma.assignments.findUnique({ where: { id: entityId }, select: { title: true } }))?.title ?? null; break;
    case 'WORKSPACE': title = (await prisma.workspaces.findUnique({ where: { id: entityId }, select: { name: true } }))?.name ?? null; break;
  }
  titleCache.set(key, { value: title, expiresAt: Date.now() + TTL_MS });
  return title;
}

/**
 * Nạp trước tên sinh viên và tiêu đề đối tượng cho một loạt sự kiện bằng một truy vấn mỗi loại (thay vì 2 truy vấn
 * mỗi sự kiện khi cache nguội); feedItem sau đó chỉ đọc cache trong bộ nhớ.
 */
export async function warmFeedCaches(events: Array<{ user_id: string; entity_type: string; entity_id?: string | null }>): Promise<void> {
  const now = Date.now();
  const fresh = <T>(cache: Map<string, CacheEntry<T>>, key: string) => (cache.get(key)?.expiresAt ?? 0) > now;
  const userIds = [...new Set(events.map((e) => e.user_id))].filter((id) => !fresh(nameCache, id));
  const byType = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.entity_id || fresh(titleCache, `${e.entity_type}:${e.entity_id}`)) continue;
    if (!byType.has(e.entity_type)) byType.set(e.entity_type, new Set());
    byType.get(e.entity_type)!.add(e.entity_id);
  }
  const ids = (type: string) => [...(byType.get(type) ?? [])];
  const [users, lessons, materials, quizzes, assignments, workspaces] = await Promise.all([
    userIds.length ? prisma.users.findMany({ where: { id: { in: userIds } }, select: { id: true, full_name: true, student_code: true, avatar_url: true } }) : [],
    ids('LESSON').length ? prisma.lessons.findMany({ where: { id: { in: ids('LESSON') } }, select: { id: true, title: true } }) : [],
    ids('MATERIAL').length ? prisma.course_Materials.findMany({ where: { id: { in: ids('MATERIAL') } }, select: { id: true, file_name: true } }) : [],
    ids('QUIZ').length ? prisma.quizzes.findMany({ where: { id: { in: ids('QUIZ') } }, select: { id: true, title: true } }) : [],
    ids('ASSIGNMENT').length ? prisma.assignments.findMany({ where: { id: { in: ids('ASSIGNMENT') } }, select: { id: true, title: true } }) : [],
    ids('WORKSPACE').length ? prisma.workspaces.findMany({ where: { id: { in: ids('WORKSPACE') } }, select: { id: true, name: true } }) : [],
  ]);
  const expiresAt = now + TTL_MS;
  for (const u of users) nameCache.set(u.id, { value: u, expiresAt });
  const put = (type: string, rows: Array<{ id: string }>, title: (row: any) => string | null) => {
    const found = new Set(rows.map((r) => r.id));
    for (const row of rows) titleCache.set(`${type}:${row.id}`, { value: title(row), expiresAt });
    for (const id of ids(type)) if (!found.has(id)) titleCache.set(`${type}:${id}`, { value: null, expiresAt });
  };
  put('LESSON', lessons, (r) => r.title);
  put('MATERIAL', materials, (r) => r.file_name);
  put('QUIZ', quizzes, (r) => r.title);
  put('ASSIGNMENT', assignments, (r) => r.title);
  put('WORKSPACE', workspaces, (r) => r.name);
}

/** Sự kiện đáng hiện trên luồng hoạt động của giảng viên (bỏ ping, xem trang, thao tác nhỏ). */
const FEED_EVENTS = new Set([
  'COURSE_ENROLL', 'LESSON_COMPLETE', 'QUIZ_START', 'QUIZ_SUBMIT', 'QUIZ_GRADED',
  'ASSIGNMENT_SUBMIT', 'ASSIGNMENT_EDIT', 'MATERIAL_OPEN', 'LESSON_VIEW', 'TASK_COMPLETED', 'MEETING_JOINED',
]);
const FEED_PER_COURSE_PER_BATCH = 15;

export async function feedItem(event: Pick<LearningEvent, 'event_id' | 'event_type' | 'user_id' | 'course_id' | 'entity_type' | 'entity_id' | 'occurred_at' | 'metadata'>) {
  const [student, title] = await Promise.all([studentInfo(event.user_id), entityTitle(event.entity_type, event.entity_id)]);
  const metadata = event.metadata ?? {};
  return {
    event_id: event.event_id,
    event_type: event.event_type,
    occurred_at: event.occurred_at,
    student,
    entity: { type: event.entity_type, id: event.entity_id ?? null, title },
    detail: {
      score: typeof metadata.score === 'number' ? metadata.score : undefined,
      is_late: typeof metadata.is_late === 'boolean' ? metadata.is_late : undefined,
      is_passed: typeof metadata.is_passed === 'boolean' ? metadata.is_passed : undefined,
    },
  };
}

export function isFeedEvent(eventType: string): boolean {
  return FEED_EVENTS.has(eventType);
}

export async function pushActivityFeed(events: LearningEvent[]): Promise<void> {
  const perCourse = new Map<string, LearningEvent[]>();
  for (const event of events) {
    if (!event.course_id || event.actor_role !== 'STUDENT' || !isFeedEvent(event.event_type)) continue;
    const list = perCourse.get(event.course_id) ?? [];
    if (list.length < FEED_PER_COURSE_PER_BATCH) list.push(event);
    perCourse.set(event.course_id, list);
  }
  for (const [courseId, list] of perCourse) {
    await warmFeedCaches(list);
    const items = await Promise.all(list.map(feedItem));
    for (const item of items) await publishRealtime(staffRoom(courseId), 'analytics:activity', { courseId, ...item });
  }
}
