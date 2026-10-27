/**
 * Giới hạn tần suất bằng Redis (cửa sổ cố định, INCR + EXPIRE). Khi Redis không sẵn sàng thì cho qua (fail-open)
 * để sự cố hạ tầng không khóa mọi người khỏi đăng nhập; lỗi được ghi log.
 */
import type { NextFunction, Request, Response } from 'express';
import { getRedisClient, isRedisConnected } from '../services/redis.service';

export interface LimitRule {
  /** Tên nhóm, thành phần đầu của khóa Redis. */
  name: string;
  max: number;
  windowSeconds: number;
}

export interface LimitState {
  count: number;
  limited: boolean;
  retryAfterSeconds: number;
}

const PREFIX = 'rl';

export function limitKey(rule: Pick<LimitRule, 'name'>, subject: string): string {
  return `${PREFIX}:${rule.name}:${subject.trim().toLowerCase()}`;
}

/** Đọc số lần đã dùng mà không tăng. */
export async function peekLimit(rule: LimitRule, subject: string): Promise<LimitState> {
  const redis = getRedisClient();
  if (!redis || !isRedisConnected()) return { count: 0, limited: false, retryAfterSeconds: 0 };
  try {
    const key = limitKey(rule, subject);
    const [count, ttl] = await Promise.all([redis.get(key), redis.ttl(key)]);
    const used = Number(count ?? 0);
    return { count: used, limited: used >= rule.max, retryAfterSeconds: ttl > 0 ? ttl : rule.windowSeconds };
  } catch (error) {
    console.error('rate-limit peek failed:', error);
    return { count: 0, limited: false, retryAfterSeconds: 0 };
  }
}

/** Tăng bộ đếm; trả về trạng thái sau khi tăng. */
export async function hitLimit(rule: LimitRule, subject: string): Promise<LimitState> {
  const redis = getRedisClient();
  if (!redis || !isRedisConnected()) return { count: 0, limited: false, retryAfterSeconds: 0 };
  try {
    const key = limitKey(rule, subject);
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, rule.windowSeconds);
    const ttl = await redis.ttl(key);
    return { count, limited: count > rule.max, retryAfterSeconds: ttl > 0 ? ttl : rule.windowSeconds };
  } catch (error) {
    console.error('rate-limit hit failed:', error);
    return { count: 0, limited: false, retryAfterSeconds: 0 };
  }
}

export async function clearLimit(rule: LimitRule, subject: string): Promise<void> {
  const redis = getRedisClient();
  if (!redis || !isRedisConnected()) return;
  try {
    await redis.del(limitKey(rule, subject));
  } catch (error) {
    console.error('rate-limit clear failed:', error);
  }
}

export function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function retryMinutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}

export function sendTooMany(res: Response, retryAfterSeconds: number, message?: string) {
  res.setHeader('Retry-After', String(retryAfterSeconds));
  return res.status(429).json({
    success: false,
    code: 'RATE_LIMITED',
    message: message ?? `Bạn thao tác quá nhiều lần. Thử lại sau ${retryMinutes(retryAfterSeconds)} phút.`,
    retryAfterSeconds,
  });
}

/**
 * Middleware đếm mọi yêu cầu theo IP và (tùy chọn) theo một trường trong body (vd. email).
 * Dùng cho gửi OTP, đăng ký, quên mật khẩu.
 */
export function rateLimit(rule: LimitRule, options: { bodyField?: string; perIp?: LimitRule } = {}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const ipRule = options.perIp;
    if (ipRule) {
      const ipState = await hitLimit(ipRule, clientIp(req));
      if (ipState.limited) return sendTooMany(res, ipState.retryAfterSeconds);
    }
    const value = options.bodyField ? req.body?.[options.bodyField] : clientIp(req);
    if (typeof value === 'string' && value.trim()) {
      const state = await hitLimit(rule, value);
      if (state.limited) return sendTooMany(res, state.retryAfterSeconds);
    }
    return next();
  };
}

// ---------- Quy tắc dùng chung ----------

const minutes = (n: number) => n * 60;

export const LIMITS = {
  /** Đăng nhập sai theo tài khoản (đúng thì xóa bộ đếm). */
  loginFailuresPerIdentifier: { name: 'login-fail-id', max: Number(process.env.LOGIN_MAX_FAILURES ?? 5), windowSeconds: minutes(15) },
  /** Đăng nhập sai theo IP (chặn dò nhiều tài khoản). */
  loginFailuresPerIp: { name: 'login-fail-ip', max: Number(process.env.LOGIN_MAX_FAILURES_PER_IP ?? 20), windowSeconds: minutes(15) },
  /** Gửi OTP / đăng ký / quên mật khẩu theo email. */
  otpSendPerTarget: { name: 'otp-send', max: 3, windowSeconds: minutes(60) },
  otpSendPerIp: { name: 'otp-send-ip', max: 10, windowSeconds: minutes(60) },
  /** Nhập OTP theo email. */
  otpVerifyPerTarget: { name: 'otp-verify', max: 10, windowSeconds: minutes(60) },
} satisfies Record<string, LimitRule>;
