import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';

dotenv.config();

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
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export const JWT_SECRET = process.env.JWT_SECRET as string;

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set — copy .env.example to .env and fill it in.');
}

export const verifyJwtToken = (token: string): { id: string; email?: string; role?: Role } | null => {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string; email?: string; role?: Role; purpose?: string };
    // tempToken thiết lập lần đầu (có `purpose`) không được dùng như phiên đăng nhập (REST lẫn Socket.IO).
    return decoded.purpose === undefined ? decoded : null;
  } catch {
    return null;
  }
};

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
    const decoded = verifyJwtToken(token);
    if (!decoded) {
      return res.status(403).json({
        success: false,
        message: 'Token không hợp lệ hoặc đã hết hạn.'
      });
    }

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
      }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.'
      });
    }

    if (user.is_locked) {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản của bạn đã bị khóa bởi Quản trị viên hệ thống.',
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
