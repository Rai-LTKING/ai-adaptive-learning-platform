'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import {
  GraduationCap,
  Briefcase,
  ShieldCheck,
  LogIn,
  Mail,
  Lock,
  ArrowLeft,
  RefreshCw,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Clock,
  KeyRound,
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { login, verifyOtp, resendOtp, quickLogin } = useAuth();

  // Role Tab State
  const [selectedRole, setSelectedRole] = useState<Role>('STUDENT');

  // Step State: 'CREDENTIALS' | 'OTP'
  const [step, setStep] = useState<'CREDENTIALS' | 'OTP'>('CREDENTIALS');

  // Form Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tempToken, setTempToken] = useState<string | undefined>();

  // OTP 6-digit inputs
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Timer & Cooldown State
  const [countdown, setCountdown] = useState<number>(300); // 5 phút = 300 giây
  const [resendCooldown, setResendCooldown] = useState<number>(60);

  // Status State
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // 5-minute OTP countdown timer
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

  // Role Configuration Details
  const roleConfig = {
    STUDENT: {
      title: 'Sinh Viên',
      badge: 'Student Portal',
      description: 'Truy cập lộ trình học tập cá nhân hóa, bài giảng thông minh và phòng thi trắc nghiệm AI.',
      color: 'from-blue-600 to-indigo-600',
      activeBorder: 'border-blue-500 bg-blue-50/50 text-blue-700',
      icon: GraduationCap,
      pillColor: 'bg-blue-100 text-blue-800 border-blue-200',
    },
    INSTRUCTOR: {
      title: 'Giảng Viên',
      badge: 'Instructor Studio',
      description: 'Quản lý khóa học, soạn thảo ngân hàng đề thi & theo dõi tiến độ sinh viên toàn diện.',
      color: 'from-emerald-600 to-teal-600',
      activeBorder: 'border-emerald-500 bg-emerald-50/50 text-emerald-700',
      icon: Briefcase,
      pillColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    },
    ADMIN: {
      title: 'Quản Trị Viên',
      badge: 'Admin Console',
      description: 'Toàn quyền kiểm soát tài khoản người dùng, phân quyền RBAC và giám sát bảo mật hệ thống.',
      color: 'from-purple-600 to-pink-600',
      activeBorder: 'border-purple-500 bg-purple-50/50 text-purple-700',
      icon: ShieldCheck,
      pillColor: 'bg-purple-100 text-purple-800 border-purple-200',
    },
  };

  const currentRoleInfo = roleConfig[selectedRole];
  const RoleIcon = currentRoleInfo.icon;

  // Format seconds to mm:ss
  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Mask email for display: le***@gmail.com
  const maskEmail = (str: string) => {
    const parts = str.split('@');
    if (parts.length < 2) return str;
    const name = parts[0];
    const visible = name.slice(0, 2);
    return `${visible}***@${parts[1]}`;
  };

  // 1. Handle Submit Step 1 (Email + Password)
  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    setLoading(true);

    try {
      const res = await login(email, password, selectedRole);

      if (res.requireOtp) {
        setTempToken(res.tempToken);
        setStep('OTP');
        setCountdown(300); // 5 phút
        setResendCooldown(60);
        setSuccessMessage(res.message || 'Mã OTP 2FA đã được gửi về email của bạn.');
        setTimeout(() => {
          otpInputRefs.current[0]?.focus();
        }, 200);
      } else {
        // Logged in directly
        redirectToDashboard(selectedRole);
      }
    } catch (err: any) {
      setError(err.message || 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Handle OTP 6-Digit Inputs
  const handleOtpChange = (index: number, value: string) => {
    // Only accept numeric
    const cleanVal = value.replace(/\D/g, '');

    if (cleanVal.length > 1) {
      // Pasted multi-digit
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

    // Auto move to next input
    if (cleanVal && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    // Auto submit when all 6 digits entered
    if (newDigits.every((d) => d !== '')) {
      submitOtp(newDigits.join(''));
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  // 3. Submit OTP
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
        purpose: 'LOGIN',
        tempToken,
      });

      setSuccessMessage('Xác thực OTP thành công! Đang chuyển hướng...');
      setTimeout(() => {
        redirectToDashboard(user.role);
      }, 700);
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
      const msg = await resendOtp(email, 'LOGIN');
      setSuccessMessage(msg);
      setResendCooldown(60);
      setCountdown(300);
      setOtpDigits(['', '', '', '', '', '']);
      otpInputRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err.message || 'Không thể gửi lại mã OTP. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  // 5. Quick Demo Login
  const handleQuickDemo = async (role: Role) => {
    setError('');
    setSuccessMessage('');
    setLoading(true);
    try {
      const user = await quickLogin(role);
      redirectToDashboard(user.role);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const redirectToDashboard = (role: Role) => {
    if (role === 'ADMIN') router.push('/admin');
    else if (role === 'INSTRUCTOR') router.push('/instructor');
    else router.push('/');
  };

  return (
    <div className="min-h-[90vh] flex items-center justify-center px-4 py-12 bg-gradient-to-b from-slate-50 via-white to-slate-100">
      <div className="w-full max-w-lg">
        {/* Main Card */}
        <div className="bg-white border border-slate-200/90 rounded-3xl p-8 sm:p-10 shadow-2xl shadow-slate-200/60 backdrop-blur-sm relative overflow-hidden">
          {/* Top Decorative Glow */}
          <div
            className={`absolute top-0 left-0 right-0 h-2 bg-gradient-to-r ${currentRoleInfo.color}`}
          />

          {/* Header */}
          <div className="text-center mb-8">
            <div
              className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr ${currentRoleInfo.color} text-white mb-3 shadow-lg shadow-indigo-500/20`}
            >
              <RoleIcon className="w-7 h-7" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Đăng Nhập Smart LMS
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Bảo mật 2 lớp OTP qua Email Gmail SMTP
            </p>
          </div>

          {/* Role Tabs Selection (STUDENT | INSTRUCTOR | ADMIN) */}
          {step === 'CREDENTIALS' && (
            <div className="mb-6">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                Chọn Vai Trò Đăng Nhập:
              </label>
              <div className="grid grid-cols-3 gap-2 p-1.5 bg-slate-100/80 rounded-2xl border border-slate-200">
                {(['STUDENT', 'INSTRUCTOR', 'ADMIN'] as Role[]).map((role) => {
                  const info = roleConfig[role];
                  const Icon = info.icon;
                  const isActive = selectedRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        setSelectedRole(role);
                        setError('');
                      }}
                      className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl text-xs font-bold transition-all duration-200 ${
                        isActive
                          ? 'bg-white shadow-md text-slate-900 border border-slate-200 scale-[1.02]'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-white/50'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 mb-1 ${
                          isActive
                            ? role === 'ADMIN'
                              ? 'text-purple-600'
                              : role === 'INSTRUCTOR'
                              ? 'text-emerald-600'
                              : 'text-blue-600'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>{info.title}</span>
                    </button>
                  );
                })}
              </div>

              {/* Role Info Banner */}
              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
                <span
                  className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide ${currentRoleInfo.pillColor}`}
                >
                  {currentRoleInfo.badge}
                </span>
                <p className="flex-1 text-[11px] leading-relaxed text-slate-600">
                  {currentRoleInfo.description}
                </p>
              </div>
            </div>
          )}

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

          {/* STEP 1: CREDENTIALS (Email & Password) */}
          {step === 'CREDENTIALS' && (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email Đăng Nhập
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ví dụ: student@lms.edu.vn"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mật Khẩu
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all text-slate-800"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className={`w-full mt-2 py-3 px-4 bg-gradient-to-r ${currentRoleInfo.color} hover:opacity-95 text-white font-extrabold rounded-xl shadow-lg shadow-indigo-500/20 transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50`}
              >
                <LogIn className="w-4 h-4" />
                {loading ? 'Đang kiểm tra & gửi mã OTP...' : `Tiếp Tục Đăng Nhập ${currentRoleInfo.title}`}
              </button>
            </form>
          )}

          {/* STEP 2: OTP 2FA VERIFICATION */}
          {step === 'OTP' && (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 text-center">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 mb-2">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-extrabold text-indigo-950">
                  Xác Thực Bảo Mật 2 Lớp (2FA)
                </h3>
                <p className="text-xs text-indigo-700 mt-1">
                  Mã OTP 6 số đã được gửi đến:{' '}
                  <strong className="underline">{maskEmail(email)}</strong>
                </p>
                <div className="mt-2.5 flex items-center justify-center gap-1.5 text-xs font-bold text-amber-700">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  Hết hạn sau:{' '}
                  <span
                    className={`font-mono ${
                      countdown < 60 ? 'text-red-600 font-extrabold' : 'text-slate-800'
                    }`}
                  >
                    {formatTime(countdown)}
                  </span>
                </div>
              </div>

              {/* 6 Digit Inputs */}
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

              {/* Submit OTP Button */}
              <button
                type="button"
                onClick={() => submitOtp()}
                disabled={loading || countdown <= 0}
                className={`w-full py-3 px-4 bg-gradient-to-r ${currentRoleInfo.color} hover:opacity-95 text-white font-extrabold rounded-xl shadow-lg shadow-indigo-500/25 transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {loading ? 'Đang xác thực mã OTP...' : 'Xác Nhận & Đăng Nhập'}
              </button>

              {/* Back to Step 1 & Resend actions */}
              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setStep('CREDENTIALS');
                    setError('');
                    setSuccessMessage('');
                    setOtpDigits(['', '', '', '', '', '']);
                  }}
                  className="text-slate-500 hover:text-slate-800 font-semibold flex items-center gap-1 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Quay lại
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

          {/* Quick Demo Section for Defense / Presentation */}
          <div className="mt-8 pt-6 border-t border-slate-200/80">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Đăng nhập thử nghiệm nhanh (Demo 1-Click):
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleQuickDemo('STUDENT')}
                className="px-2.5 py-2 text-[11px] font-bold bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-400 text-slate-700 hover:text-blue-700 rounded-xl transition-all shadow-sm"
              >
                👨‍🎓 Sinh viên
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('INSTRUCTOR')}
                className="px-2.5 py-2 text-[11px] font-bold bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-400 text-slate-700 hover:text-emerald-700 rounded-xl transition-all shadow-sm"
              >
                👨‍🏫 Giảng viên
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('ADMIN')}
                className="px-2.5 py-2 text-[11px] font-bold bg-slate-50 hover:bg-purple-50 border border-slate-200 hover:border-purple-400 text-slate-700 hover:text-purple-700 rounded-xl transition-all shadow-sm"
              >
                🛡️ Quản trị viên
              </button>
            </div>
          </div>

          {/* Footer link to Register */}
          <p className="text-center text-xs text-slate-500 mt-6">
            Chưa có tài khoản?{' '}
            <Link
              href="/register"
              className="font-extrabold text-indigo-600 hover:underline"
            >
              Đăng ký tài khoản mới
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
