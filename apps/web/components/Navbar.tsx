'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '../lib/auth-context';
import { BookOpen, User, LogOut, ShieldCheck, GraduationCap, LayoutDashboard, Sparkles } from 'lucide-react';

export default function Navbar() {
  const { user, logout, quickLogin, isLoading } = useAuth();

  return (
    <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-brand-500/20 group-hover:scale-105 transition-transform">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="font-extrabold text-xl tracking-tight bg-gradient-to-r from-brand-700 to-indigo-600 bg-clip-text text-transparent">
              Smart LMS
            </span>
            <span className="hidden sm:inline-block ml-2 px-2 py-0.5 text-[10px] font-semibold bg-brand-50 text-brand-700 rounded-full border border-brand-200">
              AI EdTech
            </span>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <Link href="/" className="hover:text-brand-600 transition-colors">
            Khóa học
          </Link>
          {user?.role === 'STUDENT' && (
            <Link href="/#my-learning" className="hover:text-brand-600 transition-colors">
              Khóa học của tôi
            </Link>
          )}
          {(user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN') && (
            <Link href="/instructor" className="flex items-center gap-1.5 hover:text-brand-600 transition-colors">
              <LayoutDashboard className="w-4 h-4 text-brand-600" />
              Quản lý Giảng viên
            </Link>
          )}
          {user?.role === 'ADMIN' && (
            <Link href="/admin" className="flex items-center gap-1.5 text-purple-700 hover:text-purple-900 font-bold transition-colors">
              <ShieldCheck className="w-4 h-4 text-purple-600" />
              Quản Trị Hệ Thống
            </Link>
          )}
        </nav>

        {/* User Auth Section */}
        <div className="flex items-center gap-3">
          {/* Quick Role Switcher */}
          <div className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-semibold border border-slate-200">
            <span className="px-2 text-slate-500 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-500" /> Vai trò:
            </span>
            <button
              onClick={() => quickLogin('STUDENT')}
              className={`px-2 py-1 rounded transition-colors ${
                user?.role === 'STUDENT' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sinh viên
            </button>
            <button
              onClick={() => quickLogin('INSTRUCTOR')}
              className={`px-2 py-1 rounded transition-colors ${
                user?.role === 'INSTRUCTOR' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Giảng viên
            </button>
            <button
              onClick={() => quickLogin('ADMIN')}
              className={`px-2 py-1 rounded transition-colors ${
                user?.role === 'ADMIN' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Admin
            </button>
          </div>

          {!isLoading && user ? (
            <div className="flex items-center gap-3 pl-2 border-l border-slate-200">
              <div className="flex items-center gap-2">
                <img
                  src={user.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.full_name)}`}
                  alt={user.full_name}
                  className="w-9 h-9 rounded-full ring-2 ring-brand-500/30 object-cover"
                />
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-slate-800 leading-tight">{user.full_name}</p>
                  <span
                    className={`inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                      user.role === 'ADMIN'
                        ? 'bg-purple-100 text-purple-800 border-purple-200'
                        : user.role === 'INSTRUCTOR'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        : 'bg-blue-100 text-blue-800 border-blue-200'
                    }`}
                  >
                    {user.role}
                  </span>
                </div>
              </div>

              <button
                onClick={logout}
                title="Đăng xuất"
                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="px-4 py-2 text-sm font-semibold text-slate-700 hover:text-brand-600 transition-colors"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg shadow-sm shadow-brand-500/20 transition-all hover:shadow-md"
              >
                Đăng ký
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
