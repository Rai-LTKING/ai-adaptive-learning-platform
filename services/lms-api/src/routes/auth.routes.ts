import { Router, Response } from 'express';
import { claimRefreshToken, issueSession, matchesVersion, revokeSessions } from '../modules/auth/sessions';
import { profileFor } from '../modules/auth/public-profile';
import { teachesStudent } from '../modules/course/course-access';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../prisma';
import { invalidateAuthUser, authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { sendOtpEmail } from '../services/mail.service';
import { createAndStoreOtp, verifyOtpCode } from '../services/otp.service';
import { createNotification } from '../services/notification.service';
import { trackEvent } from '../services/learning-events.service';
import { generateStudentCode } from '../utils/student-code.util';
import { jwtSecrets } from '../config/auth-secrets';
import { buildLoginLookup, loginNotFoundMessage } from '../modules/auth/login-identifier';
import { FIRST_LOGIN_PURPOSE, isFirstLoginPayload, toSafeUser } from '../modules/auth/session-tokens';
import { generateTempPassword } from '../modules/auth/temp-password';
import { clearLimit, clientIp, hitLimit, LIMITS, peekLimit, rateLimit, retryMinutes, sendTooMany } from '../middlewares/rate-limit';

const router = Router();
const JWT_SECRET = jwtSecrets.access;
const JWT_REFRESH_SECRET = jwtSecrets.refresh;

// Băm sẵn để so sánh khi tài khoản không tồn tại: thời gian phản hồi giống khi sai mật khẩu.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('not-a-real-password', 10);

/** Giới hạn gửi mã OTP / đăng ký / quên mật khẩu theo email và theo IP; nhập mã theo email. */
const otpSendLimit = rateLimit(LIMITS.otpSendPerTarget, { bodyField: 'email', perIp: LIMITS.otpSendPerIp });
const otpVerifyLimit = rateLimit(LIMITS.otpVerifyPerTarget, { bodyField: 'email' });

// Strong password regex: at least 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special char
const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,}$/;

// Phiên đăng nhập (access + refresh có phiên bản, refresh dùng một lần): xem modules/auth/sessions.ts.
const generateTokens = issueSession;

// Helper to decode tempToken from header or body
const extractUserFromTempToken = (req: AuthenticatedRequest): { id: string; student_code?: string } | null => {
  const authHeader = req.headers.authorization;
  const tokenFromHeader = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  const token = tokenFromHeader || req.body?.tempToken;

  if (!token) return null;

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    // Chỉ tempToken của luồng thiết lập lần đầu; access token thường không dùng cho luồng này.
    return isFirstLoginPayload(decoded) ? decoded : null;
  } catch (err) {
    return null;
  }
};

// =============================================================
// 1. REGISTER (Đăng ký tài khoản công khai)
// =============================================================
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

router.post('/register', otpSendLimit, async (req, res) => {
  try {
    if ((req.body.role as any) === 'ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản Quản trị viên (Admin) không thể tự đăng ký công khai.',
      });
    }

    const validatedData = registerSchema.parse(req.body);
    const normalizedEmail = validatedData.email.trim().toLowerCase();

    const existingUser = await prisma.users.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã tồn tại trong hệ thống. Vui lòng đăng nhập hoặc sử dụng email khác.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(validatedData.password, salt);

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
      message: `Mã xác thực OTP đã được gửi đến email ${normalizedEmail}. Vui lòng kiểm tra hộp thư để kích hoạt tài khoản.`,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: 'Lỗi server khi đăng ký: ' + error.message });
  }
});

