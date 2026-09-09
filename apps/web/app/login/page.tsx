'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import {
  LogIn,
  Mail,
  Lock,
  Eye,
  EyeOff,
  GraduationCap,
  Sparkles,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  IdCard,
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { login, user, isLoading: authLoading, logout } = useAuth();

  // Login Mode: 'EMAIL' | 'STUDENT_ID'
  const [loginMode, setLoginMode] = useState<'EMAIL' | 'STUDENT_ID'>('EMAIL');

  // Input fields
  const [email, setEmail] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Status & loading
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (user) {
      setError('Bạn đang đăng nhập. Vui lòng đăng xuất tài khoản hiện tại trước khi đăng nhập tài khoản khác.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoading(true);

    const identifier = loginMode === 'EMAIL' ? email.trim() : studentCode.trim();

    if (!identifier) {
      setError(loginMode === 'EMAIL' ? 'Vui lòng nhập địa chỉ Email/Gmail.' : 'Vui lòng nhập Mã số học viên.');
      setLoading(false);
      return;
    }

    if (!password) {
      setError('Vui lòng nhập mật khẩu.');
      setLoading(false);
      return;
    }

    try {
      const res = await login(identifier, password);

      // Nếu cần First Login Setup (ví dụ Sinh viên đăng nhập lần đầu với mật khẩu mặc định 123456789)
      if (res.requireFirstLoginSetup) {
        setSuccessMsg('Phát hiện đăng nhập lần đầu! Đang chuyển đến trang Thiết lập tài khoản...');
        setTimeout(() => {
          router.push('/first-login-setup');
        }, 800);
        return;
      }

      // Đăng nhập thành công -> Điều hướng tự động dựa trên Role do Backend trả về
      const role = res.role || res.user?.role;
      setSuccessMsg(`Đăng nhập thành công với vai trò ${role}! Đang chuyển hướng...`);

      setTimeout(() => {
        if (role === 'ADMIN') {
          router.push('/admin');
        } else if (role === 'INSTRUCTOR') {
          router.push('/instructor');
        } else {
          router.push('/student');
        }
      }, 700);
    } catch (err: any) {
      setError(err.message || 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[92vh] flex items-center justify-center px-4 py-12 bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100">
      <div className="w-full max-w-md">
        {/* Top Brand Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-brand-600 via-indigo-600 to-indigo-700 text-white shadow-xl shadow-brand-500/25 mb-4">
            <GraduationCap className="w-9 h-9" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Đăng Nhập Smart LMS
          </h1>
          <p className="text-sm text-slate-500 mt-2 font-medium">
            Nền tảng đào tạo thích ứng & phân tích học tập AI thông minh
          </p>
        </div>

        {/* If user is already authenticated -> Show blocking card */}
        {!authLoading && user ? (
          <div className="bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-slate-200/80 relative overflow-hidden space-y-5 animate-in fade-in zoom-in-95">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-500 via-brand-600 to-indigo-600" />

            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 mx-auto flex items-center justify-center">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-black text-slate-900">Tài Khoản Đang Đăng Nhập</h2>
              <p className="text-xs text-slate-500">
                Hệ thống nhận diện bạn đã đăng nhập với thông tin sau:
              </p>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
              <div className="text-sm font-black text-slate-900">{user.full_name}</div>
              <div className="text-xs text-slate-600 font-mono">
                {user.email || user.student?.student_code || user.student_code}
              </div>
              <div className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-brand-50 text-brand-700 border border-brand-200">
                Vai trò: {user.role === 'ADMIN' ? 'Quản trị viên' : user.role === 'INSTRUCTOR' ? 'Giảng viên' : 'Sinh viên'}
              </div>
            </div>

            <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Để bảo vệ phiên làm việc và bảo mật tài khoản, bạn không thể đăng nhập tài khoản khác khi chưa đăng xuất tài khoản hiện tại.
              </span>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (user.role === 'ADMIN') router.push('/admin');
                  else if (user.role === 'INSTRUCTOR') router.push('/instructor');
                  else router.push('/student');
                }}
                className="w-full py-3 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Tiếp tục phiên với tài khoản này
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  logout(false);
                  setError('');
                  setSuccessMsg('Đã đăng xuất tài khoản hiện tại. Bạn có thể đăng nhập tài khoản mới.');
                }}
                className="w-full py-3 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Đăng xuất tài khoản này để đăng nhập tài khoản khác
              </button>
            </div>
          </div>
        ) : (
          /* Main Card */
          <div className="bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-slate-200/80 relative overflow-hidden">
            {/* Top Decorative bar */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-brand-600 via-indigo-600 to-purple-600" />

          {/* Mode Switch Tabs (Email vs Mã số sinh viên - NO ROLE SELECTOR) */}
          <div className="grid grid-cols-2 p-1.5 bg-slate-100 rounded-2xl mb-6">
            <button
              type="button"
              onClick={() => {
                setLoginMode('EMAIL');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                loginMode === 'EMAIL'
                  ? 'bg-white text-slate-900 shadow-md shadow-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-4 h-4 text-brand-600" />
              Email / Gmail
            </button>

            <button
              type="button"
              onClick={() => {
                setLoginMode('STUDENT_ID');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                loginMode === 'STUDENT_ID'
                  ? 'bg-white text-slate-900 shadow-md shadow-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <IdCard className="w-4 h-4 text-indigo-600" />
              Mã Số Học Viên
            </button>
          </div>

          {/* Mode Description Note */}
          <div className="mb-6 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-600 shrink-0" />
            <span>
              {loginMode === 'EMAIL'
                ? 'Dành cho Quản trị viên, Giảng viên và Học viên đã có email.'
                : 'Dành riêng cho Sinh viên/Học viên đăng nhập bằng mã số trường cấp.'}
            </span>
          </div>

          {/* Alert Messages */}
          {error && (
            <div className="mb-6 p-4 rounded-2xl bg-red-50/90 border border-red-200 text-red-700 text-xs sm:text-sm font-medium flex items-start gap-3 animate-in fade-in duration-200">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-medium flex items-start gap-3 animate-in fade-in duration-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="flex-1">{successMsg}</div>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            {loginMode === 'EMAIL' ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Địa Chỉ Email / Gmail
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
                    placeholder="ví dụ: admin@lms.edu.vn hoặc sinhvien@lms.edu.vn"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Mã Số Học Viên (Student ID)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <IdCard className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    placeholder="Nhập mã số học viên, ví dụ: 22692271"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Mật Khẩu
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline transition-colors"
                >
                  Quên mật khẩu?
                </Link>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={loginMode === 'STUDENT_ID' ? 'Mật khẩu (mặc định ban đầu: 123456789)' : 'Nhập mật khẩu của bạn'}
                  className="w-full pl-10 pr-11 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 bg-gradient-to-r from-brand-600 via-indigo-600 to-indigo-700 hover:from-brand-700 hover:to-indigo-800 text-white font-bold rounded-xl text-sm shadow-lg shadow-brand-500/25 transition-all flex items-center justify-center gap-2 group disabled:opacity-60"
            >
              {loading ? (
                <span>Đang xác thực thông tin...</span>
              ) : (
                <>
                  <span>Đăng Nhập Ngay</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Credentials Card */}
          <div className="mt-8 pt-6 border-t border-slate-100">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Tài Khoản Mẫu Đánh Giá Đồ Án:
            </p>
            <div className="grid grid-cols-1 gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setLoginMode('EMAIL');
                  setEmail('admin@lms.edu.vn');
                  setPassword('Admin@123456');
                  setError('');
                }}
                className="text-left px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100/80 border border-purple-100 text-purple-900 flex items-center justify-between group transition-colors"
              >
                <span>
                  <strong className="font-bold">👑 Admin:</strong> admin@lms.edu.vn <span className="text-purple-600 font-mono text-[11px]">(Pass: Admin@123456)</span>
                </span>
                <span className="text-[10px] text-purple-600 font-semibold group-hover:underline">Điền mẫu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLoginMode('EMAIL');
                  setEmail('giangvien@lms.edu.vn');
                  setPassword('Giangvien@123456');
                  setError('');
                }}
                className="text-left px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-100 text-emerald-900 flex items-center justify-between group transition-colors"
              >
                <span>
                  <strong className="font-bold">👨‍🏫 Giảng viên:</strong> giangvien@lms.edu.vn <span className="text-emerald-600 font-mono text-[11px]">(Pass: Giangvien@123456)</span>
                </span>
                <span className="text-[10px] text-emerald-600 font-semibold group-hover:underline">Điền mẫu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLoginMode('STUDENT_ID');
                  setStudentCode('22692271');
                  setPassword('Sinhvien@123456');
                  setError('');
                }}
                className="text-left px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100/80 border border-blue-100 text-blue-900 flex items-center justify-between group transition-colors"
              >
                <span>
                  <strong className="font-bold">🎓 Sinh viên:</strong> Mã 22692271 <span className="text-blue-600 font-mono text-[11px]">(Pass: Sinhvien@123456)</span>
                </span>
                <span className="text-[10px] text-blue-600 font-semibold group-hover:underline">Điền mẫu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLoginMode('STUDENT_ID');
                  setStudentCode('22692272');
                  setPassword('123456789');
                  setError('');
                }}
                className="text-left px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100/80 border border-amber-100 text-amber-900 flex items-center justify-between group transition-colors"
              >
                <span>
                  <strong className="font-bold">⚡ First Login:</strong> Mã 22692272 <span className="text-amber-700 font-mono text-[11px]">(Pass: 123456789)</span>
                </span>
                <span className="text-[10px] text-amber-600 font-semibold group-hover:underline">Thử First Login</span>
              </button>
            </div>
          </div>
        </div>
        )}

        {/* Footer Note */}
        <p className="text-center text-xs text-slate-500 mt-6 font-medium">
          Chưa có tài khoản?{' '}
          <Link href="/register" className="font-bold text-brand-600 hover:text-brand-700 hover:underline">
            Đăng ký học viên mới
          </Link>
        </p>
      </div>
    </div>
  );
}
