import Redis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let redisAvailable = false;

try {
  pubClient = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    retryStrategy(times) {
      if (times > 3) {
        console.warn('⚠️ [Collab Service] Redis connection timed out. Falling back to in-memory mode.');
        return null;
      }
      return Math.min(times * 100, 2000);
    },
    lazyConnect: true,
  });

  pubClient.on('connect', () => {
    redisAvailable = true;
    console.log('✅ [Collab Service] Connected to Redis Pub/Sub successfully.');
  });

  pubClient.on('error', (err) => {
    if (redisAvailable) {
      console.warn('⚠️ [Collab Service] Redis error:', err.message);
    }
  });

  // Connect non-blocking
  pubClient.connect().then(() => {
    subClient = pubClient!.duplicate();
  }).catch(() => {
    console.warn('⚠️ [Collab Service] Could not connect to Redis at startup. Running in single-instance in-memory mode.');
  });
} catch (err: any) {
  console.warn('⚠️ [Collab Service] Redis init skipped:', err.message);
}

export { pubClient, subClient, redisAvailable };
