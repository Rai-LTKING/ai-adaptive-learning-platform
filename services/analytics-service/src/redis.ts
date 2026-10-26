import Redis from 'ioredis';
import { config } from './env';

/**
 * Một kết nối Redis dùng cho: chống trùng sự kiện đo lường, cache API và publish
 * realtime lên kênh `collab:sync` (collab-service phát lại vào room Socket.IO).
 * Redis lỗi thì mọi hàm ở đây đều bỏ qua an toàn.
 */
let client: Redis | null = null;

export function redis(): Redis | null {
  if (!client || client.status === 'end') {
    client = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => (times > 10 ? null : Math.min(times * 500, 5000)),
    });
    client.on('error', (err) => console.warn('⚠️ [Analytics] Redis error:', err.message));
  }
  return client.status === 'ready' ? client : null;
}

/** Chờ Redis sẵn sàng lúc khởi động (tối đa `timeoutMs`), để các sự kiện đầu tiên vẫn được chống trùng. */
export async function connectRedis(timeoutMs = 5000): Promise<boolean> {
  redis();
  if (client?.status === 'ready') return true;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    client?.once('ready', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

/** true nếu khóa chưa tồn tại (lần đầu trong `ttlSeconds`). Redis lỗi thì coi như lần đầu. */
export async function firstTime(key: string, ttlSeconds: number): Promise<boolean> {
  const r = redis();
  if (!r) return true;
  try {
    return (await r.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
  } catch {
    return true;
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const r = redis();
  if (!r) return null;
  try {
    const raw = await r.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Đọc cache; trượt thì tính rồi lưu (trước đây các route ghi lại cache cả khi trúng). */
export async function cached<T>(key: string, ttlSeconds: number, compute: () => Promise<T>): Promise<T> {
  const hit = await cacheGet<T>(key);
  if (hit !== null) return hit;
  const value = await compute();
  await cacheSet(key, value, ttlSeconds);
  return value;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const r = redis();
  if (!r) return;
  try {
    await r.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    // ignore
  }
}

export async function cacheDel(...keys: string[]): Promise<void> {
  const r = redis();
  if (!r || keys.length === 0) return;
  try {
    await r.del(...keys);
  } catch {
    // ignore
  }
}

export async function setLastSeen(userId: string, courseId: string, at: Date): Promise<void> {
  const r = redis();
  if (!r) return;
  try {
    await r.set(`lastseen:${userId}:${courseId}`, String(at.getTime()), 'EX', 60 * 60 * 24 * 30);
  } catch {
    // ignore
  }
}

export async function getLastSeen(userId: string, courseId: string): Promise<Date | null> {
  const r = redis();
  if (!r) return null;
  try {
    const raw = await r.get(`lastseen:${userId}:${courseId}`);
    return raw ? new Date(Number(raw)) : null;
  } catch {
    return null;
  }
}

export async function publishRealtime(room: string, event: string, data: unknown): Promise<void> {
  const r = redis();
  if (!r) return;
  try {
    await r.publish('collab:sync', JSON.stringify({ room, event, data }));
  } catch {
    // ignore
  }
}

export const staffRoom = (courseId: string) => `course:${courseId}:staff`;
export const userRoom = (userId: string) => `user:${userId}`;
