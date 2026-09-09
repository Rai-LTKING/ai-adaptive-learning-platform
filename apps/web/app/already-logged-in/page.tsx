'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { ShieldCheck, AlertCircle, ArrowRight, LogOut, GraduationCap } from 'lucide-react';

export default function AlreadyLoggedInPage() {
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();

  useEffect(() => {
    // Nếu chưa đăng nhập, tự động chuyển về trang đăng nhập
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [isLoading, user, router]);

  if (isLoading || !user) {
    return (
      <div className="min-h-[85vh] flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-3 border-brand-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const handleContinueSession = () => {
    if (user.role === 'ADMIN') {
      router.push('/admin');
    } else if (user.role === 'INSTRUCTOR') {
      router.push('/instructor');
    } else {
      router.push('/student');
    }
  };

  const handleLogoutAndSwitch = () => {
    logout(false);
    router.replace('/login');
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
            Smart LMS
          </h1>
          <p className="text-sm text-slate-500 mt-2 font-medium">
            Nền tảng đào tạo thích ứng & phân tích học tập AI thông minh
          </p>
        </div>

        {/* Warning Card */}
        <div className="bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-slate-200/80 relative overflow-hidden space-y-5 animate-in fade-in zoom-in-95">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-500 via-brand-600 to-indigo-600" />

          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 mx-auto flex items-center justify-center">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-black text-slate-900">Tài Khoản Đang Đăng Nhập</h2>
            <p className="text-xs text-slate-500">
              Hệ thống nhận diện bạn đã có phiên đăng nhập hoạt động với thông tin sau:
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
              onClick={handleContinueSession}
              className="w-full py-3 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              Tiếp tục phiên với tài khoản này
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleLogoutAndSwitch}
              className="w-full py-3 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Đăng xuất tài khoản này để đăng nhập tài khoản khác
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
