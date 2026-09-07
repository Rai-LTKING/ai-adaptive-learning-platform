import { Router, Response } from 'express';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { sendOtpEmail } from '../services/mail.service';
import { createAndStoreOtp, verifyOtpCode } from '../services/otp.service';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'khoaluanlms_jwt_secret_key_2026_tuantiep';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'khoaluanlms_jwt_refresh_secret_key_2026_tuantiep';
const ADMIN_SECRET_KEY = process.env.ADMIN_SECRET_KEY || 'LMS_ADMIN_SECURITY_2026';

// Strong password regex: at least 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special char
const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,}$/;

// Validation schemas
const registerSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z
    .string()
    .min(8, 'Mật khẩu phải chứa ít nhất 8 ký tự')
    .regex(
      strongPasswordRegex,
      'Mật khẩu phải bao gồm cả chữ hoa, chữ thường, chữ số và ít nhất một ký tự đặc biệt (!@#$%...)'
    ),
  full_name: z.string().min(2, 'Họ tên phải từ 2 ký tự'),
  role: z.enum(['INSTRUCTOR', 'STUDENT']).default('STUDENT'),
  avatar_url: z.string().url().optional(),
});

const loginSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
  expectedRole: z.enum(['ADMIN', 'INSTRUCTOR', 'STUDENT']).optional(),
});

const verifyOtpSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  otp: z.string().length(6, 'Mã OTP phải đúng 6 chữ số'),
  purpose: z.enum(['REGISTRATION', 'LOGIN']),
  tempToken: z.string().optional(),
});

const resendOtpSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  purpose: z.enum(['REGISTRATION', 'LOGIN']),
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

