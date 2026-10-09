import { pubClient, redisAvailable } from '../redis';

/**
 * Theo dõi sinh viên "đang học" theo khóa: trang học bài gửi `learning:ping` mỗi 60 giây
 * khi tab đang hiển thị và có thao tác. Một sinh viên được tính là đang học nếu ping
 * trong 2 phút gần nhất.
 *
 * Lưu trong Redis sorted set `presence:course:<id>` (score = thời điểm ping) để nhiều
 * instance collab-service dùng chung; Redis lỗi thì dùng bộ nhớ trong tiến trình.
 */

export const PRESENCE_WINDOW_MS = 2 * 60 * 1000;

const memory = new Map<string, Map<string, number>>();

function key(courseId: string) {
  return `presence:course:${courseId}`;
}

function redis() {
  return redisAvailable && pubClient && pubClient.status === 'ready' ? pubClient : null;
}

/** Trả về true nếu sinh viên vừa chuyển từ "không học" sang "đang học". */
export async function markPresent(courseId: string, userId: string, now = Date.now()): Promise<boolean> {
  const client = redis();
  if (client) {
    try {
      const previous = await client.zscore(key(courseId), userId);
      await client.zadd(key(courseId), now, userId);
      await client.pexpire(key(courseId), PRESENCE_WINDOW_MS * 2);
      return previous === null || now - Number(previous) > PRESENCE_WINDOW_MS;
    } catch {
      // fall through to memory
    }
  }
  const course = memory.get(courseId) ?? new Map<string, number>();
  const previous = course.get(userId);
  course.set(userId, now);
  memory.set(courseId, course);
  return previous === undefined || now - previous > PRESENCE_WINDOW_MS;
}

export async function markAbsent(courseId: string, userId: string): Promise<void> {
  const client = redis();
  if (client) {
    try {
      await client.zrem(key(courseId), userId);
      return;
    } catch {
      // fall through
    }
  }
  memory.get(courseId)?.delete(userId);
}

export async function onlineStudents(courseId: string, now = Date.now()): Promise<string[]> {
  const since = now - PRESENCE_WINDOW_MS;
  const client = redis();
  if (client) {
    try {
      await client.zremrangebyscore(key(courseId), 0, since);
      return await client.zrangebyscore(key(courseId), since, '+inf');
    } catch {
      // fall through
    }
  }
  const course = memory.get(courseId);
  if (!course) return [];
  for (const [userId, seenAt] of course) if (seenAt < since) course.delete(userId);
  return [...course.keys()];
}
