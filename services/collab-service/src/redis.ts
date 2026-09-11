import Redis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let redisAvailable = false;

const REDIS_OPTIONS = {
  maxRetriesPerRequest: 1,
  enableReadyCheck: false,
  lazyConnect: true,
  retryStrategy(times: number): number | null {
    if (times > 3) {
      if (redisAvailable) {
        console.warn('⚠️ [Collab Service] Redis connection failed after retries. Running in single-instance mode.');
        redisAvailable = false;
      }
      return null; // Stop retrying
    }
    return Math.min(times * 200, 2000);
  },
};

async function initRedis(): Promise<void> {
  try {
    // Create both clients BEFORE connecting to avoid race condition
    pubClient = new Redis(REDIS_URL, REDIS_OPTIONS);
    subClient = new Redis(REDIS_URL, REDIS_OPTIONS);

    pubClient.on('connect', () => {
      redisAvailable = true;
      console.log('✅ [Collab Service] Redis pub client connected.');
    });

    pubClient.on('error', (err) => {
      console.warn('⚠️ [Collab Service] Redis pub error:', err.message);
    });

    subClient.on('connect', () => {
      console.log('✅ [Collab Service] Redis sub client connected.');
    });

    subClient.on('error', (err) => {
      console.warn('⚠️ [Collab Service] Redis sub error:', err.message);
    });

    // Connect both concurrently
    await Promise.all([pubClient.connect(), subClient.connect()]);
    redisAvailable = true;
    console.log('✅ [Collab Service] Redis Pub/Sub ready for @socket.io/redis-adapter.');
  } catch (err: any) {
    console.warn('⚠️ [Collab Service] Redis unavailable at startup — using in-memory mode:', err.message);
    pubClient = null;
    subClient = null;
    redisAvailable = false;
  }
}

// Initialize Redis non-blocking (don't await here to avoid delaying server start)
initRedis().catch(() => {});

// ─────────────────────────────────────────────────────────
// Cross-service sync bridge (lms-api -> collab-service)
// ─────────────────────────────────────────────────────────
// A dedicated connection (separate from pubClient/subClient, which are owned
// by @socket.io/redis-adapter) so other services — e.g. lms-api creating a
// course workspace or syncing an enrollment — can publish a lightweight
// "collab:sync" event that gets re-broadcast to the right Socket.IO room.
// Best-effort: if Redis is unavailable, cross-service writes still succeed,
// clients just pick up the change on next fetch/reconnect instead of live.
export const COLLAB_SYNC_CHANNEL = 'collab:sync';

export interface CollabSyncMessage {
  room: string;
  event: string;
  data: any;
}

export function subscribeToCollabSync(onMessage: (msg: CollabSyncMessage) => void): void {
  const bridgeClient = new Redis(REDIS_URL, { ...REDIS_OPTIONS, lazyConnect: true });

  bridgeClient.on('error', (err) => {
    console.warn('⚠️ [Collab Service] Sync bridge Redis error:', err.message);
  });

  bridgeClient.on('connect', () => {
    console.log('✅ [Collab Service] Sync bridge connected — listening on collab:sync.');
  });

  bridgeClient.connect().then(() => {
    bridgeClient.subscribe(COLLAB_SYNC_CHANNEL).catch(() => {});
  }).catch(() => {
    console.warn('⚠️ [Collab Service] Sync bridge unavailable — cross-service events will not be realtime.');
  });

  bridgeClient.on('message', (channel, raw) => {
    if (channel !== COLLAB_SYNC_CHANNEL) return;
    try {
      const msg = JSON.parse(raw) as CollabSyncMessage;
      if (msg?.room && msg?.event) onMessage(msg);
    } catch {
      // Ignore malformed sync messages
    }
  });
}

export { pubClient, subClient, redisAvailable };
