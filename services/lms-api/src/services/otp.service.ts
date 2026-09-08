import crypto from 'crypto';
import { prisma } from '../prisma';

export type OtpPurpose = 'REGISTRATION' | 'LOGIN' | 'EMAIL_VERIFICATION' | 'RESET_PASSWORD';

// Băm mã OTP bằng SHA-256 trước khi lưu vào CSDL
export function hashOtp(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

// Sinh ngẫu nhiên 6 chữ số mật mã bảo mật
export function generateNumericOtp(): string {
  const num = crypto.randomInt(100000, 1000000);
  return num.toString();
}

export interface CreateOtpParams {
  email: string;
  purpose: OtpPurpose;
  metadata?: any;
}

export interface VerifyOtpResult {
  valid: boolean;
  message?: string;
  metadata?: any;
}

/**
 * Tạo mới mã OTP và lưu vào CSDL
 */
export async function createAndStoreOtp({
  email,
  purpose,
  metadata,
}: CreateOtpParams): Promise<{ otp: string; cooldownRemaining: number }> {
  const normalizedEmail = email.trim().toLowerCase();

  // Kiểm tra thời gian chờ gửi lại (Cooldown 60 giây)
  const recentOtp = await prisma.otp_Codes.findFirst({
    where: {
      email: normalizedEmail,
      purpose,
      is_used: false,
    },
    orderBy: { created_at: 'desc' },
  });

  if (recentOtp) {
    const elapsedSeconds = Math.floor((Date.now() - recentOtp.created_at.getTime()) / 1000);
    const cooldownPeriod = 60; // 60 giây
    if (elapsedSeconds < cooldownPeriod) {
      const waitSeconds = cooldownPeriod - elapsedSeconds;
      return { otp: '', cooldownRemaining: waitSeconds };
    }
  }

  // Vô hiệu hóa các mã OTP cũ chưa dùng cho email + purpose này
  await prisma.otp_Codes.updateMany({
    where: {
      email: normalizedEmail,
      purpose,
      is_used: false,
    },
    data: {
      is_used: true,
    },
  });

  const otp = generateNumericOtp();
  const codeHash = hashOtp(otp);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 phút

  await prisma.otp_Codes.create({
    data: {
      email: normalizedEmail,
      code_hash: codeHash,
      purpose,
      metadata: metadata || {},
      attempts: 0,
      is_used: false,
      expires_at: expiresAt,
    },
  });

  return { otp, cooldownRemaining: 0 };
}

/**
 * Xác thực mã OTP
 */
export async function verifyOtpCode(
  email: string,
  purpose: OtpPurpose,
  code: string
): Promise<VerifyOtpResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedCode = code.trim();

  const otpRecord = await prisma.otp_Codes.findFirst({
    where: {
      email: normalizedEmail,
      purpose,
      is_used: false,
    },
    orderBy: { created_at: 'desc' },
  });

  if (!otpRecord) {
    return {
      valid: false,
      message: 'Mã xác thực không tồn tại hoặc đã được sử dụng. Vui lòng yêu cầu mã mới.',
    };
  }

  // Kiểm tra hạn sử dụng (5 phút)
  if (new Date() > otpRecord.expires_at) {
    await prisma.otp_Codes.update({
      where: { id: otpRecord.id },
      data: { is_used: true },
    });
    return {
      valid: false,
      message: 'Mã xác thực OTP đã hết hạn (quá 5 phút). Vui lòng nhấn gửi lại mã mới.',
    };
  }

  // Kiểm tra giới hạn số lần nhập sai (Brute-force protection: tối đa 5 lần)
  if (otpRecord.attempts >= 5) {
    await prisma.otp_Codes.update({
      where: { id: otpRecord.id },
      data: { is_used: true },
    });
    return {
      valid: false,
      message: 'Bạn đã nhập sai mã quá 5 lần. Mã OTP này đã bị vô hiệu hóa vì lý do bảo mật.',
    };
  }

  // So khớp hash của mã OTP
  const incomingHash = hashOtp(trimmedCode);
  if (incomingHash !== otpRecord.code_hash) {
    // Tăng số lần thử sai
    await prisma.otp_Codes.update({
      where: { id: otpRecord.id },
      data: { attempts: otpRecord.attempts + 1 },
    });

    const remainingAttempts = 5 - (otpRecord.attempts + 1);
    return {
      valid: false,
      message: `Mã OTP không chính xác. Bạn còn ${remainingAttempts} lần thử.`,
    };
  }

  // Khớp thành công: Đánh dấu đã sử dụng
  await prisma.otp_Codes.update({
    where: { id: otpRecord.id },
    data: { is_used: true },
  });

  return {
    valid: true,
    metadata: otpRecord.metadata,
  };
}
