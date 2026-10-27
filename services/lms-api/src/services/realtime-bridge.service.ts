import Redis from 'ioredis';

/**
 * Realtime bridge lms-api -> collab-service.
 *
 * lms-api không giữ kết nối Socket.IO. Muốn đẩy sự kiện tới trình duyệt, lms-api
 * publish `{ room, event, data }` lên kênh Redis `collab:sync`; collab-service
 * subscribe kênh này và phát lại vào đúng room (`user:<id>`, `workspace:<id>`,
 * `course:<id>:staff`, ...).
 *
 * Dùng kết nối riêng (COLLAB_SYNC_REDIS_URL) thay vì client cache của
 * redis.service.ts, vì cache có thể trỏ tới một Redis khác với Redis mà
 * collab-service đang lắng nghe.
 *
 * Best-effort: Redis lỗi thì bỏ qua, dữ liệu trong DB vẫn đúng và client sẽ
 * thấy thay đổi ở lần tải lại kế tiếp.
 */

export const COLLAB_SYNC_CHANNEL = 'collab:sync';
const COLLAB_SYNC_REDIS_URL = process.env.COLLAB_SYNC_REDIS_URL || 'redis://localhost:6379';

let bridgeClient: Redis | null = null;

function getBridgeClient(): Redis {
  // retryStrategy trả null sau vài lần thử khiến client chuyển sang trạng thái 'end'
  // vĩnh viễn; tạo lại client để Redis khởi động muộn vẫn nhận được sự kiện sau đó.
  if (!bridgeClient || bridgeClient.status === 'end') {
    bridgeClient = new Redis(COLLAB_SYNC_REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 2000)),
    });
    bridgeClient.on('error', (err) => {
      console.warn('⚠️ [Realtime Bridge] Redis error:', err.message);
    });
  }
  return bridgeClient;
}

export async function publishRealtime(room: string, event: string, data: unknown): Promise<void> {
  try {
    await getBridgeClient().publish(COLLAB_SYNC_CHANNEL, JSON.stringify({ room, event, data }));
  } catch {
    // Non-critical: realtime push is best-effort.
  }
}

export function publishToUser(userId: string, event: string, data: unknown): Promise<void> {
  return publishRealtime(`user:${userId}`, event, data);
}

export function publishToCourseStaff(courseId: string, event: string, data: unknown): Promise<void> {
  return publishRealtime(`course:${courseId}:staff`, event, data);
}

/** Đóng kết nối Redis của bridge (tắt service / kết thúc test). */
export async function closeRealtimeBridge(): Promise<void> {
  const client = bridgeClient;
  bridgeClient = null;
  if (client) await client.quit().catch(() => client.disconnect());
}
