/**
 * Bộ giới hạn tần suất (Rate Limiter) tại API Gateway.
 *
 * - Hỗ trợ Redis phân tán (INCR + EXPIRE) và tự động chuyển sang bộ nhớ cục bộ (MemoryStore) khi Redis
 *   chưa kết nối hoặc gặp sự cố (fail-open an toàn, không làm gián đoạn hệ thống).
 * - Phân tầng giới hạn theo nhóm đường dẫn (`auth`, `ai`, `upload`, `general`) và định danh theo
 *   `userId` (nếu đã đăng nhập) hoặc địa chỉ IP của client.
 */
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import Redis from 'ioredis';
import type { RateLimitTier } from './router';
import type { GatewayRequest } from './security';

export interface RateLimitRule {
  tier: Exclude<RateLimitTier, 'none'>;
  max: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  count: number;
  limit: number;
  remaining: number;
  limited: boolean;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  hit(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }>;
  reset?(key: string): Promise<void>;
}

/** Bộ đếm trong bộ nhớ (dùng cho test hoặc dự phòng khi Redis không sẵn sàng). */
export class MemoryRateStore implements RateLimitStore {
  private readonly buckets = new Map<string, { count: number; expiresAt: number }>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  async hit(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }> {
    const currentNow = this.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.expiresAt <= currentNow) {
      const expiresAt = currentNow + windowSeconds * 1000;
      this.buckets.set(key, { count: 1, expiresAt });
      return { count: 1, ttlSeconds: windowSeconds };
    }
    existing.count += 1;
    const ttlSeconds = Math.max(1, Math.ceil((existing.expiresAt - currentNow) / 1000));
    return { count: existing.count, ttlSeconds };
  }

  async reset(key: string): Promise<void> {
    this.buckets.delete(key);
  }
}

/** Bộ đếm phân tán trên Redis kèm fallback sang bộ nhớ khi mất kết nối. */
export class RedisRateStore implements RateLimitStore {
  private redis: Redis | null = null;
  private connected = false;
  private readonly fallback = new MemoryRateStore();

  constructor(redisUrl?: string) {
    if (!redisUrl) return;
    try {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times) => Math.min(times * 1000, 10_000),
      });
      this.redis.on('ready', () => {
        this.connected = true;
      });
      this.redis.on('end', () => {
        this.connected = false;
      });
      this.redis.on('error', () => {
        this.connected = false;
      });
    } catch {
      this.redis = null;
    }
  }

  async connect(): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.connect();
    } catch {
      this.connected = false;
    }
  }

  async close(): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
    this.connected = false;
  }

  isRedisReady(): boolean {
    return this.connected;
  }

  async hit(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }> {
    if (!this.redis || !this.connected) {
      return this.fallback.hit(key, windowSeconds);
    }
    try {
      const count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, windowSeconds);
      }
      const ttl = await this.redis.ttl(key);
      return { count, ttlSeconds: ttl > 0 ? ttl : windowSeconds };
    } catch {
      return this.fallback.hit(key, windowSeconds);
    }
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function buildRateLimitKey(tier: Exclude<RateLimitTier, 'none'>, subject: string): string {
  return `gw:rl:${tier}:${subject.trim().toLowerCase()}`;
}

export async function evaluateRateLimit(
  store: RateLimitStore,
  rule: RateLimitRule,
  subject: string,
): Promise<RateLimitResult> {
  const key = buildRateLimitKey(rule.tier, subject);
  const { count, ttlSeconds } = await store.hit(key, rule.windowSeconds);
  const remaining = Math.max(0, rule.max - count);
  return {
    count,
    limit: rule.max,
    remaining,
    limited: count > rule.max,
    retryAfterSeconds: ttlSeconds,
  };
}

export interface GatewayRateLimiterOptions {
  enabled: boolean;
  windowSeconds: number;
  maxGeneral: number;
  maxAuth: number;
  maxAi: number;
  maxUpload: number;
  store: RateLimitStore;
  tierForRequest: (req: Request) => RateLimitTier;
}

export function createGatewayRateLimiter(options: GatewayRateLimiterOptions): RequestHandler {
  const rules: Record<Exclude<RateLimitTier, 'none'>, RateLimitRule> = {
    general: { tier: 'general', max: options.maxGeneral, windowSeconds: options.windowSeconds },
    auth: { tier: 'auth', max: options.maxAuth, windowSeconds: options.windowSeconds },
    ai: { tier: 'ai', max: options.maxAi, windowSeconds: options.windowSeconds },
    upload: { tier: 'upload', max: options.maxUpload, windowSeconds: options.windowSeconds },
  };

  return async (req: GatewayRequest, res: Response, next: NextFunction) => {
    if (!options.enabled || req.method === 'OPTIONS') {
      return next();
    }

    const tier = options.tierForRequest(req);
    if (tier === 'none') {
      return next();
    }

    const rule = rules[tier];
    const ip = clientIp(req);
    // Nhóm auth luôn tính theo IP để chống brute-force; các nhóm còn lại ưu tiên userId nếu đã xác thực.
    const subject = tier === 'auth' || !req.gatewayIdentity?.userId ? `ip:${ip}` : `user:${req.gatewayIdentity.userId}`;

    const state = await evaluateRateLimit(options.store, rule, subject);
    res.setHeader('X-RateLimit-Limit', String(state.limit));
    res.setHeader('X-RateLimit-Remaining', String(state.remaining));
    res.setHeader('X-RateLimit-Reset', String(state.retryAfterSeconds));

    if (state.limited) {
      res.setHeader('Retry-After', String(state.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message: `Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ${state.retryAfterSeconds} giây.`,
        retryAfterSeconds: state.retryAfterSeconds,
      });
    }

    return next();
  };
}

