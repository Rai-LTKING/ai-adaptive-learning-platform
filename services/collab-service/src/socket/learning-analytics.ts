import { Server, Socket } from 'socket.io';
import { prisma } from '../prisma';
import { publishPresencePing } from '../rabbitmq';
import { markAbsent, markPresent, onlineStudents } from '../services/presence.service';
import type { SocketUser } from './index';

/**
 * Realtime cho Learning Analytics:
 * - Room `course:<id>:staff`: chỉ giảng viên phụ trách khóa và admin được vào; nhận số liệu
 *   dashboard do analytics-service / ai-service đẩy qua bridge `collab:sync`.
 * - `learning:ping`: trang học bài báo sinh viên đang học thật (tab hiển thị + có thao tác).
 */

const ACCESS_CACHE_TTL_MS = 5 * 60 * 1000;
const PRESENCE_SWEEP_MS = 15_000;
const PRESENCE_BROADCAST_DEBOUNCE_MS = 2_000;

const enrollmentCache = new Map<string, { ok: boolean; expiresAt: number }>();
const lessonCourseCache = new Map<string, { courseId: string | null; expiresAt: number }>();

async function isActiveStudent(userId: string, courseId: string): Promise<boolean> {
  const cacheKey = `${userId}:${courseId}`;
  const hit = enrollmentCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.ok;
  const enrollment = await prisma.enrollments.findUnique({
    where: { user_id_course_id: { user_id: userId, course_id: courseId } },
    select: { status: true },
  });
  const ok = enrollment?.status === 'ACTIVE' || enrollment?.status === 'COMPLETED';
  enrollmentCache.set(cacheKey, { ok, expiresAt: Date.now() + ACCESS_CACHE_TTL_MS });
  return ok;
}

async function lessonCourse(lessonId: string): Promise<string | null> {
  const hit = lessonCourseCache.get(lessonId);
  if (hit && hit.expiresAt > Date.now()) return hit.courseId;
  const lesson = await prisma.lessons.findUnique({ where: { id: lessonId }, select: { course_id: true } });
  const courseId = lesson?.course_id ?? null;
  lessonCourseCache.set(lessonId, { courseId, expiresAt: Date.now() + ACCESS_CACHE_TTL_MS });
  return courseId;
}

export async function canViewCourseAnalytics(user: SocketUser, courseId: string): Promise<boolean> {
  if (user.role === 'ADMIN') return true;
  if (user.role !== 'INSTRUCTOR') return false;
  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { instructor_id: true } });
  return course?.instructor_id === user.id;
}

export function staffRoom(courseId: string) {
  return `course:${courseId}:staff`;
}

// Trạng thái phát presence: chỉ gửi khi danh sách thay đổi.
const lastBroadcast = new Map<string, string>();
const pendingBroadcast = new Map<string, NodeJS.Timeout>();

async function broadcastPresence(io: Server, courseId: string, force = false) {
  const studentIds = (await onlineStudents(courseId)).sort();
  const signature = studentIds.join(',');
  if (!force && lastBroadcast.get(courseId) === signature) return;
  lastBroadcast.set(courseId, signature);
  if (studentIds.length === 0 && !force) lastBroadcast.delete(courseId);
  io.to(staffRoom(courseId)).emit('analytics:presence', {
    courseId,
    online: studentIds.length,
    studentIds,
    updated_at: new Date().toISOString(),
  });
}

function schedulePresenceBroadcast(io: Server, courseId: string) {
  if (pendingBroadcast.has(courseId)) return;
  pendingBroadcast.set(courseId, setTimeout(() => {
    pendingBroadcast.delete(courseId);
    void broadcastPresence(io, courseId).catch(() => {});
  }, PRESENCE_BROADCAST_DEBOUNCE_MS));
}

/** Quét định kỳ để sinh viên ngừng ping (đóng máy, mất mạng) tự rơi khỏi danh sách đang học. */
export function startPresenceSweeper(io: Server) {
  setInterval(() => {
    for (const courseId of [...lastBroadcast.keys()]) {
      void broadcastPresence(io, courseId).catch(() => {});
    }
  }, PRESENCE_SWEEP_MS).unref();
}

export function registerLearningAnalyticsHandlers(io: Server, socket: Socket, user: SocketUser) {
  // Mảng (không dùng Set) để dữ liệu vẫn đọc được qua Redis adapter khi fetchSockets() trên nhiều instance.
  socket.data.presenceCourseIds = [] as string[];

  socket.on('join_course_analytics', async (data: { courseId?: string }, ack?: (res: any) => void) => {
    try {
      const courseId = data?.courseId;
      if (!courseId || !(await canViewCourseAnalytics(user, courseId))) {
        ack?.({ success: false, message: 'Bạn không có quyền xem phân tích của khóa học này.' });
        return;
      }
      await socket.join(staffRoom(courseId));
      const studentIds = await onlineStudents(courseId);
      ack?.({ success: true, presence: { courseId, online: studentIds.length, studentIds, updated_at: new Date().toISOString() } });
    } catch (err: any) {
      ack?.({ success: false, message: err.message });
    }
  });

  socket.on('leave_course_analytics', (data: { courseId?: string }) => {
    if (data?.courseId) void socket.leave(staffRoom(data.courseId));
  });

  socket.on('learning:ping', async (data: { courseId?: string; lessonId?: string | null }) => {
    try {
      const courseId = data?.courseId;
      if (!courseId || user.role !== 'STUDENT') return;
      if (!(await isActiveStudent(user.id, courseId))) return;
      const lessonId = data.lessonId && (await lessonCourse(data.lessonId)) === courseId ? data.lessonId : null;

      const tracked = socket.data.presenceCourseIds as string[];
      if (!tracked.includes(courseId)) tracked.push(courseId);
      const becameOnline = await markPresent(courseId, user.id);
      if (becameOnline) schedulePresenceBroadcast(io, courseId);
      void publishPresencePing({ userId: user.id, courseId, lessonId });
    } catch (err: any) {
      console.warn('⚠️ [Presence] ping failed:', err.message);
    }
  });

  socket.on('learning:leave', async (data: { courseId?: string }) => {
    const courseId = data?.courseId;
    if (!courseId) return;
    socket.data.presenceCourseIds = (socket.data.presenceCourseIds as string[]).filter((id) => id !== courseId);
    await removePresenceIfNoOtherTab(io, user.id, courseId, socket.id);
  });

  socket.on('disconnect', async () => {
    for (const courseId of socket.data.presenceCourseIds as string[]) {
      await removePresenceIfNoOtherTab(io, user.id, courseId, socket.id).catch(() => {});
    }
  });
}

/** Sinh viên mở nhiều tab: chỉ rời "đang học" khi không còn tab nào khác đang học khóa đó. */
async function removePresenceIfNoOtherTab(io: Server, userId: string, courseId: string, socketId: string) {
  const sockets = await io.in(`user:${userId}`).fetchSockets();
  const stillLearning = sockets.some((other) => other.id !== socketId && Array.isArray(other.data?.presenceCourseIds) && other.data.presenceCourseIds.includes(courseId));
  if (stillLearning) return;
  await markAbsent(courseId, userId);
  schedulePresenceBroadcast(io, courseId);
}
