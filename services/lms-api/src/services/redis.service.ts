import Redis from 'ioredis';

let redisClient: Redis | null = null;
let isConnected = false;

export function initRedis(): Redis | null {
  if (redisClient) return redisClient;

  const redisUrl = process.env.REDIS_URL;
  const host = process.env.REDIS_HOST || 'localhost';
  const port = parseInt(process.env.REDIS_PORT || '6379', 10);
  const password = process.env.REDIS_PASSWORD || undefined;

  try {
    if (redisUrl && redisUrl.includes('://')) {
      redisClient = new Redis(redisUrl, {
        maxRetriesPerRequest: 2,
        connectTimeout: 8000,
        retryStrategy(times) {
          if (times > 3) {
            console.warn('[RedisService] Đã thử kết nối 3 lần thất bại. Tạm ngưng kết nối lại để đảm bảo server hoạt động bình thường.');
            return null; // Stop retrying
          }
          return Math.min(times * 1000, 3000);
        },
      });
    } else {
      redisClient = new Redis({
        host,
        port,
        password,
        maxRetriesPerRequest: 2,
        connectTimeout: 8000,
        retryStrategy(times) {
          if (times > 3) {
            console.warn('[RedisService] Đã thử kết nối 3 lần thất bại. Tạm ngưng kết nối lại.');
            return null;
          }
          return Math.min(times * 1000, 3000);
        },
      });
    }

    redisClient.on('connect', () => {
      isConnected = true;
      console.log(`⚡ [RedisService] Đã kết nối thành công tới Redis (${host}:${port})!`);
    });

    redisClient.on('error', (err: any) => {
      isConnected = false;
      // Handle wrong password or unreachable gracefully
      if (err.message && err.message.includes('WRONGPASS')) {
        console.warn('⚠️ [RedisService] Mật khẩu Redis Cloud chưa chính xác (Vui lòng kiểm tra Default User Password trong Redis Cloud Console). Hệ thống chuyển sang chế độ dự phòng.');
      } else {
        console.warn(`⚠️ [RedisService] Cảnh báo kết nối Redis: ${err.message}`);
      }
    });
  } catch (error: any) {
    console.warn(`⚠️ [RedisService] Không thể khởi tạo kết nối Redis: ${error.message}`);
    redisClient = null;
    isConnected = false;
  }

  return redisClient;
}

export function isRedisConnected(): boolean {
  return isConnected && !!redisClient;
}

export function getRedisClient(): Redis | null {
  if (!redisClient) {
    return initRedis();
  }
  return redisClient;
}

/**
 * Lấy dữ liệu từ Redis cache
 */
export async function getCache<T = any>(key: string): Promise<T | null> {
  if (!isConnected || !redisClient) return null;
  try {
    const data = await redisClient.get(key);
    if (!data) return null;
    return JSON.parse(data) as T;
  } catch (err) {
    return null;
  }
}

/**
 * Ghi dữ liệu vào Redis cache kèm TTL (mặc định 300s = 5 phút)
 */
export async function setCache(key: string, value: any, ttlSeconds: number = 300): Promise<void> {
  if (!isConnected || !redisClient) return;
  try {
    const str = JSON.stringify(value);
    if (ttlSeconds > 0) {
      await redisClient.set(key, str, 'EX', ttlSeconds);
    } else {
      await redisClient.set(key, str);
    }
  } catch (err) {
    // Ignore cache set errors
  }
}

/**
 * Xóa 1 cache key
 */
export async function delCache(key: string): Promise<void> {
  if (!isConnected || !redisClient) return;
  try {
    await redisClient.del(key);
  } catch (err) {
    // Ignore cache del errors
  }
}

/**
 * Xóa cache theo pattern
 */
export async function delCachePattern(pattern: string): Promise<void> {
  if (!isConnected || !redisClient) return;
  try {
    const keys = await redisClient.keys(pattern);
    if (keys.length > 0) {
      await redisClient.del(...keys);
    }
  } catch (err) {
    // Ignore
  }
}
