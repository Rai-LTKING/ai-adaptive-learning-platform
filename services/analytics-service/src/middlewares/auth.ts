import { NextFunction, Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';

export interface AnalyticsUser {
  id: string;
  role: Role;
  full_name: string;
}

export interface AuthedRequest extends Request {
  user?: AnalyticsUser;
}

const JWT_SECRET = process.env.JWT_SECRET as string;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set — copy .env.example to .env and fill it in.');
}

/** Cùng token do lms-api cấp; message lỗi giữ nguyên để web xử lý hết phiên đăng nhập như các service khác. */
export async function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ success: false, message: 'Không có token xác thực. Vui lòng đăng nhập.' });

  let decoded: { id?: string; purpose?: string; tv?: unknown } | null = null;
  try {
    decoded = jwt.verify(token, JWT_SECRET) as { id?: string; purpose?: string; tv?: unknown };
  } catch {
    decoded = null;
  }
  // Token có `purpose` (tempToken thiết lập lần đầu) không phải phiên đăng nhập.
  if (!decoded?.id || decoded.purpose !== undefined) return res.status(403).json({ success: false, message: 'Token không hợp lệ hoặc đã hết hạn.' });

  const user = await prisma.users.findUnique({ where: { id: decoded.id }, select: { id: true, role: true, full_name: true, is_locked: true, lock_reason: true, token_version: true } });
  if (!user) return res.status(401).json({ success: false, message: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.' });
  if (user.is_locked) {
    // Cùng định dạng với lms-api để client hiện đúng lý do khóa.
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_LOCKED',
      message: user.lock_reason
        ? `Tài khoản của bạn đã bị khóa bởi Quản trị viên. Lý do: ${user.lock_reason}`
        : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên hệ thống.',
      lock_reason: user.lock_reason || 'Tài khoản bị tạm khóa bởi Quản trị viên hệ thống.',
    });
  }

  // Phiên bị thu hồi ở lms-api (token_version tăng): token cũ hết hiệu lực ở mọi service.
  const tv = typeof decoded.tv === 'number' && Number.isInteger(decoded.tv) && decoded.tv >= 0 ? decoded.tv : 0;
  if (tv !== user.token_version) {
    return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.' });
  }

  req.user = { id: user.id, role: user.role, full_name: user.full_name };
  next();
}

export function requireRole(roles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập chức năng này.' });
    }
    next();
  };
}

/** Giảng viên phụ trách khóa hoặc admin. */
export async function canManageCourse(user: AnalyticsUser, courseId: string): Promise<boolean> {
  if (user.role === Role.ADMIN) return true;
  if (user.role !== Role.INSTRUCTOR) return false;
  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { instructor_id: true } });
  return course?.instructor_id === user.id;
}

/** Bọc handler async để lỗi đi về error middleware thay vì làm treo request. */
export const asyncHandler = <T extends Request>(fn: (req: T, res: Response) => Promise<unknown>) =>
  (req: T, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
