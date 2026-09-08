'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import {
  GraduationCap,
  Briefcase,
  UserPlus,
  Mail,
  Lock,
  User,
  KeyRound,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Check,
  X,
} from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();
  const { register, verifyOtp, resendOtp } = useAuth();

  // Role Selection (Only STUDENT and INSTRUCTOR for public registration)
  const [selectedRole, setSelectedRole] = useState<'STUDENT' | 'INSTRUCTOR'>('STUDENT');

  // Steps: 'FORM' | 'OTP'
  const [step, setStep] = useState<'FORM' | 'OTP'>('FORM');

  // Form Fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // 6-digit OTP Inputs
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Timers
  const [countdown, setCountdown] = useState<number>(300); // 5 phút
  const [resendCooldown, setResendCooldown] = useState<number>(60);

  // Status
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // 5-minute OTP countdown
  useEffect(() => {
    let interval: any;
    if (step === 'OTP' && countdown > 0) {
      interval = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [step, countdown]);

  // 60-second Resend Cooldown
  useEffect(() => {
    let interval: any;
    if (step === 'OTP' && resendCooldown > 0) {
      interval = setInterval(() => {
        setResendCooldown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [step, resendCooldown]);

  // Role Configurations (Only Student and Instructor)
  const roleConfig = {
    STUDENT: {
      displayName: 'Sinh Viên',
      subTitle: 'Người Học',
      badge: 'Đăng Ký Học Tập',
      desc: 'Học tập tương tác, lộ trình cá nhân hóa và làm Quiz có AI hỗ trợ.',
      color: 'from-blue-600 to-indigo-600',
      activeBorder: 'border-blue-500 bg-blue-50/60 text-blue-800',
      icon: GraduationCap,
      pill: 'bg-blue-100 text-blue-800 border-blue-200',
    },
    INSTRUCTOR: {
      displayName: 'Giảng Viên',
      subTitle: 'Tác Giả & Giảng Dạy',
      badge: 'Cần Ban Quản Trị Duyệt',
      desc: 'Soạn thảo bài giảng, ngân hàng đề trắc nghiệm và quản lý lớp học trực tuyến.',
      color: 'from-emerald-600 to-teal-600',
      activeBorder: 'border-emerald-500 bg-emerald-50/60 text-emerald-800',
      icon: Briefcase,
      pill: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    },
  };

  const currentRole = roleConfig[selectedRole];
  const CurrentIcon = currentRole.icon;

  // Password criteria evaluation
  const hasMinLength = password.length >= 8;
  const hasLowerAndUpper = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);
  const isPasswordStrong = hasMinLength && hasLowerAndUpper && hasNumber && hasSpecialChar;

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const maskEmail = (str: string) => {
    const parts = str.split('@');
    if (parts.length < 2) return str;
    const name = parts[0];
    return `${name.slice(0, 2)}***@${parts[1]}`;
  };

  // 1. Submit Registration Form
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    if (!isPasswordStrong) {
      setError(
        'Mật khẩu chưa đạt tiêu chuẩn bảo mật. Vui lòng đảm bảo mật khẩu có ít nhất 8 ký tự, bao gồm cả chữ hoa, chữ thường, số và ký tự đặc biệt.'
      );
      return;
    }

    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không trùng khớp.');
      return;
    }

    setLoading(true);

    try {
      const res = await register({
        full_name: fullName,
        email,
        password,
        role: selectedRole,
      });

      if (res.requireOtp) {
        setStep('OTP');
        setCountdown(300);
        setResendCooldown(60);
        setSuccessMessage(res.message || 'Mã OTP đã được gửi tới email của bạn.');
        setTimeout(() => {
          otpInputRefs.current[0]?.focus();
        }, 200);
      }
    } catch (err: any) {
      setError(err.message || 'Đăng ký thất bại. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Handle OTP 6-Digit Inputs
  const handleOtpChange = (index: number, value: string) => {
    const cleanVal = value.replace(/\D/g, '');

    if (cleanVal.length > 1) {
      const pastedDigits = cleanVal.slice(0, 6).split('');
      const newDigits = [...otpDigits];
      pastedDigits.forEach((d, i) => {
        if (index + i < 6) newDigits[index + i] = d;
      });
      setOtpDigits(newDigits);
      const nextFocus = Math.min(index + pastedDigits.length, 5);
      otpInputRefs.current[nextFocus]?.focus();

      if (newDigits.every((d) => d !== '')) {
        submitOtp(newDigits.join(''));
      }
      return;
    }

    const newDigits = [...otpDigits];
    newDigits[index] = cleanVal;
    setOtpDigits(newDigits);

    if (cleanVal && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    if (newDigits.every((d) => d !== '')) {
      submitOtp(newDigits.join(''));
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  // 3. Submit OTP for Registration
  const submitOtp = async (code?: string) => {
    const fullOtp = code || otpDigits.join('');
    if (fullOtp.length !== 6) {
      setError('Vui lòng nhập đầy đủ 6 chữ số mã OTP.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const user = await verifyOtp({
        email,
        otp: fullOtp,
        purpose: 'REGISTRATION',
      });

      if (selectedRole === 'INSTRUCTOR') {
        setSuccessMessage(
          'Đăng ký tài khoản Giảng viên thành công! Thông báo đã được gửi tới Quản trị viên để phê duyệt quyền giảng dạy.'
        );
      } else {
        setSuccessMessage('Đăng ký và kích hoạt tài khoản thành công! Đang chuyển hướng...');
      }

      setTimeout(() => {
        if (user.role === 'INSTRUCTOR') router.push('/instructor');
        else router.push('/');
      }, 1000);
    } catch (err: any) {
      setError(err.message || 'Mã OTP không đúng hoặc đã hết hạn.');
    } finally {
      setLoading(false);
    }
  };

  // 4. Resend OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setSuccessMessage('');
    setLoading(true);

    try {
      const msg = await resendOtp(email, 'REGISTRATION');
      setSuccessMessage(msg);
      setResendCooldown(60);
      setCountdown(300);
      setOtpDigits(['', '', '', '', '', '']);
      otpInputRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err.message || 'Không thể gửi lại mã OTP. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[90vh] flex items-center justify-center px-4 py-12 bg-gradient-to-b from-slate-50 via-white to-slate-100">
      <div className="w-full max-w-xl">
        <div className="bg-white border border-slate-200/90 rounded-3xl p-8 sm:p-10 shadow-2xl shadow-slate-200/60 relative overflow-hidden">
          {/* Top Border Glow */}
          <div
            className={`absolute top-0 left-0 right-0 h-2 bg-gradient-to-r ${currentRole.color}`}
          />

          {/* Header */}
          <div className="text-center mb-8">
            <div
              className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr ${currentRole.color} text-white mb-3 shadow-lg shadow-indigo-500/20`}
            >
              <CurrentIcon className="w-7 h-7" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Tạo Tài Khoản Smart LMS
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Phân quyền thông minh & Kích hoạt qua OTP Gmail SMTP
            </p>
          </div>

          {/* Feedback Messages */}
          {error && (
            <div className="mb-5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2.5 animate-shake">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-500" />
              <div className="leading-snug">{error}</div>
            </div>
          )}

          {successMessage && (
            <div className="mb-5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600" />
              <div className="leading-snug">{successMessage}</div>
            </div>
          )}

          {/* STEP 1: REGISTRATION FORM */}
          {step === 'FORM' && (
            <form onSubmit={handleFormSubmit} className="space-y-4">
              {/* Role Selection Cards (STUDENT & INSTRUCTOR only) */}
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                  Chọn Vai Trò Đăng Ký:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['STUDENT', 'INSTRUCTOR'] as ('STUDENT' | 'INSTRUCTOR')[]).map((role) => {
                    const info = roleConfig[role];
                    const Icon = info.icon;
                    const isSelected = selectedRole === role;
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => {
                          setSelectedRole(role);
                          setError('');
                        }}
                        className={`p-4 rounded-2xl border text-left transition-all duration-200 flex flex-col justify-between ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/50 shadow-md ring-2 ring-indigo-500/20'
                            : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2.5">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                              isSelected
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          {isSelected && (
                            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 ring-4 ring-indigo-100" />
                          )}
                        </div>
                        <div>
                          <div className="font-extrabold text-sm text-slate-900">
                            {info.displayName}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-relaxed mt-1">
                            {info.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Note regarding Instructor approval */}
                {selectedRole === 'INSTRUCTOR' && (
                  <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <strong>Lưu ý:</strong> Sau khi đăng ký và xác thực OTP, tài khoản Giảng viên sẽ được gửi yêu cầu tới <strong>Ban Quản Trị (Admin)</strong>. Khi Admin phê duyệt trong bảng quản lý, bạn sẽ có toàn quyền tạo khóa học và đề thi.
                    </div>
                  </div>
                )}
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Họ và Tên
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all text-slate-800"
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Địa Chỉ Email (Nhận mã OTP kích hoạt)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all text-slate-800"
                  />
                </div>
              </div>

              {/* Passwords */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Mật Khẩu Phức Tạp
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Ít nhất 8 ký tự..."
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Xác Nhận Mật Khẩu
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu..."
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Live Password Strength Checklist */}
              {password.length > 0 && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
                  <div className="font-extrabold text-[11px] text-slate-600 uppercase tracking-wider mb-1">
                    Tiêu chuẩn mật khẩu an toàn:
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div
                      className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                        hasMinLength ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {hasMinLength ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-slate-300" />
                      )}
                      Tối thiểu 8 ký tự
                    </div>
                    <div
                      className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                        hasLowerAndUpper ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {hasLowerAndUpper ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-slate-300" />
                      )}
                      Chữ hoa (A-Z) & thường (a-z)
                    </div>
                    <div
                      className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                        hasNumber ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {hasNumber ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-slate-300" />
                      )}
                      Chữ số (0-9)
                    </div>
                    <div
                      className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                        hasSpecialChar ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {hasSpecialChar ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-slate-300" />
                      )}
                      Ký tự đặc biệt (!@#$%...)
                    </div>
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className={`w-full mt-3 py-3.5 px-4 bg-gradient-to-r ${currentRole.color} hover:opacity-95 text-white font-black rounded-xl shadow-lg shadow-indigo-500/20 transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50`}
              >
                <UserPlus className="w-4 h-4" />
                {loading
                  ? 'Đang kiểm tra & gửi mã OTP...'
                  : `Tạo Tài Khoản ${currentRole.displayName}`}
              </button>
            </form>
          )}

          {/* STEP 2: OTP VERIFICATION */}
          {step === 'OTP' && (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 text-center">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 mb-2">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-extrabold text-indigo-950">
                  Xác Thực Email Kích Hoạt Tài Khoản
                </h3>
                <p className="text-xs text-indigo-700 mt-1">
                  Mã xác thực OTP gồm 6 chữ số đã được gửi đến:{' '}
                  <strong className="underline">{maskEmail(email)}</strong>
                </p>
                <div className="mt-2.5 flex items-center justify-center gap-1.5 text-xs font-bold text-amber-700">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  Mã OTP hết hạn sau:{' '}
                  <span
                    className={`font-mono ${
                      countdown < 60 ? 'text-red-600 font-extrabold' : 'text-slate-800'
                    }`}
                  >
                    {formatTime(countdown)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-center text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-3">
                  Nhập mã OTP 6 chữ số:
                </label>
                <div className="flex justify-center items-center gap-2 sm:gap-3">
                  {otpDigits.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        otpInputRefs.current[index] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={digit}
                      onChange={(e) => handleOtpChange(index, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(index, e)}
                      className="w-11 h-13 sm:w-12 sm:h-14 text-center text-xl sm:text-2xl font-black font-mono bg-slate-50 border-2 border-slate-200 rounded-xl focus:bg-white focus:border-indigo-600 focus:outline-none focus:ring-4 focus:ring-indigo-500/15 transition-all text-slate-900"
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => submitOtp()}
                disabled={loading || countdown <= 0}
                className={`w-full py-3 px-4 bg-gradient-to-r ${currentRole.color} hover:opacity-95 text-white font-extrabold rounded-xl shadow-lg shadow-indigo-500/25 transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {loading ? 'Đang xác thực mã...' : 'Kích Hoạt Tài Khoản Ngay'}
              </button>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setStep('FORM');
                    setError('');
                    setSuccessMessage('');
                    setOtpDigits(['', '', '', '', '', '']);
                  }}
                  className="text-slate-500 hover:text-slate-800 font-semibold flex items-center gap-1 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Chỉnh sửa thông tin
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || loading}
                  className="text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1 disabled:text-slate-400 transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                  />
                  {resendCooldown > 0
                    ? `Gửi lại sau ${resendCooldown}s`
                    : 'Gửi lại mã OTP'}
                </button>
              </div>
            </div>
          )}

          {/* Footer note for Admin */}
          <div className="mt-8 pt-4 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-500">
              Bạn cần tài khoản Quản trị viên?{' '}
              <span className="font-semibold text-slate-700">
                Tài khoản Admin do Ban Quản Trị tạo và phân quyền trực tiếp trong hệ thống.
              </span>
            </p>
          </div>

          {/* Link to login */}
          <p className="text-center text-xs text-slate-500 mt-4">
            Đã có tài khoản?{' '}
            <Link
              href="/login"
              className="font-extrabold text-indigo-600 hover:underline"
            >
              Đăng nhập ngay
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
