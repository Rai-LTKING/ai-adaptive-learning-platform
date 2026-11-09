import type { Request, RequestHandler, Response, NextFunction } from 'express';
import crypto from 'crypto';
import cors from 'cors';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';

/** localhost và dải IP mạng nội bộ (máy dev, điện thoại cùng Wi-Fi, máy ảo Android 10.0.2.2). */
const PRIVATE_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

/** `CORS_ORIGINS` dạng "https://a.vn,https://b.vn" (hoặc "*"); bỏ trống = chỉ nhận origin localhost / mạng nội bộ. */
export function parseOrigins(value: string | undefined): string[] | null {
  const list = (value ?? '')
    .split(',')
    .map((item) => item.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return list.length ? list : null;
}

/**
 * Request không có Origin (app mobile React Native, curl, gọi giữa các service) luôn được nhận;
 * origin trình duyệt phải nằm trong danh sách hoặc là localhost / IP nội bộ khi chưa cấu hình.
 */
export function isAllowedOrigin(origin: string | undefined, allowList: string[] | null): boolean {
  if (!origin) return true;
  if (allowList) return allowList.includes('*') || allowList.includes(origin.replace(/\/$/, ''));
  try {
    return PRIVATE_HOST.test(new URL(origin).hostname);
  } catch {
    return false;
  }
}

/** Header bảo mật (helmet) + CORS tập trung tại API Gateway. */
export function securityMiddleware(env: NodeJS.ProcessEnv = process.env): RequestHandler[] {
  const allowList = parseOrigins(env.CORS_ORIGINS);
  return [
    helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }),
    cors({ origin: (origin, callback) => callback(null, isAllowedOrigin(origin, allowList)), credentials: true }),
  ];
}

export interface GatewayIdentity {
  userId: string;
  role?: string;
  email?: string;
}

/**
 * Giải mã JWT tại tầng Gateway để lấy danh tính người gọi (phục vụ Rate Limit theo user và gắn header
 * `X-User-Id` / `X-User-Role` xuống các microservice). Nếu token hết hạn hoặc không hợp lệ, vẫn chuyển
 * tiếp nguyên vẹn header `Authorization` để microservice trả đúng mã lỗi xác thực chuẩn (`401`/`403`).
 */
export function extractIdentity(authHeader: string | undefined, jwtSecret: string): GatewayIdentity | null {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !jwtSecret) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, jwtSecret) as { id?: string; userId?: string; sub?: string; role?: string; email?: string };
    const userId = decoded.id || decoded.userId || decoded.sub;
    if (!userId) return null;
    return { userId: String(userId), role: decoded.role, email: decoded.email };
  } catch {
    return null;
  }
}

export interface GatewayRequest extends Request {
  requestId?: string;
  gatewayIdentity?: GatewayIdentity | null;
}

/** Middleware gắn Request-ID và giải mã thông tin JWT vào request. */
export function gatewayContextMiddleware(jwtSecret: string): RequestHandler {
  return (req: GatewayRequest, res: Response, next: NextFunction) => {
    const incomingId = req.headers['x-request-id'];
    const requestId = typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    req.gatewayIdentity = extractIdentity(req.headers.authorization, jwtSecret);
    next();
  };
}