// =============================================================
// 2. VERIFY REGISTRATION OTP
// =============================================================
router.post('/verify-otp', otpVerifyLimit, async (req, res) => {
  try {
    const { email, otp, purpose } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Thiếu email hoặc mã OTP.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const verification = await verifyOtpCode(normalizedEmail, purpose || 'REGISTRATION', String(otp));

    if (!verification.valid) {
      return res.status(400).json({
        success: false,
        message: verification.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.',
      });
    }

    const meta = verification.metadata;
    if (!meta || !meta.password_hash || !meta.full_name) {
      return res.status(400).json({
        success: false,
        message: 'Dữ liệu đăng ký không còn hợp lệ. Vui lòng thử lại.',
      });
    }

    const userRole = (meta.role as Role) || Role.STUDENT;
    const isInstructor = userRole === 'INSTRUCTOR';
    const isStudent = userRole === Role.STUDENT;
    const instructorStatus = isInstructor ? 'PENDING' : 'APPROVED';

    // Tự động cấp mã sinh viên duy nhất 8 chữ số (2 số đầu là năm hiện tại, VD 26xxxxxx)
    let studentCode: string | null = null;
    if (isStudent) {
      studentCode = await generateStudentCode(prisma);
    }

    const newUser = await prisma.users.create({
      data: {
        email: normalizedEmail,
        password_hash: meta.password_hash,
        full_name: meta.full_name,
        role: userRole,
        student_code: studentCode,
        avatar_url: meta.avatar_url,
        is_verified: true,
        instructor_status: instructorStatus,
        must_change_password: false,
        first_login_completed: true,
        ...(isStudent && studentCode
          ? {
              student: {
                create: {
                  student_code: studentCode,
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        email: true,
        student_code: true,
        instructor_code: true,
        full_name: true,
        role: true,
        avatar_url: true,
        instructor_status: true,
        created_at: true,
      },
    });

    const { accessToken, refreshToken } = generateTokens(newUser);

    return res.status(201).json({
      success: true,
      message: isInstructor
        ? 'Xác thực email thành công! Hồ sơ Giảng viên của bạn đã được gửi tới Ban Quản Trị để phê duyệt.'
        : `Xác thực OTP thành công! Tài khoản sinh viên của bạn đã được kích hoạt với Mã số sinh viên: ${studentCode}.`,
      data: {
        user: newUser,
        accessToken,
        refreshToken,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Endpoint lấy trước mã sinh viên tự động
router.get('/generate-student-code', async (req, res) => {
  try {
    const studentCode = await generateStudentCode(prisma);
    return res.json({ success: true, data: { studentCode } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 3. LOGIN (Tự động nhận diện Email hoặc Student ID - KHÔNG CHỌN ROLE)
// =============================================================
const loginSchema = z.object({
  identifier: z.string().min(1, 'Vui lòng nhập Email, Mã sinh viên hoặc Mã giảng viên'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});

router.post('/login', async (req, res) => {
  try {
    // Cho phép client gửi identifier hoặc email hoặc studentCode
    const rawIdentifier = req.body.identifier || req.body.email || req.body.studentCode;
    const rawPassword = req.body.password;

    const validatedData = loginSchema.parse({
      identifier: rawIdentifier,
      password: rawPassword,
    });

    // Email, mã sinh viên hoặc mã giảng viên
    const lookup = buildLoginLookup(validatedData.identifier);
    const ip = clientIp(req);
    const [byIdentifier, byIp] = await Promise.all([
      peekLimit(LIMITS.loginFailuresPerIdentifier, validatedData.identifier),
      peekLimit(LIMITS.loginFailuresPerIp, ip),
    ]);
    const blocked = [byIdentifier, byIp].find((state) => state.limited);
    if (blocked) {
      return sendTooMany(res, blocked.retryAfterSeconds, `Đăng nhập sai quá nhiều lần. Thử lại sau ${retryMinutes(blocked.retryAfterSeconds)} phút.`);
    }
    const user: any = await prisma.users.findFirst({
      where: { AND: [lookup.where, { deleted_at: null }] },
      include: {
        student: true,
        instructor: true,
      },
    });

    // Cùng thông báo và cùng thời gian xử lý cho "không có tài khoản" và "sai mật khẩu" (không dò được tài khoản).
    const isMatch = await bcrypt.compare(validatedData.password, user?.password_hash ?? DUMMY_PASSWORD_HASH);
    if (!user || !isMatch) {
      await Promise.all([hitLimit(LIMITS.loginFailuresPerIdentifier, validatedData.identifier), hitLimit(LIMITS.loginFailuresPerIp, ip)]);
      return res.status(401).json({
        success: false,
        message: loginNotFoundMessage(lookup.kind),
      });
    }
    await clearLimit(LIMITS.loginFailuresPerIdentifier, validatedData.identifier);

    // Kiểm tra tài khoản có bị khóa không
    if (user.is_locked) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_LOCKED',
        message: user.lock_reason
          ? `Tài khoản của bạn đã bị khóa bởi Quản trị viên. Lý do: ${user.lock_reason}`
          : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên hệ thống. Vui lòng liên hệ hỗ trợ.',
        lock_reason: user.lock_reason || 'Tài khoản bị tạm khóa bởi Quản trị viên hệ thống.',
      });
    }

    // KIỂM TRA ĐĂNG NHẬP LẦN ĐẦU CỦA SINH VIÊN (FIRST LOGIN SETUP)
    // Nếu là Student và (phải đổi mật khẩu HOẶC chưa hoàn tất first login)
    if (user.role === Role.STUDENT && (user.must_change_password || !user.first_login_completed)) {
      const tempToken = jwt.sign(
        { id: user.id, student_code: user.student_code, purpose: FIRST_LOGIN_PURPOSE },
        JWT_SECRET,
        { expiresIn: '30m' }
      );

      return res.json({
        success: true,
        requireFirstLoginSetup: true,
        tempToken,
        message: 'Tài khoản sinh viên cần hoàn tất thiết lập lần đầu (Đổi mật khẩu & Xác thực Email).',
        user: {
          id: user.id,
          student_code: user.student_code,
          email: user.email,
          full_name: user.full_name,
          role: user.role,
          must_change_password: user.must_change_password,
          first_login_completed: user.first_login_completed,
          has_email: !!user.email,
          is_verified: user.is_verified,
        },
      });
    }

    // Cập nhật last_login_at
    await prisma.users.update({
      where: { id: user.id },
      data: { last_login_at: new Date() },
    });
    void trackEvent({ event_type: 'LOGIN', user_id: user.id, actor_role: user.role, entity_type: 'SYSTEM', metadata: { method: 'PASSWORD' } });

    // Tạo JWT Token chính thức
    const { accessToken, refreshToken } = generateTokens(user);

    const safeUser = {
      id: user.id,
      email: user.email,
      student_code: user.student_code,
      instructor_code: user.instructor_code,
      full_name: user.full_name,
      role: user.role,
      avatar_url: user.avatar_url,
      is_verified: user.is_verified,
      instructor_status: user.instructor_status,
      must_change_password: user.must_change_password,
      first_login_completed: user.first_login_completed,
      last_login_at: user.last_login_at,
    };

    return res.json({
      success: true,
      requireFirstLoginSetup: false,
      message: 'Đăng nhập thành công!',
      data: {
        user: safeUser,
        tokens: { accessToken, refreshToken },
        accessToken,
        refreshToken,
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    console.error('Lỗi khi đăng nhập:', error);
    return res.status(500).json({ success: false, message: 'Lỗi server khi đăng nhập: ' + error.message });
  }
});

// =============================================================
// 4. FIRST LOGIN SETUP: BƯỚC 1 - ĐỔI MẬT KHẨU
// =============================================================
router.post('/first-login/change-password', async (req: AuthenticatedRequest, res) => {
  try {
    const tokenUser = extractUserFromTempToken(req);
    const userId = tokenUser?.id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Phiên thiết lập đã hết hạn. Vui lòng đăng nhập lại.',
      });
    }

    const { currentPassword, newPassword } = req.body;
    // tempToken chỉ được cấp sau khi đăng nhập đúng mật khẩu tạm, nên không bắt nhập lại mật khẩu hiện tại.
    if (!newPassword || (!tokenUser && !currentPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.',
      });
    }

    if (!strongPasswordRegex.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Mật khẩu mới phải từ 8 ký tự, bao gồm chữ hoa, chữ thường, số và ký tự đặc biệt (!@#$%...).',
      });
    }

    const user = await prisma.users.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    }

    if (currentPassword && !(await bcrypt.compare(String(currentPassword), user.password_hash))) {
      return res.status(400).json({ success: false, message: 'Mật khẩu hiện tại không chính xác.' });
    }
    if (await bcrypt.compare(String(newPassword), user.password_hash)) {
      return res.status(400).json({ success: false, message: 'Mật khẩu mới cần khác mật khẩu tạm.' });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(newPassword, salt);

    await prisma.users.update({
      where: { id: userId },
      data: {
        password_hash,
        must_change_password: false,
      },
    });
    await invalidateAuthUser(userId);

    return res.json({
      success: true,
      message: 'Đổi mật khẩu thành công! Hãy tiếp tục bước cập nhật/xác thực email.',
      stepCompleted: 'CHANGE_PASSWORD',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 5. FIRST LOGIN SETUP: BƯỚC 2 - GỬI OTP EMAIL
// =============================================================
router.post('/first-login/send-otp', otpSendLimit, async (req: AuthenticatedRequest, res) => {
  try {
    const tokenUser = extractUserFromTempToken(req);
    const userId = tokenUser?.id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Phiên thiết lập đã hết hạn. Vui lòng đăng nhập lại.',
      });
    }

    const { email } = req.body;
    if (!email || !String(email).includes('@')) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập địa chỉ email hợp lệ.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    // Kiểm tra xem email này đã có ai khác dùng chưa
    const existing = await prisma.users.findUnique({ where: { email: normalizedEmail } });
    if (existing && existing.id !== userId) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã được sử dụng bởi một tài khoản khác trong hệ thống.',
      });
    }

    const user = await prisma.users.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    }

    const { otp, cooldownRemaining } = await createAndStoreOtp({
      email: normalizedEmail,
      purpose: 'EMAIL_VERIFICATION',
      metadata: { userId, student_code: user.student_code },
    });

    if (cooldownRemaining > 0) {
      return res.status(429).json({
        success: false,
        message: `Vui lòng đợi ${cooldownRemaining} giây trước khi gửi lại mã OTP mới.`,
        cooldownRemaining,
      });
    }

    await sendOtpEmail({
      to: normalizedEmail,
      otp,
      purpose: 'EMAIL_VERIFICATION',
      fullName: user.full_name,
      role: user.role,
    });

    return res.json({
      success: true,
      message: `Mã OTP xác thực đã được gửi đến email ${normalizedEmail}. Vui lòng kiểm tra hộp thư.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 6. FIRST LOGIN SETUP: BƯỚC 3 - XÁC THỰC OTP VÀ HOÀN TẤT
// =============================================================
router.post('/first-login/verify-otp', otpVerifyLimit, async (req: AuthenticatedRequest, res) => {
  try {
    const tokenUser = extractUserFromTempToken(req);
    const userId = tokenUser?.id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Phiên thiết lập đã hết hạn. Vui lòng đăng nhập lại.',
      });
    }

    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, message: 'Thiếu email hoặc mã OTP.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const verification = await verifyOtpCode(normalizedEmail, 'EMAIL_VERIFICATION', String(otp));

    if (!verification.valid) {
      return res.status(400).json({
        success: false,
        message: verification.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.',
      });
    }
    // Mã phải được gửi cho chính tài khoản đang thiết lập (không dùng mã của người khác cho cùng email).
    const otpOwner = (verification.metadata as { userId?: string } | null | undefined)?.userId;
    if (otpOwner !== userId) {
      return res.status(400).json({ success: false, message: 'Mã OTP không hợp lệ hoặc đã hết hạn.' });
    }

    // Cập nhật User chính thức
    const updatedUser = await prisma.users.update({
      where: { id: userId },
      data: {
        email: normalizedEmail,
        is_verified: true,
        first_login_completed: true,
        must_change_password: false,
        last_login_at: new Date(),
      },
      select: {
        id: true,
        email: true,
        student_code: true,
        instructor_code: true,
        full_name: true,
        role: true,
        avatar_url: true,
        is_verified: true,
        instructor_status: true,
        must_change_password: true,
        first_login_completed: true,
        token_version: true,
      },
    });
    await invalidateAuthUser(userId);

    const { accessToken, refreshToken } = generateTokens(updatedUser);
    void trackEvent({ event_type: 'LOGIN', user_id: updatedUser.id, actor_role: updatedUser.role, entity_type: 'SYSTEM', metadata: { method: 'FIRST_LOGIN' } });

    return res.json({
      success: true,
      message: 'Thiết lập tài khoản thành công! Chào mừng bạn đến với hệ thống Smart LMS.',
      data: {
        user: updatedUser,
        tokens: { accessToken, refreshToken },
        accessToken,
        refreshToken,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 7. FORGOT PASSWORD: YÊU CẦU OTP & ĐẶT LẠI MẬT KHẨU
// =============================================================
router.post('/forgot-password/request-otp', otpSendLimit, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập địa chỉ email.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await prisma.users.findUnique({ where: { email: normalizedEmail } });

    const sentMessage = `Nếu ${normalizedEmail} thuộc một tài khoản, mã xác thực đã được gửi tới hộp thư này.`;
    // Không tiết lộ email có tồn tại hay không.
    if (!user) {
      return res.json({ success: true, message: sentMessage });
    }

    const { otp, cooldownRemaining } = await createAndStoreOtp({
      email: normalizedEmail,
      purpose: 'RESET_PASSWORD',
      metadata: { userId: user.id },
    });

    if (cooldownRemaining > 0) {
      return res.status(429).json({
        success: false,
        message: `Vui lòng đợi ${cooldownRemaining} giây trước khi yêu cầu mã OTP mới.`,
        cooldownRemaining,
      });
    }

    await sendOtpEmail({
      to: normalizedEmail,
      otp,
      purpose: 'RESET_PASSWORD',
      fullName: user.full_name,
      role: user.role,
    });

    return res.json({
      success: true,
      message: sentMessage,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/forgot-password/reset', otpVerifyLimit, async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập đầy đủ email, mã OTP và mật khẩu mới.',
      });
    }

    if (!strongPasswordRegex.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Mật khẩu mới phải từ 8 ký tự, bao gồm chữ hoa, chữ thường, số và ký tự đặc biệt (!@#$%...).',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const verification = await verifyOtpCode(normalizedEmail, 'RESET_PASSWORD', String(otp));

    if (!verification.valid) {
      return res.status(400).json({
        success: false,
        message: verification.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(newPassword, salt);

    const resetUser = await prisma.users.update({
      where: { email: normalizedEmail },
      data: { password_hash, must_change_password: false },
      select: { id: true },
    });
    await revokeSessions(resetUser.id, 'PASSWORD_RESET');

    return res.json({
      success: true,
      message: 'Đặt lại mật khẩu thành công! Bạn hiện có thể đăng nhập bằng mật khẩu mới.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 8. PROFILE & CHANGE PASSWORD
// =============================================================
router.get('/profile', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await prisma.users.findUnique({
      where: { id: req.user!.id },
      include: {
        student: true,
        instructor: true,
        _count: {
          select: {
            enrollments: true,
            instructed_courses: true,
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    }

    const { password_hash, ...safeData } = user;
    return res.json({ success: true, data: { profile: safeData } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// View any user's profile by ID (Students & Instructors can view each other)
router.get('/profile/:id', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const targetUser = await prisma.users.findUnique({
      where: { id },
      include: {
        student: true,
        instructor: true,
        instructed_courses: {
          select: {
            id: true,
            title: true,
            course_code: true,
            thumbnail_url: true,
            status: true,
            is_private: true,
            level: true,
            created_at: true,
            _count: {
              select: { enrollments: true, lessons: true },
            },
          },
          orderBy: { created_at: 'desc' },
        },
        enrollments: {
          include: {
            course: {
              select: {
                id: true,
                title: true,
                course_code: true,
                thumbnail_url: true,
                instructor: {
                  select: { id: true, full_name: true, academic_title: true },
                },
              },
            },
          },
          orderBy: { enrolled_at: 'desc' },
        },
        _count: {
          select: {
            enrollments: true,
            instructed_courses: true,
          },
        },
      },
    });

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    const viewer = req.user!;
    const viewerTeachesTarget = viewer.role === Role.INSTRUCTOR && targetUser.role === Role.STUDENT && (await teachesStudent(viewer.id, targetUser.id));
    const profile = profileFor(targetUser, viewer, { viewerTeachesTarget });
    if (viewerTeachesTarget && Array.isArray(profile.enrollments)) {
      profile.enrollments = profile.enrollments.filter((enrollment: { course?: { instructor?: { id: string } } }) => enrollment.course?.instructor?.id === viewer.id);
    }
    return res.json({ success: true, data: { profile } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/users/:id', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const targetUser = await prisma.users.findUnique({
      where: { id },
      include: {
        student: true,
        instructor: true,
        instructed_courses: {
          select: {
            id: true,
            title: true,
            course_code: true,
            thumbnail_url: true,
            status: true,
            is_private: true,
            level: true,
            created_at: true,
            _count: {
              select: { enrollments: true, lessons: true },
            },
          },
          orderBy: { created_at: 'desc' },
        },
        enrollments: {
          include: {
            course: {
              select: {
                id: true,
                title: true,
                course_code: true,
                thumbnail_url: true,
                instructor: {
                  select: { id: true, full_name: true, academic_title: true },
                },
              },
            },
          },
          orderBy: { enrolled_at: 'desc' },
        },
        _count: {
          select: {
            enrollments: true,
            instructed_courses: true,
          },
        },
      },
    });

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    const viewer = req.user!;
    const viewerTeachesTarget = viewer.role === Role.INSTRUCTOR && targetUser.role === Role.STUDENT && (await teachesStudent(viewer.id, targetUser.id));
    const profile = profileFor(targetUser, viewer, { viewerTeachesTarget });
    if (viewerTeachesTarget && Array.isArray(profile.enrollments)) {
      profile.enrollments = profile.enrollments.filter((enrollment: { course?: { instructor?: { id: string } } }) => enrollment.course?.instructor?.id === viewer.id);
    }
    return res.json({ success: true, data: { profile, user: profile } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/profile', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const {
      full_name,
      phone,
      date_of_birth,
      gender,
      address,
      avatar_url,
      department,
      academic_title,
      specialization,
      bio,
      major,
      class_name,
    } = req.body;

    const updatedUser = await prisma.users.update({
      where: { id: userId },
      data: {
        full_name: full_name ? String(full_name).trim() : undefined,
        phone: phone !== undefined ? phone : undefined,
        date_of_birth: date_of_birth ? new Date(date_of_birth) : undefined,
        gender: gender !== undefined ? gender : undefined,
        address: address !== undefined ? address : undefined,
        avatar_url: avatar_url !== undefined ? avatar_url : undefined,
        department: department !== undefined ? department : undefined,
        academic_title: academic_title !== undefined ? academic_title : undefined,
        specialization: specialization !== undefined ? specialization : undefined,
        bio: bio !== undefined ? bio : undefined,
      },
      include: {
        student: true,
        instructor: true,
      },
    });
    await invalidateAuthUser(userId);

    // Cập nhật bổ sung bảng Students nếu có
    if (req.user!.role === Role.STUDENT && (major || class_name)) {
      await prisma.students.upsert({
        where: { user_id: userId },
        update: {
          major: major !== undefined ? major : undefined,
          class_name: class_name !== undefined ? class_name : undefined,
        },
        create: {
          user_id: userId,
          student_code: updatedUser.student_code || `STU_${userId.slice(0, 8)}`,
          major,
          class_name,
        },
      });
    }

    const { password_hash, ...safeData } = updatedUser;
    return res.json({
      success: true,
      message: 'Cập nhật thông tin hồ sơ thành công!',
      data: { profile: safeData },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/change-password', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới.',
      });
    }

    if (!strongPasswordRegex.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Mật khẩu mới phải từ 8 ký tự, bao gồm chữ hoa, chữ thường, số và ký tự đặc biệt (!@#$%...).',
      });
    }

    const user = await prisma.users.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Mật khẩu hiện tại không chính xác.' });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(newPassword, salt);

    await prisma.users.update({
      where: { id: userId },
      data: { password_hash, must_change_password: false },
    });
    // Đổi mật khẩu: đăng xuất mọi thiết bị khác, cấp phiên mới cho thiết bị đang dùng.
    const tokenVersion = await revokeSessions(userId, 'PASSWORD_CHANGED');
    const session = issueSession({ ...user, token_version: tokenVersion });

    return res.json({ success: true, message: 'Đã đổi mật khẩu.', data: { accessToken: session.accessToken, refreshToken: session.refreshToken } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 8.1. PROFILE: ĐỔI EMAIL (XÁC THỰC QUA OTP) — mirrors first-login's
// email-verification flow, but for an already-authenticated user
// changing their existing address rather than setting one for the
// first time.
// =============================================================
router.post('/change-email/send-otp', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const { newEmail } = req.body;

    if (!newEmail || !String(newEmail).includes('@')) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập địa chỉ email hợp lệ.' });
    }

    const normalizedEmail = String(newEmail).trim().toLowerCase();

    if (normalizedEmail === (req.user!.email || '').toLowerCase()) {
      return res.status(400).json({ success: false, message: 'Email mới phải khác email hiện tại.' });
    }

    const existing = await prisma.users.findUnique({ where: { email: normalizedEmail } });
    if (existing && existing.id !== userId) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã được sử dụng bởi một tài khoản khác trong hệ thống.',
      });
    }

    const user = await prisma.users.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    }

    const { otp, cooldownRemaining } = await createAndStoreOtp({
      email: normalizedEmail,
      purpose: 'EMAIL_VERIFICATION',
      metadata: { userId },
    });

    if (cooldownRemaining > 0) {
      return res.status(429).json({
        success: false,
        message: `Vui lòng đợi ${cooldownRemaining} giây trước khi gửi lại mã OTP mới.`,
        cooldownRemaining,
      });
    }

    await sendOtpEmail({
      to: normalizedEmail,
      otp,
      purpose: 'EMAIL_VERIFICATION',
      fullName: user.full_name,
      role: user.role,
    });

    return res.json({
      success: true,
      message: `Mã OTP xác thực đã được gửi đến email ${normalizedEmail}. Vui lòng kiểm tra hộp thư.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/change-email/verify-otp', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const { newEmail, otp } = req.body;

    if (!newEmail || !otp) {
      return res.status(400).json({ success: false, message: 'Thiếu email hoặc mã OTP.' });
    }

    const normalizedEmail = String(newEmail).trim().toLowerCase();
    const verification = await verifyOtpCode(normalizedEmail, 'EMAIL_VERIFICATION', String(otp));

    if (!verification.valid) {
      return res.status(400).json({
        success: false,
        message: verification.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.',
      });
    }

    // The OTP metadata pins which user requested this change — a code emailed for user A's
    // change can't be replayed to change user B's email even if somehow guessed/leaked.
    if (verification.metadata?.userId !== userId) {
      return res.status(403).json({ success: false, message: 'Mã OTP không hợp lệ cho tài khoản này.' });
    }

    // Someone else may have claimed this email in the window between requesting the OTP and
    // verifying it — re-check right before writing.
    const existing = await prisma.users.findUnique({ where: { email: normalizedEmail } });
    if (existing && existing.id !== userId) {
      return res.status(400).json({
        success: false,
        message: 'Email này đã được sử dụng bởi một tài khoản khác trong hệ thống.',
      });
    }

    const updatedUser = await prisma.users.update({
      where: { id: userId },
      data: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        student_code: true,
        instructor_code: true,
        full_name: true,
        role: true,
        avatar_url: true,
        is_verified: true,
        instructor_status: true,
        must_change_password: true,
        first_login_completed: true,
      },
    });
    await invalidateAuthUser(userId);

    // The JWT embeds email — reissue so the client's stored token matches the new address.
    const { accessToken, refreshToken } = generateTokens(updatedUser);

    return res.json({
      success: true,
      message: 'Đổi email thành công!',
      data: {
        user: updatedUser,
        tokens: { accessToken, refreshToken },
        accessToken,
        refreshToken,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 9. ADMIN: STUDENT MANAGEMENT (TẠO, IMPORT, RESET PASS)
// =============================================================
router.get('/admin/students', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { search, page, limit } = req.query;
    const take = Number(limit) || 50;
    const skip = ((Number(page) || 1) - 1) * take;

    const where: any = { role: Role.STUDENT, deleted_at: null };
    if (search) {
      const q = String(search).trim();
      where.OR = [
        { student_code: { contains: q, mode: 'insensitive' } },
        { full_name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [students, total] = await Promise.all([
      prisma.users.findMany({
        where,
        select: {
          id: true,
          student_code: true,
          full_name: true,
          email: true,
          phone: true,
          gender: true,
          avatar_url: true,
          is_verified: true,
          is_locked: true,
          lock_reason: true,
          must_change_password: true,
          first_login_completed: true,
          created_at: true,
          last_login_at: true,
          student: true,
          _count: {
            select: { enrollments: true },
          },
        },
        orderBy: { created_at: 'desc' },
        take,
        skip,
      }),
      prisma.users.count({ where }),
    ]);

    return res.json({ success: true, data: { students, total } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Tạo 1 Student bằng Mã số học viên (nếu để trống mã số, hệ thống sẽ tự sinh mã 8 số)
router.post('/admin/students', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { student_code, full_name, email, phone, gender, major, class_name } = req.body;

    if (!full_name || !String(full_name).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Họ và tên học viên là thông tin bắt buộc.',
      });
    }

    const cleanName = String(full_name).trim();
    const normalizedEmail = email ? String(email).trim().toLowerCase() : null;

    let cleanCode = student_code ? String(student_code).trim() : '';

    if (!cleanCode) {
      // Tự động cấp mã sinh viên 8 chữ số với tiền tố 2 số cuối năm hiện tại (VD: 26xxxxxx)
      cleanCode = await generateStudentCode(prisma);
    } else {
      // Kiểm tra trùng student_code khi admin nhập thủ công
      const existingCode = await prisma.users.findFirst({
        where: {
          OR: [{ student_code: cleanCode }, { student: { student_code: cleanCode } }],
        },
      });

      if (existingCode) {
        return res.status(400).json({
          success: false,
          message: `Mã số học viên "${cleanCode}" đã tồn tại trong hệ thống.`,
        });
      }
    }

    // Nếu có email, kiểm tra trùng email
    if (normalizedEmail) {
      const existingEmail = await prisma.users.findUnique({ where: { email: normalizedEmail } });
      if (existingEmail) {
        return res.status(400).json({
          success: false,
          message: `Email "${normalizedEmail}" đã được sử dụng bởi tài khoản khác.`,
        });
      }
    }

    // Mật khẩu tạm ngẫu nhiên, chỉ trả về một lần cho quản trị viên; sinh viên phải đổi khi đăng nhập lần đầu.
    const temporaryPassword = generateTempPassword();
    const password_hash = await bcrypt.hash(temporaryPassword, 10);

    const newStudent = await prisma.users.create({
      data: {
        student_code: cleanCode,
        full_name: cleanName,
        email: normalizedEmail,
        phone: phone ? String(phone).trim() : null,
        gender: gender || null,
        password_hash,
        role: Role.STUDENT,
        is_verified: false,
        must_change_password: true,
        first_login_completed: false,
        avatar_url: `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanName)}&background=random`,
        student: {
          create: {
            student_code: cleanCode,
            major: major || null,
            class_name: class_name || null,
          },
        },
      },
      select: {
        id: true,
        student_code: true,
        full_name: true,
        email: true,
        role: true,
        must_change_password: true,
        first_login_completed: true,
        created_at: true,
      },
    });

    return res.status(201).json({
      success: true,
      message: `Đã tạo tài khoản ${newStudent.full_name} (${cleanCode}).`,
      data: { student: newStudent, temporaryPassword },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Import danh sách sinh viên từ file/mảng
router.post('/admin/students/import', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { students } = req.body;
    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Danh sách sinh viên tải lên không hợp lệ hoặc rỗng.',
      });
    }


    const successful: any[] = [];
    const duplicate: any[] = [];
    const invalid: any[] = [];

    for (const item of students) {
      const studentCode = item.student_code || item.studentId || item.id;
      const fullName = item.full_name || item.fullName || item.name;
      const email = item.email ? String(item.email).trim().toLowerCase() : null;

      if (!studentCode || !fullName) {
        invalid.push({ item, reason: 'Thiếu Mã số sinh viên hoặc Họ tên' });
        continue;
      }

      const cleanCode = String(studentCode).trim();
      const cleanName = String(fullName).trim();

      // Kiểm tra trùng mã
      const existing = await prisma.users.findFirst({
        where: {
          OR: [{ student_code: cleanCode }, { student: { student_code: cleanCode } }],
        },
      });

      if (existing) {
        duplicate.push({ student_code: cleanCode, full_name: cleanName, reason: 'Mã số sinh viên đã tồn tại' });
        continue;
      }

      try {
        const temporaryPassword = generateTempPassword();
        const created = await prisma.users.create({
          data: {
            student_code: cleanCode,
            full_name: cleanName,
            email: email || null,
            password_hash: await bcrypt.hash(temporaryPassword, 10),
            role: Role.STUDENT,
            is_verified: false,
            must_change_password: true,
            first_login_completed: false,
            avatar_url: `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanName)}&background=random`,
            student: {
              create: {
                student_code: cleanCode,
                major: item.major || null,
                class_name: item.class_name || null,
              },
            },
          },
          select: {
            id: true,
            student_code: true,
            full_name: true,
            email: true,
          },
        });

        successful.push({ ...created, temporaryPassword });
      } catch (createErr: any) {
        invalid.push({ item, reason: createErr.message });
      }
    }

    return res.json({
      success: true,
      message: `Import hoàn tất: ${successful.length} thành công, ${duplicate.length} trùng lặp, ${invalid.length} lỗi.`,
      data: {
        total: students.length,
        addedCount: successful.length,
        duplicateCount: duplicate.length,
        invalidCount: invalid.length,
        successful,
        duplicate,
        invalid,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// Admin đặt lại mật khẩu sinh viên: cấp mật khẩu tạm mới (trả về một lần), bắt đổi khi đăng nhập.
router.post('/admin/students/:id/reset-password', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { id } = req.params;
    const user = await prisma.users.findUnique({ where: { id } });

    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản sinh viên.' });
    }

    const temporaryPassword = generateTempPassword();
    const defaultHash = await bcrypt.hash(temporaryPassword, 10);

    await prisma.users.update({
      where: { id },
      data: {
        password_hash: defaultHash,
        must_change_password: true,
        first_login_completed: false,
      },
    });
    await revokeSessions(id, 'PASSWORD_RESET');

    return res.json({
      success: true,
      message: `Đã cấp mật khẩu tạm mới cho ${user.full_name}.`,
      data: { temporaryPassword },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// =============================================================
// 10. ADMIN: CÁC NGHIỆP VỤ QUẢN TRỊ TỔNG QUAN HIỆN TẠI
// =============================================================
router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  // Hồ sơ đầy đủ (điện thoại, khoa, giới thiệu…) để client cập nhật phiên mà không làm rơi trường nào.
  const full = await prisma.users.findUnique({ where: { id: req.user!.id }, include: { student: true, instructor: true } });
  return res.json({
    success: true,
    data: { user: full ? toSafeUser(full) : req.user },
  });
});

router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(400).json({ success: false, message: 'Thiếu refreshToken.' });
  }

  try {
    const decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET) as { id: string; email: string; role: Role; tv?: number; jti?: string };
    const user = await prisma.users.findUnique({
      where: { id: decoded.id },
      select: { id: true, email: true, role: true, student_code: true, is_locked: true, lock_reason: true, token_version: true },
    });

    if (!user) {
      return res.status(401).json({ success: false, message: 'Tài khoản không hợp lệ.' });
    }
    if (!matchesVersion(decoded, user.token_version)) {
      return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.' });
    }
    // Refresh token chỉ dùng được một lần; dùng lại nghĩa là đã lộ → thu hồi mọi phiên.
    if (!(await claimRefreshToken(decoded))) {
      await revokeSessions(user.id, 'TOKEN_REUSE');
      return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.' });
    }
    // Tài khoản bị khóa thì không được gia hạn phiên.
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

    // Xoay vòng: trả cả refresh token mới (client cũ chỉ đọc accessToken vẫn chạy như trước).
    const tokens = generateTokens(user);
    return res.json({ success: true, data: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken } });
  } catch (error) {
    return res.status(403).json({ success: false, message: 'Refresh token không hợp lệ hoặc đã hết hạn.' });
  }
});

router.get('/users', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const users = await prisma.users.findMany({
      where: { deleted_at: null },
      select: {
        id: true,
        email: true,
        student_code: true,
        instructor_code: true,
        full_name: true,
        role: true,
        avatar_url: true,
        is_verified: true,
        is_locked: true,
        lock_reason: true,
        instructor_status: true,
        must_change_password: true,
        first_login_completed: true,
        created_at: true,
        last_login_at: true,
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
    await invalidateAuthUser(id);

    await createNotification({
      userId: id,
      title: 'Hồ sơ Giảng viên đã được phê duyệt! 🎉',
      message: 'Chúc mừng bạn! Quản trị viên đã chính thức phê duyệt quyền Giảng viên của bạn.',
      type: 'SYSTEM',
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

router.put('/instructors/:id/reject', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const { id } = req.params;
    const instructor = await prisma.users.findUnique({ where: { id } });

    if (!instructor) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    const updated = await prisma.users.update({
      where: { id },
      data: { instructor_status: 'REJECTED' },
      select: { id: true, email: true, full_name: true, role: true, instructor_status: true },
    });
    await invalidateAuthUser(id);

    return res.json({
      success: true,
      message: `Đã từ chối cấp quyền Giảng viên cho ${updated.full_name}.`,
      data: { user: updated },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

const adminCreateUserSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
  password: z
    .string()
    .min(8, 'Mật khẩu phải chứa ít nhất 8 ký tự')
    .regex(strongPasswordRegex, 'Mật khẩu phải bao gồm chữ hoa, chữ thường, số và ký tự đặc biệt'),
  full_name: z.string().min(2, 'Họ tên phải từ 2 ký tự'),
  role: z.enum(['ADMIN', 'INSTRUCTOR', 'STUDENT']),
  student_code: z.string().optional(),
  instructor_code: z.string().optional(),
});

router.post('/admin/create-user', authenticateToken, requireRole([Role.ADMIN]), async (req, res) => {
  try {
    const validatedData = adminCreateUserSchema.parse(req.body);
    const normalizedEmail = validatedData.email.trim().toLowerCase();

    const existingUser = await prisma.users.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Email này đã tồn tại trong hệ thống.' });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(validatedData.password, salt);

    let studentCode = validatedData.student_code ? validatedData.student_code.trim() : null;
    if (validatedData.role === 'STUDENT' && !studentCode) {
      studentCode = await generateStudentCode(prisma);
    }

    const newUser = await prisma.users.create({
      data: {
        email: normalizedEmail,
        password_hash,
        full_name: validatedData.full_name,
        role: validatedData.role,
        student_code: studentCode,
        instructor_code: validatedData.instructor_code || null,
        is_verified: true,
        instructor_status: validatedData.role === 'INSTRUCTOR' ? 'APPROVED' : 'APPROVED',
        avatar_url: `https://ui-avatars.com/api/?name=${encodeURIComponent(validatedData.full_name)}&background=random`,
        ...(validatedData.role === 'STUDENT' && studentCode
          ? {
              student: {
                create: {
                  student_code: studentCode,
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        email: true,
        student_code: true,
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
    await revokeSessions(id, 'ACCOUNT_LOCKED');

    return res.json({
      success: true,
      message: `Đã khóa tài khoản "${updated.full_name}" thành công!`,
      data: { user: updated },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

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
    await invalidateAuthUser(id);

    return res.json({
      success: true,
      message: `Đã mở khóa tài khoản cho "${updated.full_name}" thành công!`,
      data: { user: updated },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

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
    if (!targetUser || targetUser.deleted_at) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng này.' });
    }

    // Giảng viên còn khóa học: phải chuyển giao khóa cho giảng viên khác trước.
    const activeCourses = await prisma.courses.count({ where: { instructor_id: id, deleted_at: null } });
    if (activeCourses > 0) {
      return res.status(409).json({
        success: false,
        code: 'HAS_COURSES',
        message: `Tài khoản đang phụ trách ${activeCourses} khóa học. Chuyển giao khóa học trước khi xóa.`,
      });
    }

    if (targetUser.email) {
      await prisma.otp_Codes.deleteMany({
        where: { email: targetUser.email },
      });
    }

    // Xóa mềm: giữ điểm, bài nộp, lịch sử học; khóa đăng nhập và giải phóng email để dùng lại.
    await revokeSessions(id, 'ACCOUNT_DELETED');
    await prisma.users.update({
      where: { id },
      data: { deleted_at: new Date(), is_locked: true, lock_reason: 'Tài khoản đã bị xóa.', email: null },
    });

    return res.json({
      success: true,
      message: `Đã xóa tài khoản "${targetUser.full_name}".`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
