import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { jwtSecrets } from '../config/auth-secrets';
import { isAccessPayload } from '../modules/auth/session-tokens';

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
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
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

    const user = await prisma.users.findUnique({
      where: { id: decoded.id },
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
      }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.'
      });
    }

    // Kiểm tra tài khoản có bị khóa không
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

    req.user = user;
    next();
  } catch (error) {
    return res.status(403).json({
      success: false,
      message: 'Token không hợp lệ hoặc đã hết hạn.'
    });
  }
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
