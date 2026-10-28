import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { jwtSecrets } from '../config/auth-secrets';
import { isAccessPayload, tokenVersionOf } from '../modules/auth/session-tokens';
import { delCache, getCache, setCache } from '../services/redis.service';

/** Người dùng đã xác thực được giữ 30 giây trong Redis; mọi thay đổi tài khoản phải gọi invalidateAuthUser. */
export const AUTH_USER_TTL_SECONDS = 30;
const authUserKey = (id: string) => `auth:user:${id}`;

export async function invalidateAuthUser(id: string | null | undefined): Promise<void> {
  if (id) await delCache(authUserKey(id));
}

export interface AuthUser {
  id: string;
  email?: string | null;
  student_code?: string | null;
  instructor_code?: string | null;
  role: Role;
  full_name: string;
  avatar_url?: string | null;
  instructor_status?: string | null;
  is_locked?: boolean;
  lock_reason?: string | null;
  must_change_password?: boolean;
  first_login_completed?: boolean;
  token_version?: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

/** Người dùng của phiên (đọc cache 30s trước, rồi DB). */
async function loadAuthUser(id: string): Promise<AuthUser | null> {
  const hit = await getCache<AuthUser>(authUserKey(id));
  if (hit) return hit;
  const user = await prisma.users.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      student_code: true,
      instructor_code: true,
      role: true,
      full_name: true,
      avatar_url: true,
      instructor_status: true,
      is_locked: true,
      lock_reason: true,
      must_change_password: true,
      first_login_completed: true,
      token_version: true,
      deleted_at: true,
    },
  });
  // Tài khoản đã xóa (xóa mềm) coi như không tồn tại.
  if (user?.deleted_at) return null;
  if (user) await setCache(authUserKey(id), user, AUTH_USER_TTL_SECONDS);
  return user;
}

export const authenticateToken = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Không có token xác thực. Vui lòng đăng nhập.'
    });
  }

  try {
    const decoded = jwt.verify(token, jwtSecrets.access) as { id: string; email?: string; role: Role };
    // tempToken thiết lập lần đầu (có `purpose`) ký cùng secret nhưng không phải phiên đăng nhập.
    if (!isAccessPayload(decoded)) throw new Error('Token is not an access token');

    const user = await loadAuthUser(decoded.id);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.'
      });
    }
    // Khóa kiểm tra trước thu hồi phiên: khóa tài khoản cũng thu hồi phiên, nhưng người dùng cần thấy lý do khóa
    // (403 ACCOUNT_LOCKED, cùng thứ tự với analytics-service và collab-service) thay vì "phiên hết hiệu lực".
    if (user.is_locked) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        message: user.lock_reason
          ? `Tài khoản của bạn đã bị khóa bởi Quản trị viên. Lý do: ${user.lock_reason}`
          : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên hệ thống.',
        lock_reason: user.lock_reason || 'Tài khoản bị tạm khóa bởi Quản trị viên hệ thống.',
      });
    }

    // Phiên đã bị thu hồi (đặt lại mật khẩu, khóa, đổi vai trò): token cũ hết hiệu lực ngay.
    if (tokenVersionOf(decoded) !== (user.token_version ?? 0)) {
      return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.' });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(403).json({
      success: false,
      message: 'Token không hợp lệ hoặc đã hết hạn.'
    });
  }
};

/**
 * Xác thực không bắt buộc cho route công khai: có token hợp lệ (và tài khoản không bị khóa) thì gắn req.user,
 * không có / sai token thì đi tiếp như khách — không bao giờ trả lỗi.
 */
export const optionalAuth = async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, jwtSecrets.access);
    if (isAccessPayload(decoded)) {
      const user = await loadAuthUser(decoded.id);
      if (user && !user.is_locked && tokenVersionOf(decoded) === (user.token_version ?? 0)) req.user = user;
    }
  } catch {
    // token sai/hết hạn: coi như khách
  }
  next();
};

export const requireRole = (allowedRoles: Role[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Yêu cầu xác thực tài khoản.'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Bạn không có quyền truy cập chức năng này (Yêu cầu vai trò: ${allowedRoles.join(', ')}).`
      });
    }

    // Nếu là Giảng viên nhưng chưa được Admin duyệt
    if (req.user.role === 'INSTRUCTOR' && req.user.instructor_status === 'PENDING') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản Giảng viên của bạn đang ở trạng thái CHỜ PHÊ DUYỆT từ Ban Quản Trị (Admin).',
        instructorPending: true
      });
    }

    next();
  };
};