// -------------------------------------------------------------
// 1. REGISTER (Khởi tạo yêu cầu đăng ký & gửi OTP qua Email)
// -------------------------------------------------------------
router.post('/register', async (req, res) => {
  try {
    // Chặn đăng ký công khai vai trò ADMIN
    if ((req.body.role as any) === 'ADMIN') {
      return res.status(403).json({
        success: false,
        message:
          'Tài khoản Quản trị viên (Admin) không thể tự đăng ký công khai. Chỉ Ban Quản trị mới có thể tạo và phân quyền tài khoản Admin trong hệ thống.',
      });
    }

    const validatedData = registerSchema.parse(req.body);
    const normalizedEmail = validatedData.email.trim().toLowerCase();

    // Kiểm tra trùng email
    const existingUser = await prisma.users.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã tồn tại trong hệ thống. Vui lòng đăng nhập hoặc sử dụng email khác.',
      });
    }

    // Băm mật khẩu trước
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(validatedData.password, salt);

    // Lưu dữ liệu đăng ký tạm thời vào Otp_Codes
    const registrationMetadata = {
      email: normalizedEmail,
      password_hash,
      full_name: validatedData.full_name,
      role: validatedData.role,
      avatar_url:
        validatedData.avatar_url ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(validatedData.full_name)}&background=random`,
    };

    const { otp, cooldownRemaining } = await createAndStoreOtp({
      email: normalizedEmail,
      purpose: 'REGISTRATION',
      metadata: registrationMetadata,
    });

    if (cooldownRemaining > 0) {
      return res.status(429).json({
        success: false,
        message: `Vui lòng đợi ${cooldownRemaining} giây trước khi yêu cầu mã OTP mới.`,
        cooldownRemaining,
      });
    }

    // Gửi email OTP qua Gmail SMTP
    await sendOtpEmail({
      to: normalizedEmail,
      otp,
      purpose: 'REGISTRATION',
      fullName: validatedData.full_name,
      role: validatedData.role,
    });

    return res.status(200).json({
      success: true,
      requireOtp: true,
      email: normalizedEmail,
      role: validatedData.role,
      message: `Mã xác thực OTP đã được gửi đến email ${normalizedEmail}. Vui lòng kiểm tra hộp thư (cả mục Spam) để hoàn tất đăng ký.`,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    console.error('Lỗi khi đăng ký:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi đăng ký: ' + (error.message || 'Không thể gửi email OTP'),
    });
  }
});

// -------------------------------------------------------------
// 2. LOGIN (Xác thực mật khẩu, kiểm tra vai trò & gửi OTP 2FA)
// -------------------------------------------------------------
router.post('/login', async (req, res) => {
  try {
    const validatedData = loginSchema.parse(req.body);
    const normalizedEmail = validatedData.email.trim().toLowerCase();

    const user = await prisma.users.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Email hoặc mật khẩu không chính xác.',
      });
    }

    const isMatch = await bcrypt.compare(validatedData.password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Email hoặc mật khẩu không chính xác.',
      });
    }

    // Kiểm tra tài khoản có bị khóa không
    if (user.is_locked) {
      return res.status(403).json({
        success: false,
        message: user.lock_reason
          ? `Tài khoản của bạn đã bị khóa bởi Quản trị viên. Lý do: ${user.lock_reason}`
          : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên hệ thống. Vui lòng liên hệ hỗ trợ.',
      });
    }

    // Kiểm tra vai trò mong muốn (Role validation)
    if (validatedData.expectedRole && user.role !== validatedData.expectedRole) {
      const roleName =
        user.role === 'ADMIN'
          ? 'Quản trị viên (Admin)'
          : user.role === 'INSTRUCTOR'
          ? 'Giảng viên'
          : 'Sinh viên';
      return res.status(403).json({
        success: false,
        message: `Tài khoản này thuộc vai trò "${roleName}". Vui lòng chọn đúng vai trò tương ứng để đăng nhập.`,
      });
    }

    // Tài khoản Quản trị viên (ADMIN) không yêu cầu mã OTP khi đăng nhập
    if (user.role === 'ADMIN') {
      const { accessToken, refreshToken } = generateTokens(user);

      return res.json({
        success: true,
        requireOtp: false,
        message: 'Đăng nhập Quản trị viên thành công!',
        data: {
          user: {
            id: user.id,
            email: user.email,
            full_name: user.full_name,
            role: user.role,
            avatar_url: user.avatar_url,
            is_verified: user.is_verified,
            instructor_status: user.instructor_status,
          },
          tokens: {
            accessToken,
            refreshToken,
          },
          accessToken,
          refreshToken,
        },
      });
    }

    // Tạo mã OTP đăng nhập 2FA cho Giảng viên & Sinh viên
    const { otp, cooldownRemaining } = await createAndStoreOtp({
      email: user.email,
      purpose: 'LOGIN',
      metadata: {
        userId: user.id,
        role: user.role,
      },
    });

    if (cooldownRemaining > 0) {
      return res.status(429).json({
        success: false,
        message: `Vui lòng đợi ${cooldownRemaining} giây trước khi yêu cầu mã OTP mới.`,
        cooldownRemaining,
      });
    }

    // Ký token tạm thời ngắn hạn (10 phút) cho bước xác thực OTP
    const tempToken = jwt.sign(
      { id: user.id, email: user.email, purpose: 'LOGIN_OTP' },
      JWT_SECRET,
      { expiresIn: '10m' }
    );

    // Gửi email OTP đăng nhập bảo mật
    await sendOtpEmail({
      to: user.email,
      otp,
      purpose: 'LOGIN',
      fullName: user.full_name,
      role: user.role,
    });

    return res.json({
      success: true,
      requireOtp: true,
      email: user.email,
      role: user.role,
      tempToken,
      message: `Mã OTP xác thực 2 bước đã được gửi tới ${user.email}. Vui lòng nhập mã để hoàn tất đăng nhập.`,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    console.error('Lỗi khi đăng nhập:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi đăng nhập: ' + (error.message || 'Không thể gửi email OTP'),
    });
  }
});

// -------------------------------------------------------------
// 3. VERIFY OTP (Hoàn tất Đăng ký hoặc Đăng nhập)
// -------------------------------------------------------------
router.post('/verify-otp', async (req, res) => {
  try {
    const validatedData = verifyOtpSchema.parse(req.body);
    const normalizedEmail = validatedData.email.trim().toLowerCase();

    // Xác thực OTP
    const verification = await verifyOtpCode(
      normalizedEmail,
      validatedData.purpose,
      validatedData.otp
    );

    if (!verification.valid) {
      return res.status(400).json({
        success: false,
        message: verification.message || 'Mã OTP không hợp lệ.',
      });
    }

    // Trường hợp A: Đăng ký tài khoản
    if (validatedData.purpose === 'REGISTRATION') {
      const meta = verification.metadata;
      if (!meta || !meta.password_hash || !meta.full_name) {
        return res.status(400).json({
          success: false,
          message: 'Dữ liệu đăng ký không còn hợp lệ. Vui lòng thực hiện lại từ đầu.',
        });
      }

      // Tạo tài khoản chính thức trong Database
      const isInstructor = meta.role === 'INSTRUCTOR';
      const instructorStatus = isInstructor ? 'PENDING' : 'APPROVED';

      const newUser = await prisma.users.create({
        data: {
          email: normalizedEmail,
          password_hash: meta.password_hash,
          full_name: meta.full_name,
          role: (meta.role as Role) || Role.STUDENT,
          avatar_url: meta.avatar_url,
          is_verified: true,
          instructor_status: instructorStatus,
        },
        select: {
          id: true,
          email: true,
          full_name: true,
          role: true,
          avatar_url: true,
          instructor_status: true,
          created_at: true,
        },
      });

      // Nếu là Giảng viên: Gửi thông báo đến toàn bộ Quản Trị Viên (Admin)
      if (isInstructor) {
        try {
          const adminUsers = await prisma.users.findMany({
            where: { role: Role.ADMIN },
            select: { id: true },
          });

          for (const admin of adminUsers) {
            await prisma.notifications.create({
              data: {
                user_id: admin.id,
                title: 'Yêu cầu phê duyệt Giảng viên mới',
                message: `Giảng viên ${newUser.full_name} (${newUser.email}) vừa hoàn tất xác thực email và đang chờ bạn phê duyệt quyền giảng dạy trong Bảng Quản Trị.`,
                type: 'SYSTEM',
              },
            });
          }
        } catch (notifError) {
          console.error('Lỗi khi gửi thông báo tới Admin:', notifError);
        }
      }

      const { accessToken, refreshToken } = generateTokens(newUser);

      return res.status(201).json({
        success: true,
        message: isInstructor
          ? 'Xác thực email thành công! Hồ sơ Giảng viên của bạn đã được gửi tới Ban Quản Trị để phê duyệt quyền giảng dạy.'
          : 'Xác thực OTP thành công! Tài khoản của bạn đã được kích hoạt.',
        data: {
          user: newUser,
          accessToken,
          refreshToken,
        },
      });
    }

    // Trường hợp B: Đăng nhập 2FA
    if (validatedData.purpose === 'LOGIN') {
      const user = await prisma.users.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          full_name: true,
          role: true,
          avatar_url: true,
          instructor_status: true,
          created_at: true,
        },
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy tài khoản người dùng tương ứng.',
        });
      }

      const { accessToken, refreshToken } = generateTokens(user);

      return res.json({
        success: true,
        message: 'Xác thực 2 bước thành công! Chào mừng bạn quay trở lại.',
        data: {
          user,
          accessToken,
          refreshToken,
        },
      });
    }

    return res.status(400).json({ success: false, message: 'Yêu cầu không hợp lệ.' });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    console.error('Lỗi khi xác thực OTP:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 4. RESEND OTP (Gửi lại mã OTP qua email)
// -------------------------------------------------------------
router.post('/resend-otp', async (req, res) => {
  try {
    const validatedData = resendOtpSchema.parse(req.body);
    const normalizedEmail = validatedData.email.trim().toLowerCase();

    // Lấy metadata gần nhất nếu là đăng ký
    const lastOtp = await prisma.otp_Codes.findFirst({
      where: {
        email: normalizedEmail,
        purpose: validatedData.purpose,
      },
      orderBy: { created_at: 'desc' },
    });

    let metadata = lastOtp?.metadata || {};
    let fullName: string | undefined = undefined;
    let role: string | undefined = undefined;

    if (validatedData.purpose === 'REGISTRATION') {
      fullName = (metadata as any)?.full_name;
      role = (metadata as any)?.role;
    } else {
      const user = await prisma.users.findUnique({ where: { email: normalizedEmail } });
      if (user) {
        fullName = user.full_name;
        role = user.role;
        metadata = { userId: user.id, role: user.role };
      }
    }

    const { otp, cooldownRemaining } = await createAndStoreOtp({
      email: normalizedEmail,
      purpose: validatedData.purpose,
      metadata,
    });

    if (cooldownRemaining > 0) {
      return res.status(429).json({
        success: false,
        message: `Vui lòng đợi ${cooldownRemaining} giây trước khi gửi lại mã mới.`,
        cooldownRemaining,
      });
    }

    // Gửi mail OTP mới
    await sendOtpEmail({
      to: normalizedEmail,
      otp,
      purpose: validatedData.purpose,
      fullName,
      role,
    });

    return res.json({
      success: true,
      message: `Mã OTP mới đã được gửi tới ${normalizedEmail}. Vui lòng kiểm tra email.`,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    console.error('Lỗi khi gửi lại OTP:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 5. QUICK LOGIN (Dành riêng cho Demo / Đánh giá đồ án)
// -------------------------------------------------------------
router.post('/quick-login', async (req, res) => {
  try {
    const { role } = req.body;
    let email = 'admin@lms.edu.vn'; // Mặc định tài khoản Admin duy nhất

    const user = await prisma.users.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        avatar_url: true,
        instructor_status: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Chưa có tài khoản Admin mẫu trong hệ thống. Vui lòng chạy npm run db:seed.',
      });
    }

    const { accessToken, refreshToken } = generateTokens(user);

    return res.json({
      success: true,
      message: 'Đăng nhập thử nghiệm thành công với tài khoản Admin mặc định!',
      data: {
        user,
        accessToken,
        refreshToken,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 6. GET CURRENT PROFILE
// -------------------------------------------------------------
router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    data: {
      user: req.user,
    },
  });
});

// -------------------------------------------------------------
// 7. REFRESH TOKEN
// -------------------------------------------------------------
router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(400).json({ success: false, message: 'Thiếu refreshToken.' });
  }

  try {
    const decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET) as { id: string; email: string; role: Role };

    const user = await prisma.users.findUnique({
      where: { id: decoded.id },
      select: { id: true, email: true, role: true },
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
      data: { accessToken },
    });
  } catch (error) {
    return res.status(403).json({ success: false, message: 'Refresh token không hợp lệ hoặc đã hết hạn.' });
  }
});

// -------------------------------------------------------------
// 8. ADMIN: GET ALL USERS (Quản trị viên xem danh sách người dùng)
// -------------------------------------------------------------
router.get('/users', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const users = await prisma.users.findMany({
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        avatar_url: true,
        is_verified: true,
        is_locked: true,
        lock_reason: true,
        instructor_status: true,
        created_at: true,
        _count: {
          select: {
            instructed_courses: true,
            enrollments: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    return res.json({ success: true, data: { users } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 9. ADMIN: PHÊ DUYỆT QUYỀN GIẢNG VIÊN (Approve Instructor)
// -------------------------------------------------------------
router.put('/instructors/:id/approve', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { id } = req.params;
    const instructor = await prisma.users.findUnique({ where: { id } });

    if (!instructor) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    const updated = await prisma.users.update({
      where: { id },
      data: {
        role: Role.INSTRUCTOR,
        instructor_status: 'APPROVED',
      },
      select: { id: true, email: true, full_name: true, role: true, instructor_status: true },
    });

    // Tạo thông báo cho Giảng viên
    await prisma.notifications.create({
      data: {
        user_id: id,
        title: 'Hồ sơ Giảng viên đã được phê duyệt! 🎉',
        message: 'Chúc mừng bạn! Quản trị viên đã chính thức phê duyệt quyền Giảng viên của bạn. Bạn hiện đã có toàn quyền tạo khóa học, bài giảng và ngân hàng câu hỏi.',
        type: 'SYSTEM',
      },
    });

    return res.json({
      success: true,
      message: `Đã phê duyệt quyền Giảng viên thành công cho ${updated.full_name}!`,
      data: { user: updated },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 10. ADMIN: TỪ CHỐI QUYỀN GIẢNG VIÊN (Reject Instructor)
// -------------------------------------------------------------
router.put('/instructors/:id/reject', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { id } = req.params;
    const instructor = await prisma.users.findUnique({ where: { id } });

    if (!instructor) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    const updated = await prisma.users.update({
      where: { id },
      data: {
        instructor_status: 'REJECTED',
      },
      select: { id: true, email: true, full_name: true, role: true, instructor_status: true },
    });

    await prisma.notifications.create({
      data: {
        user_id: id,
        title: 'Yêu cầu cấp quyền Giảng viên bị từ chối',
        message: 'Rất tiếc, yêu cầu quyền Giảng viên của bạn chưa được Quản trị viên chấp thuận vào lúc này. Vui lòng liên hệ bộ phận hỗ trợ.',
        type: 'SYSTEM',
      },
    });

    return res.json({
      success: true,
      message: `Đã từ chối cấp quyền Giảng viên cho ${updated.full_name}.`,
      data: { user: updated },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 11. ADMIN: TẠO TÀI KHOẢN MỚI (Admin tạo Admin, Giảng viên hoặc Sinh viên)
// -------------------------------------------------------------
const adminCreateUserSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z
    .string()
    .min(8, 'Mật khẩu phải chứa ít nhất 8 ký tự')
    .regex(
      strongPasswordRegex,
      'Mật khẩu phải bao gồm chữ hoa, chữ thường, số và ký tự đặc biệt (!@#$%...)'
    ),
  full_name: z.string().min(2, 'Họ tên phải từ 2 ký tự'),
  role: z.enum(['ADMIN', 'INSTRUCTOR', 'STUDENT']),
});

router.post('/admin/create-user', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const validatedData = adminCreateUserSchema.parse(req.body);
    const normalizedEmail = validatedData.email.trim().toLowerCase();

    const existingUser = await prisma.users.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã tồn tại trong hệ thống.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(validatedData.password, salt);

    const newUser = await prisma.users.create({
      data: {
        email: normalizedEmail,
        password_hash,
        full_name: validatedData.full_name,
        role: validatedData.role,
        is_verified: true,
        instructor_status: validatedData.role === 'INSTRUCTOR' ? 'APPROVED' : 'APPROVED',
        avatar_url: `https://ui-avatars.com/api/?name=${encodeURIComponent(
          validatedData.full_name
        )}&background=random`,
      },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        avatar_url: true,
        is_verified: true,
        instructor_status: true,
        created_at: true,
      },
    });

    return res.status(201).json({
      success: true,
      message: `Quản trị viên đã tạo thành công tài khoản ${validatedData.role}: ${newUser.full_name}!`,
      data: { user: newUser },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 12. ADMIN: LẤY DANH SÁCH THÔNG BÁO HỆ THỐNG
// -------------------------------------------------------------
router.get('/admin/notifications', authenticateToken, requireRole([Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const notifications = await prisma.notifications.findMany({
      where: { user_id: req.user!.id },
      orderBy: { created_at: 'desc' },
      take: 20,
    });

    return res.json({ success: true, data: { notifications } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 13. ADMIN: KHÓA TÀI KHOẢN NGƯỜI DÙNG (Lock Account)
// -------------------------------------------------------------
router.put('/users/:id/lock', authenticateToken, requireRole([Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (id === req.user!.id) {
      return res.status(400).json({
        success: false,
        message: 'Bạn không thể tự khóa tài khoản Quản trị viên của chính mình.',
      });
    }

    const targetUser = await prisma.users.findUnique({ where: { id } });
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    const updated = await prisma.users.update({
      where: { id },
      data: {
        is_locked: true,
        lock_reason: reason || 'Tài khoản bị tạm khóa bởi Quản trị viên hệ thống.',
      },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        is_locked: true,
        lock_reason: true,
      },
    });

    await prisma.notifications.create({
      data: {
        user_id: id,
        title: 'Tài khoản của bạn đã bị khóa',
        message: updated.lock_reason || 'Tài khoản của bạn đã bị khóa bởi Quản trị viên.',
        type: 'SYSTEM',
      },
    });

    return res.json({
      success: true,
      message: `Đã khóa tài khoản "${updated.full_name}" thành công!`,
      data: { user: updated },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 14. ADMIN: GỠ KHÓA TÀI KHOẢN NGƯỜI DÙNG (Unlock Account)
// -------------------------------------------------------------
router.put('/users/:id/unlock', authenticateToken, requireRole([Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const targetUser = await prisma.users.findUnique({ where: { id } });
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    const updated = await prisma.users.update({
      where: { id },
      data: {
        is_locked: false,
        lock_reason: null,
      },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        is_locked: true,
        lock_reason: true,
      },
    });

    await prisma.notifications.create({
      data: {
        user_id: id,
        title: 'Tài khoản của bạn đã được mở khóa! 🎉',
        message: 'Quản trị viên đã mở khóa tài khoản của bạn. Bạn hiện có thể đăng nhập bình thường vào hệ thống.',
        type: 'SYSTEM',
      },
    });

    return res.json({
      success: true,
      message: `Đã mở khóa tài khoản cho "${updated.full_name}" thành công!`,
      data: { user: updated },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// -------------------------------------------------------------
// 15. ADMIN: XÓA VĨNH VIỄN TÀI KHOẢN NGƯỜI DÙNG (Delete User)
// -------------------------------------------------------------
router.delete('/users/:id', authenticateToken, requireRole([Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    if (id === req.user!.id) {
      return res.status(400).json({
        success: false,
        message: 'Bạn không thể tự xóa tài khoản Quản trị viên của chính mình.',
      });
    }

    const targetUser = await prisma.users.findUnique({ where: { id } });
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    // Xóa mã OTP liên quan đến email của người dùng
    await prisma.otp_Codes.deleteMany({
      where: { email: targetUser.email },
    });

    // Xóa user khỏi cơ sở dữ liệu
    await prisma.users.delete({
      where: { id },
    });

    return res.json({
      success: true,
      message: `Đã xóa vĩnh viễn tài khoản "${targetUser.full_name}" (${targetUser.email}) khỏi hệ thống!`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
