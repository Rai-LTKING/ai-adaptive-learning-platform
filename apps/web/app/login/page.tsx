'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import { roleHome, safeNextPath } from '../../components/AuthGate';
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
  // Đăng nhập xong, đang chuyển sang trang của vai trò (nút đổi chữ để không trông như vẫn đang xác thực).
  const [redirecting, setRedirecting] = useState(false);

  // Tải trước trang chính của 3 vai trò để bấm đăng nhập xong là chuyển ngay, không phải đợi tải trang.
  React.useEffect(() => {
    for (const path of ['/admin', '/instructor', '/student']) router.prefetch(path);
  }, [router]);

  // Check if already authenticated -> redirect to dedicated /already-logged-in page
  React.useEffect(() => {
    if (!authLoading && user && !loading) {
      router.replace('/already-logged-in');
    }
  }, [authLoading, user, loading, router]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (user) {
      router.replace('/already-logged-in');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoading(true);

    const identifier = loginMode === 'EMAIL' ? email.trim() : studentCode.trim();

    if (!identifier) {
      setError(loginMode === 'EMAIL' ? 'Vui lòng nhập địa chỉ Email/Gmail.' : 'Vui lòng nhập Mã sinh viên hoặc Mã giảng viên.');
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
        router.replace('/first-login-setup');
        return;
      }

      // Đăng nhập thành công -> Điều hướng ngay lập tức dựa trên Role do Backend trả về
      const role = res.role || res.user?.role;
      setRedirecting(true);
      // Bị AuthGate đẩy về đây từ một trang cụ thể → quay lại đúng trang đó.
      const next = safeNextPath(new URLSearchParams(window.location.search).get('next'));
      router.replace(next ?? roleHome(role));
    } catch (err: any) {
      setError(err.message || 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.');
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
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Đăng nhập Smart LMS
          </h1>
          <p className="text-sm text-slate-500 mt-2 font-medium">
            Nền tảng đào tạo thích ứng & phân tích học tập AI thông minh
          </p>
        </div>

        {/* Main Card */}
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
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-ui ${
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
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-ui ${
                loginMode === 'STUDENT_ID'
                  ? 'bg-white text-slate-900 shadow-md shadow-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <IdCard className="w-4 h-4 text-indigo-600" />
              Mã SV / Mã GV
            </button>
          </div>

          {/* Alert Messages */}
          {error && (
            <div className="mb-6 p-4 rounded-2xl bg-red-50/90 border border-red-200 text-red-700 text-xs sm:text-sm font-medium flex items-start gap-3 animate-fade-in duration-200">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-medium flex items-start gap-3 animate-fade-in duration-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="flex-1">{successMsg}</div>
            </div>
          )}

          {/* Login Form */}
          <form noValidate onSubmit={handleLoginSubmit} className="space-y-4">
            {loginMode === 'EMAIL' ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Nhập địa chỉ Email / Gmail"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-ui"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Mã sinh viên / mã giảng viên
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <IdCard className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    placeholder="Nhập mã sinh viên hoặc mã giảng viên"
                    className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-ui font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-700">
                  Mật khẩu
                </label>
                <Link
                  href="/forgot-password"
                  className="inline-flex min-h-[32px] items-center px-1 text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline transition-colors"
                >
                  Quên mật khẩu?
                </Link>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mật khẩu"
                  className="w-full pl-10 pr-11 py-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-ui"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-500 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 bg-gradient-to-r from-brand-600 via-indigo-600 to-indigo-700 hover:from-brand-700 hover:to-indigo-800 text-white font-bold rounded-xl text-sm shadow-lg shadow-brand-500/25 transition-ui flex items-center justify-center gap-2 group disabled:opacity-60"
            >
              {loading ? (
                <span>{redirecting ? 'Đăng nhập thành công, đang mở trang…' : 'Đang xác thực thông tin...'}</span>
              ) : (
                <>
                  <span>Đăng nhập</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer Note */}
        <p className="text-center text-xs text-slate-500 mt-6 font-medium">
          Chưa có tài khoản?{' '}
          <Link href="/register" className="inline-flex min-h-[32px] items-center px-1 font-bold text-brand-600 hover:text-brand-700 hover:underline">
            Đăng ký học viên mới
          </Link>
        </p>
      </div>
    </div>
  );
}
