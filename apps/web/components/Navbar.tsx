'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../lib/auth-context';
import { BookOpen, Bot, User, LogOut, ShieldCheck, GraduationCap, LayoutDashboard, Users, MessageSquare } from 'lucide-react';
import NotificationBell from './NotificationBell';

export default function Navbar() {
  const pathname = usePathname();
  const { user, logout, isLoading } = useAuth();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isActive = (path: string) => {
    if (path === '/') return pathname === '/';
    return pathname.startsWith(path);
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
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
        <nav className="hidden md:flex items-center gap-1.5 text-sm font-medium">
          <Link
            href="/"
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all ${
              pathname === '/'
                ? 'text-brand-700 bg-brand-50 font-bold shadow-sm border border-brand-200/70'
                : 'text-slate-600 hover:text-brand-600 hover:bg-slate-50'
            }`}
          >
            <BookOpen className={`w-4 h-4 ${pathname === '/' ? 'text-brand-600' : 'text-slate-400'}`} />
            <span>Khám phá</span>
          </Link>

          {user?.role === 'STUDENT' && (
            <Link
              href="/student"
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all ${
                isActive('/student')
                  ? 'text-blue-700 bg-blue-50 font-bold shadow-sm border border-blue-200/70'
                  : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50'
              }`}
            >
              <GraduationCap className={`w-4 h-4 ${isActive('/student') ? 'text-blue-600' : 'text-slate-400'}`} />
              <span>Bảng Học Tập</span>
            </Link>
          )}

          {(user?.role === 'STUDENT' || user?.role === 'INSTRUCTOR') && (
            <Link
              href="/assistant"
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all ${
                isActive('/assistant')
                  ? 'text-violet-700 bg-violet-50 font-bold shadow-sm border border-violet-200/70'
                  : 'text-slate-600 hover:text-violet-600 hover:bg-slate-50'
              }`}
            >
              <Bot className={`w-4 h-4 ${isActive('/assistant') ? 'text-violet-600' : 'text-slate-400'}`} />
              <span>Trợ lý AI</span>
            </Link>
          )}

          {user?.role === 'INSTRUCTOR' && (
            <Link
              href="/instructor"
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all ${
                isActive('/instructor')
                  ? 'text-emerald-700 bg-emerald-50 font-bold shadow-sm border border-emerald-200/70'
                  : 'text-slate-600 hover:text-emerald-600 hover:bg-slate-50'
              }`}
            >
              <LayoutDashboard className={`w-4 h-4 ${isActive('/instructor') ? 'text-emerald-600' : 'text-slate-400'}`} />
              <span>Không gian Giảng viên</span>
            </Link>
          )}

          {user?.role === 'ADMIN' && (
            <>
              <Link
                href="/admin"
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all ${
                  isActive('/admin')
                    ? 'text-purple-700 bg-purple-50 font-bold shadow-sm border border-purple-200/70'
                    : 'text-slate-600 hover:text-purple-600 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className={`w-4 h-4 ${isActive('/admin') ? 'text-purple-600' : 'text-slate-400'}`} />
                <span>Quản Trị Hệ Thống</span>
              </Link>
              <Link
                href="/instructor"
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all ${
                  isActive('/instructor')
                    ? 'text-emerald-700 bg-emerald-50 font-bold shadow-sm border border-emerald-200/70'
                    : 'text-slate-600 hover:text-emerald-600 hover:bg-slate-50'
                }`}
              >
                <LayoutDashboard className={`w-4 h-4 ${isActive('/instructor') ? 'text-emerald-600' : 'text-slate-400'}`} />
                <span>Quản lý Đào tạo</span>
              </Link>
            </>
          )}

          {user && (
            <Link
              href="/workspaces"
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-all ${
                isActive('/workspaces')
                  ? 'text-indigo-700 bg-indigo-50 font-bold shadow-sm border border-indigo-200/70'
                  : 'text-slate-600 hover:text-indigo-600 hover:bg-slate-50'
              }`}
            >
              <Users className={`w-4 h-4 ${isActive('/workspaces') ? 'text-indigo-600' : 'text-slate-400'}`} />
              <span>Không Gian Học Tập</span>
            </Link>
          )}
        </nav>

        {/* User Auth Section */}
        <div className="flex items-center gap-2 sm:gap-3">
          {!isLoading && user ? (
            <div className="flex items-center gap-1 sm:gap-2 pl-2 border-l border-slate-200">
              {/* Message Icon Button */}
              <Link
                href="/messages"
                className={`relative p-2 rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-brand-500/30 flex items-center justify-center ${
                  isActive('/messages')
                    ? 'text-brand-600 bg-brand-50 shadow-sm'
                    : 'text-slate-600 hover:text-brand-600 hover:bg-slate-100'
                }`}
                title="Đoạn chat & Tin nhắn"
              >
                <MessageSquare className="w-5 h-5" />
              </Link>

              {/* Notification Bell */}
              <NotificationBell />

              {/* Profile Badge Link */}
              <Link
                href="/profile"
                className={`flex items-center gap-2.5 p-1 rounded-2xl hover:bg-slate-100 transition-all group ${
                  isActive('/profile') ? 'bg-slate-100 ring-1 ring-slate-200' : ''
                }`}
                title="Hồ sơ cá nhân"
              >
                <img
                  src={user.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.full_name)}`}
                  alt={user.full_name}
                  className="w-9 h-9 rounded-full ring-2 ring-brand-500/30 object-cover group-hover:scale-105 transition-transform"
                />
                <div className="hidden sm:block text-left pr-1.5">
                  <p className="text-xs font-semibold text-slate-800 leading-tight group-hover:text-brand-600 transition-colors">
                    {user.full_name}
                  </p>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span
                      className={`inline-block text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.2 rounded border ${
                        user.role === 'ADMIN'
                          ? 'bg-purple-100 text-purple-800 border-purple-200'
                          : user.role === 'INSTRUCTOR'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-blue-100 text-blue-800 border-blue-200'
                      }`}
                    >
                      {user.role}
                    </span>
                    {user.student_code && (
                      <span className="text-[10px] font-mono text-slate-500">
                        {user.student_code}
                      </span>
                    )}
                  </div>
                </div>
              </Link>

              <button
                onClick={() => setShowLogoutModal(true)}
                title="Đăng xuất"
                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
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

    {/* Logout Confirmation Dialog Modal (Rendered to body for perfect screen centering) */}
    {mounted && showLogoutModal && createPortal(
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
        <div className="bg-white rounded-3xl max-w-sm w-full p-6 sm:p-7 shadow-2xl border border-slate-100 text-center animate-in zoom-in-95 duration-150">
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-red-50/50">
            <LogOut className="w-7 h-7" />
          </div>

          <h3 className="text-lg font-extrabold text-slate-900 mb-2">
            Xác nhận đăng xuất
          </h3>
          <p className="text-sm text-slate-500 mb-6 leading-relaxed">
            Bạn có chắc chắn muốn đăng xuất khỏi tài khoản trên hệ thống <strong>Smart LMS</strong> không?
          </p>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setShowLogoutModal(false)}
              className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold rounded-xl transition-colors"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLogoutModal(false);
                logout();
              }}
              className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-xl shadow-md shadow-red-500/20 transition-all hover:shadow-lg"
            >
              Đăng xuất
            </button>
          </div>
        </div>
      </div>,
      document.body
    )}
  </>
  );
}
