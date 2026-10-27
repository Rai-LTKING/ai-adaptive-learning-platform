// Bản sao của services/lms-api/src/middlewares/security.ts — giữ đồng bộ khi sửa.
import type { RequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';

/** localhost và dải IP mạng nội bộ (máy dev, điện thoại cùng Wi-Fi). */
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
 * Request không có Origin (app mobile native, curl, gọi giữa các service) luôn được nhận; origin trình duyệt phải
 * nằm trong danh sách, hoặc — khi chưa cấu hình danh sách — là localhost / IP nội bộ.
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

/** Header bảo mật (helmet) + CORS theo danh sách cho phép. Dùng chung cấu hình cho mọi service Node. */
export function securityMiddleware(env: NodeJS.ProcessEnv = process.env): RequestHandler[] {
  const allowList = parseOrigins(env.CORS_ORIGINS);
  return [
    // API trả JSON/tệp cho web khác origin: cho phép nhúng tài nguyên chéo origin, giữ các header còn lại của helmet.
    helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }),
    cors({ origin: (origin, callback) => callback(null, isAllowedOrigin(origin, allowList)), credentials: true }),
  ];
}
