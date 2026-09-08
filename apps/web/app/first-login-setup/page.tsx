'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import {
  KeyRound,
  Mail,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowRight,
  Sparkles,
  Lock,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';

export default function FirstLoginSetupPage() {
  const router = useRouter();
  const { firstLoginChangePassword, firstLoginSendOtp, firstLoginVerifyOtp } = useAuth();

  // Wizard Steps: 1: CHANGE_PASSWORD, 2: UPDATE_EMAIL, 3: VERIFY_OTP
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Stored Temp Data from session
  const [tempUser, setTempUser] = useState<any>(null);
  const [tempToken, setTempToken] = useState<string>('');

  // Step 1: Password change
  const [currentPassword, setCurrentPassword] = useState('123456789');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Step 2: Email input
  const [email, setEmail] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');

  // Step 3: OTP inputs
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [countdown, setCountdown] = useState<number>(300);
  const [resendCooldown, setResendCooldown] = useState<number>(60);

  // Status
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedToken = sessionStorage.getItem('lms_temp_token');
      const savedUser = sessionStorage.getItem('lms_temp_user');

      if (!savedToken) {
        router.push('/login');
        return;
      }

      setTempToken(savedToken);
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          setTempUser(parsed);
          if (parsed.email) {
            setEmail(parsed.email);
            setConfirmEmail(parsed.email);
          }
          if (!parsed.must_change_password && parsed.email) {
            setCurrentStep(2);
          }
        } catch (e) {}
      }
    }
  }, [router]);

  // Timer countdowns
  useEffect(() => {
    let interval: any;
    if (currentStep === 3 && countdown > 0) {
      interval = setInterval(() => setCountdown((c) => c - 1), 1000);
    }
    return () => clearInterval(interval);
  }, [currentStep, countdown]);

  useEffect(() => {
    let interval: any;
    if (currentStep === 3 && resendCooldown > 0) {
      interval = setInterval(() => setResendCooldown((c) => c - 1), 1000);
    }
    return () => clearInterval(interval);
  }, [currentStep, resendCooldown]);

  // Format mm:ss
  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Password Policy Checks
  const hasMinLength = newPassword.length >= 8;
  const hasUpperLower = /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword);
  const hasNumber = /\d/.test(newPassword);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(newPassword);
  const isPasswordValid = hasMinLength && hasUpperLower && hasNumber && hasSpecial;

  // 1. Submit Step 1: Change default password
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!isPasswordValid) {
      setError('Mật khẩu mới chưa đáp ứng đầy đủ tiêu chuẩn bảo mật (ít nhất 8 ký tự, có chữ hoa, thường, số và ký tự đặc biệt).');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Xác nhận mật khẩu mới không trùng khớp.');
      return;
    }

    setLoading(true);
    try {
      await firstLoginChangePassword(currentPassword, newPassword, tempToken);
      setSuccessMsg('Đổi mật khẩu thành công! Tiếp tục cập nhật email để xác thực tài khoản.');
      setTimeout(() => {
        setSuccessMsg('');
        setCurrentStep(2);
      }, 700);
    } catch (err: any) {
      setError(err.message || 'Không thể đổi mật khẩu. Vui lòng kiểm tra lại mật khẩu hiện tại.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Submit Step 2: Send OTP to email
  const handleSendEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!email || !email.includes('@')) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }

    if (email !== confirmEmail) {
      setError('Xác nhận địa chỉ email không khớp.');
      return;
    }

    setLoading(true);
    try {
      const msg = await firstLoginSendOtp(email.trim(), tempToken);
      setSuccessMsg(msg || 'Mã OTP xác thực đã được gửi đến email của bạn.');
      setCurrentStep(3);
      setCountdown(300);
      setResendCooldown(60);
      setTimeout(() => {
        otpRefs.current[0]?.focus();
      }, 300);
    } catch (err: any) {
      setError(err.message || 'Không thể gửi mã OTP. Vui lòng kiểm tra lại email.');
    } finally {
      setLoading(false);
    }
  };

  // 3. Handle OTP Digits
  const handleOtpChange = (index: number, val: string) => {
    const clean = val.replace(/\D/g, '');
    if (clean.length > 1) {
      const digits = clean.slice(0, 6).split('');
      const copy = [...otpDigits];
      digits.forEach((d, i) => {
        if (index + i < 6) copy[index + i] = d;
      });
      setOtpDigits(copy);
      const nextFocus = Math.min(index + digits.length, 5);
      otpRefs.current[nextFocus]?.focus();
      if (copy.every((d) => d !== '')) handleVerifyOtp(copy.join(''));
      return;
    }

    const copy = [...otpDigits];
    copy[index] = clean;
    setOtpDigits(copy);

    if (clean && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }

    if (copy.every((d) => d !== '')) {
      handleVerifyOtp(copy.join(''));
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  // 4. Submit Step 3: Verify OTP and finalize setup
  const handleVerifyOtp = async (codeOverride?: string) => {
    const code = codeOverride || otpDigits.join('');
    if (code.length !== 6) {
      setError('Vui lòng nhập đủ 6 chữ số mã OTP.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await firstLoginVerifyOtp(email.trim(), code, tempToken);
      setSuccessMsg('Kích hoạt tài khoản thành công! Đang chuyển hướng đến Bảng học tập sinh viên...');
      setTimeout(() => {
        router.push('/student');
      }, 1000);
    } catch (err: any) {
      setError(err.message || 'Mã OTP không đúng hoặc đã hết hạn.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const msg = await firstLoginSendOtp(email.trim(), tempToken);
      setSuccessMsg(msg || 'Mã OTP mới đã được gửi!');
      setResendCooldown(60);
      setCountdown(300);
      setOtpDigits(['', '', '', '', '', '']);
      otpRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err.message || 'Không thể gửi lại mã OTP.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[92vh] flex items-center justify-center px-4 py-12 bg-gradient-to-br from-slate-50 via-blue-50/20 to-slate-100">
      <div className="w-full max-w-xl">
        {/* Title Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-gradient-to-tr from-brand-600 via-indigo-600 to-indigo-700 text-white shadow-xl shadow-brand-500/25 mb-4">
            <Sparkles className="w-8 h-8 text-amber-300" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Thiết Lập Tài Khoản Lần Đầu
          </h1>
          <p className="text-sm text-slate-500 mt-2 font-medium">
            Học viên: <strong className="text-slate-800">{tempUser?.full_name || 'Sinh viên'}</strong> (Mã số: {tempUser?.student_code || '---'})
          </p>
        </div>

        {/* Card */}
        <div className="bg-white/95 backdrop-blur-xl border border-slate-200 rounded-3xl p-6 sm:p-10 shadow-2xl shadow-slate-200/80 relative overflow-hidden">
          {/* Progress Bar 3 Steps */}
          <div className="mb-8">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider mb-3">
              <span className={currentStep >= 1 ? 'text-brand-600' : 'text-slate-400'}>
                1. Đổi Mật Khẩu
              </span>
              <span className={currentStep >= 2 ? 'text-brand-600' : 'text-slate-400'}>
                2. Cập Nhật Email
              </span>
              <span className={currentStep >= 3 ? 'text-brand-600' : 'text-slate-400'}>
                3. Xác Thực OTP
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-brand-600 via-indigo-600 to-purple-600 transition-all duration-500"
                style={{ width: `${(currentStep / 3) * 100}%` }}
              />
            </div>
          </div>

          {/* Feedback messages */}
          {error && (
            <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-medium flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="flex-1">{successMsg}</div>
            </div>
          )}

          {/* STEP 1: ĐỔI MẬT KHẨU MẶC ĐỊNH */}
          {currentStep === 1 && (
            <form onSubmit={handleChangePassword} className="space-y-5">
              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900 leading-relaxed flex items-start gap-3">
                <KeyRound className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Bảo mật bắt buộc:</strong> Tài khoản của bạn hiện đang sử dụng mật khẩu mặc định (<code>123456789</code>) do Quản trị viên cấp. Vui lòng thiết lập mật khẩu mới để bảo vệ thông tin học tập.
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Mật Khẩu Hiện Tại (Mặc định)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Mật Khẩu Mới
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 8 ký tự, hoa, thường, số, ký tự đặc biệt"
                    className="w-full pl-10 pr-11 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Password Criteria Checklist */}
                <div className="grid grid-cols-2 gap-2 mt-3 text-[11px]">
                  <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ít nhất 8 ký tự
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasUpperLower ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Chữ hoa & chữ thường
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasNumber ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Chứa số (0-9)
                  </div>
                  <div className={`flex items-center gap-1.5 ${hasSpecial ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ký tự đặc biệt (!@#$)
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Xác Nhận Mật Khẩu Mới
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 px-4 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white font-bold rounded-xl text-sm shadow-lg shadow-brand-500/25 transition-all flex items-center justify-center gap-2 group disabled:opacity-60"
              >
                {loading ? 'Đang cập nhật mật khẩu...' : 'Lưu Mật Khẩu & Tiếp Tục'}
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
            </form>
          )}

          {/* STEP 2: CẬP NHẬT EMAIL CÁ NHÂN */}
          {currentStep === 2 && (
            <form onSubmit={handleSendEmailOtp} className="space-y-5">
              <div className="p-4 rounded-2xl bg-blue-50/80 border border-blue-200/80 text-xs text-blue-900 leading-relaxed flex items-start gap-3">
                <Mail className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Cập nhật Email liên kết:</strong> Hệ thống sẽ gửi một mã OTP gồm 6 chữ số đến địa chỉ email này để xác thực và hoàn tất hồ sơ sinh viên của bạn.
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Địa Chỉ Email / Gmail Của Bạn
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ví dụ: sinhvien22692271@gmail.com"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Xác Nhận Lại Email
                </label>
                <input
                  type="email"
                  required
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder="Nhập lại chính xác email ở trên"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition-colors"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3.5 px-4 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white font-bold rounded-xl text-sm shadow-lg shadow-brand-500/25 transition-all flex items-center justify-center gap-2 group disabled:opacity-60"
                >
                  {loading ? 'Đang gửi mã OTP...' : 'Gửi Mã OTP Xác Thực'}
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: NHẬP OTP XÁC THỰC EMAIL */}
          {currentStep === 3 && (
            <div className="space-y-6">
              <div className="text-center">
                <p className="text-sm text-slate-600 mb-1">
                  Mã xác thực 6 chữ số đã được gửi tới:
                </p>
                <p className="text-sm font-extrabold text-brand-700 bg-brand-50 inline-block px-3 py-1 rounded-full border border-brand-200">
                  {email}
                </p>
                <p className="text-xs text-slate-400 mt-2">
                  Vui lòng kiểm tra hộp thư đến (hoặc thư mục Spam).
                </p>
              </div>

              {/* 6 Digit Inputs */}
              <div className="flex justify-center gap-2 sm:gap-3 my-4">
                {otpDigits.map((digit, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      otpRefs.current[i] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleOtpChange(i, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(i, e)}
                    className="w-11 h-13 sm:w-13 sm:h-16 text-center text-xl sm:text-2xl font-black bg-slate-50 border-2 border-slate-200 focus:border-brand-600 focus:bg-white rounded-2xl focus:outline-none transition-all"
                  />
                ))}
              </div>

              {/* Timer & Resend */}
              <div className="flex items-center justify-between text-xs px-2">
                <div className="flex items-center gap-1.5 text-amber-600 font-semibold">
                  <Clock className="w-4 h-4" />
                  <span>Thời gian hiệu lực: {formatTime(countdown)}</span>
                </div>

                <button
                  type="button"
                  disabled={resendCooldown > 0 || loading}
                  onClick={handleResendOtp}
                  className="font-bold text-brand-600 hover:text-brand-700 disabled:text-slate-400 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {resendCooldown > 0 ? `Gửi lại (${resendCooldown}s)` : 'Gửi lại mã'}
                </button>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition-colors"
                >
                  Đổi email
                </button>
                <button
                  type="button"
                  onClick={() => handleVerifyOtp()}
                  disabled={loading || otpDigits.some((d) => d === '')}
                  className="flex-1 py-3.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold rounded-xl text-sm shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? 'Đang kiểm tra OTP...' : 'Xác Nhận & Hoàn Tất Kích Hoạt'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
