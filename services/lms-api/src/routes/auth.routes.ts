import { Router, Response } from 'express';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'khoaluanlms_jwt_secret_key_2026_tuantiep';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'khoaluanlms_jwt_refresh_secret_key_2026_tuantiep';

// Validation schemas
const registerSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z.string().min(6, 'Mật khẩu phải từ 6 ký tự'),
  full_name: z.string().min(2, 'Họ tên phải từ 2 ký tự'),
  role: z.enum(['ADMIN', 'INSTRUCTOR', 'STUDENT']).optional().default('STUDENT'),
  avatar_url: z.string().url().optional()
});

const loginSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu')
});

// Helper generating tokens
const generateTokens = (user: { id: string; email: string; role: Role }) => {
  const accessToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '1d' }
  );

  const refreshToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );

  return { accessToken, refreshToken };
};

// 1. Register
router.post('/register', async (req, res) => {
  try {
    const validatedData = registerSchema.parse(req.body);

    const existingUser = await prisma.users.findUnique({
      where: { email: validatedData.email }
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã được đăng ký trong hệ thống.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(validatedData.password, salt);

    const user = await prisma.users.create({
      data: {
        email: validatedData.email,
        password_hash,
        full_name: validatedData.full_name,
        role: validatedData.role as Role,
        avatar_url: validatedData.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(validatedData.full_name)}&background=random`
      },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        avatar_url: true,
        created_at: true
      }
    });

    const { accessToken, refreshToken } = generateTokens(user);

    return res.status(201).json({
      success: true,
      message: 'Đăng ký tài khoản thành công!',
      data: {
        user,
        accessToken,
        refreshToken
      }
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: 'Lỗi server khi đăng ký.', error: error.message });
  }
});

// 2. Login
router.post('/login', async (req, res) => {
  try {
    const validatedData = loginSchema.parse(req.body);

    const user = await prisma.users.findUnique({
      where: { email: validatedData.email }
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Email hoặc mật khẩu không chính xác.'
      });
    }

    const isMatch = await bcrypt.compare(validatedData.password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Email hoặc mật khẩu không chính xác.'
      });
    }

    const { accessToken, refreshToken } = generateTokens(user);

    const safeUser = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      avatar_url: user.avatar_url
    };

    return res.json({
      success: true,
      message: 'Đăng nhập thành công!',
      data: {
        user: safeUser,
        accessToken,
        refreshToken
      }
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: 'Lỗi server khi đăng nhập.', error: error.message });
  }
});

// 3. Get Current User Profile
router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    data: {
      user: req.user
    }
  });
});

// 4. Refresh Token
router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(400).json({ success: false, message: 'Thiếu refreshToken.' });
  }

  try {
    const decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET) as { id: string; email: string; role: Role };

    const user = await prisma.users.findUnique({
      where: { id: decoded.id },
      select: { id: true, email: true, role: true }
    });

    if (!user) {
      return res.status(401).json({ success: false, message: 'Tài khoản không hợp lệ.' });
    }

    const accessToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );

    return res.json({
      success: true,
      data: { accessToken }
    });
  } catch (error) {
    return res.status(403).json({ success: false, message: 'Refresh token không hợp lệ hoặc đã hết hạn.' });
  }
});

// 5. Admin: Get all users
router.get('/users', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const users = await prisma.users.findMany({
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        avatar_url: true,
        created_at: true,
        _count: {
          select: {
            instructed_courses: true,
            enrollments: true
          }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    return res.json({ success: true, data: { users } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
