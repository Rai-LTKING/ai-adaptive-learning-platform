import nodemailer from 'nodemailer';

export interface SendOtpEmailParams {
  to: string;
  otp: string;
  purpose: 'REGISTRATION' | 'LOGIN' | 'EMAIL_VERIFICATION' | 'RESET_PASSWORD';
  fullName?: string;
  role?: string;
}

// Khởi tạo Transporter hoàn toàn từ biến môi trường (.env)
function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const secure = process.env.SMTP_SECURE === 'true';

  if (!host || !user || !pass) {
    throw new Error(
      'Cấu hình Mail SMTP chưa được khai báo đầy đủ trong file .env (Thiếu SMTP_HOST, SMTP_USER hoặc SMTP_PASS).'
    );
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
    tls: {
      rejectUnauthorized: false,
    },
  });
}

/**
 * Kiểm tra kết nối SMTP server
 */
export async function verifySmtpConnection(): Promise<boolean> {
  try {
    const transporter = getTransporter();
    await transporter.verify();
    console.log('✅ [MailService] Kết nối Gmail SMTP thành công!');
    return true;
  } catch (error: any) {
    console.error('❌ [MailService] Không thể kết nối tới Gmail SMTP:', error.message);
    return false;
  }
}

/**
 * Gửi email thông báo mã OTP đăng ký / đăng nhập / xác thực email / quên mật khẩu
 */
export async function sendOtpEmail({
  to,
  otp,
  purpose,
  fullName,
  role,
}: SendOtpEmailParams): Promise<void> {
  const transporter = getTransporter();
  const from = process.env.SMTP_FROM || `"Smart LMS Platform" <${process.env.SMTP_USER}>`;

  let title = 'Xác Thực Tài Khoản';
  let descText = 'Vui lòng sử dụng mã OTP dưới đây để hoàn tất thao tác:';

  if (purpose === 'REGISTRATION') {
    title = 'Xác Thực Đăng Ký Tài Khoản Mới';
    descText = 'Cảm ơn bạn đã đăng ký tài khoản tại <strong>Smart LMS</strong>. Để hoàn tất việc kích hoạt tài khoản và bảo mật hệ thống, vui lòng nhập mã xác thực OTP dưới đây:';
  } else if (purpose === 'LOGIN') {
    title = 'Xác Thực Đăng Nhập 2 Lớp (2FA)';
    descText = 'Hệ thống nhận được yêu cầu đăng nhập vào tài khoản của bạn. Để xác thực bảo mật 2 bước, vui lòng sử dụng mã OTP dưới đây:';
  } else if (purpose === 'EMAIL_VERIFICATION') {
    title = 'Xác Thực Email Tài Khoản Sinh Viên';
    descText = 'Bạn vừa cập nhật email cho tài khoản Sinh viên của mình trên <strong>Smart LMS</strong>. Vui lòng nhập mã OTP dưới đây để xác nhận địa chỉ email này:';
  } else if (purpose === 'RESET_PASSWORD') {
    title = 'Đặt Lại Mật Khẩu Tài Khoản';
    descText = 'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản <strong>Smart LMS</strong> của bạn. Vui lòng nhập mã OTP dưới đây để tiến hành tạo mật khẩu mới:';
  }

  const roleLabel =
    role === 'ADMIN'
      ? 'Quản Trị Viên (Admin)'
      : role === 'INSTRUCTOR'
      ? 'Giảng Viên (Instructor)'
      : 'Sinh Viên (Student)';

  const roleBadgeColor =
    role === 'ADMIN' ? '#ef4444' : role === 'INSTRUCTOR' ? '#10b981' : '#4f46e5';

  const htmlContent = `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <title>${title}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
      .container { max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.06); border: 1px solid #e2e8f0; }
      .header { background: linear-gradient(135deg, #4f46e5 0%, #3730a3 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
      .header h1 { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
      .header p { margin: 6px 0 0; font-size: 13px; opacity: 0.9; }
      .content { padding: 32px 28px; }
      .greeting { font-size: 15px; font-weight: 600; color: #0f172a; margin-bottom: 12px; }
      .desc { font-size: 14px; line-height: 1.6; color: #475569; margin-bottom: 24px; }
      .role-tag { display: inline-block; padding: 4px 12px; border-radius: 9999px; font-size: 12px; font-weight: 700; color: #ffffff; background-color: ${roleBadgeColor}; margin-bottom: 16px; }
      .otp-wrapper { text-align: center; margin: 28px 0; }
      .otp-box { display: inline-block; font-size: 36px; font-weight: 800; letter-spacing: 12px; padding: 16px 28px; background: #f1f5f9; color: #1e1b4b; border-radius: 16px; border: 2px dashed #6366f1; }
      .countdown { font-size: 13px; color: #ea580c; font-weight: 600; margin-top: 12px; }
      .warning-card { background: #fffbeb; border: 1px solid #fef3c7; border-left: 4px solid #f59e0b; border-radius: 10px; padding: 14px 16px; font-size: 12px; color: #92400e; margin-top: 24px; line-height: 1.5; }
      .footer { background: #f8fafc; padding: 20px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <h1>Smart LMS AI Platform</h1>
        <p>Hệ Thống Đào Tạo & Học Tập Thích Ứng Thông Minh</p>
      </div>
      <div class="content">
        <div class="greeting">Xin chào ${fullName ? `<strong>${fullName}</strong>` : 'bạn'},</div>
        <div><span class="role-tag">${roleLabel}</span></div>
        <p class="desc">
          ${descText}
        </p>

        <div class="otp-wrapper">
          <div class="otp-box">${otp}</div>
          <div class="countdown">⏱ Mã OTP có hiệu lực trong 5 phút</div>
        </div>

        <div class="warning-card">
          <strong>⚠️ Cảnh báo bảo mật:</strong> Tuyệt đối không chia sẻ mã này cho bất kỳ ai, kể cả quản trị viên hay nhân viên hỗ trợ. ${
            purpose !== 'REGISTRATION'
              ? 'Nếu bạn không thực hiện yêu cầu này, tài khoản của bạn có thể đang gặp rủi ro bảo mật.'
              : ''
          }
        </div>
      </div>
      <div class="footer">
        © 2026 Smart LMS AI Platform. Đồ án tốt nghiệp chuyên ngành CNTT - ĐH Công Nghiệp TP.HCM (IUH).
      </div>
    </div>
  </body>
  </html>
  `;

  await transporter.sendMail({
    from,
    to,
    subject: `[Smart LMS] Mã OTP ${title}: ${otp}`,
    html: htmlContent,
  });
}
