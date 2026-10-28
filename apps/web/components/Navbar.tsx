'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../lib/auth-context';
import { BookOpen, Bot, ChevronDown, LogOut, ShieldCheck, GraduationCap, LayoutDashboard, Users, MessageSquare, Menu, UserRound, X, type LucideIcon } from 'lucide-react';
import NotificationBell from './NotificationBell';
import { useDialogA11y, useEscapeClose } from './ui/Overlay';

interface NavItem {
  href: string;
  label: string;
  /** Nhãn ngắn cho màn 768–1024px để thanh điều hướng không chen chúc. */
  short?: string;
  icon: LucideIcon;
  /** So khớp đúng đường dẫn (trang chủ) thay vì theo tiền tố. */
  exact?: boolean;
}

const ROLE_LABEL: Record<string, string> = { ADMIN: 'Quản trị viên', INSTRUCTOR: 'Giảng viên', STUDENT: 'Sinh viên' };
const ROLE_CHIP: Record<string, string> = {
  ADMIN: 'bg-violet-50 text-violet-700 border-violet-200',
  INSTRUCTOR: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  STUDENT: 'bg-blue-50 text-blue-700 border-blue-200',
};

function navItems(role: string | undefined, signedIn: boolean): NavItem[] {
  const items: NavItem[] = [{ href: '/', label: 'Khám phá', icon: BookOpen, exact: true }];
  if (role === 'STUDENT') items.push({ href: '/student', label: 'Bảng Học Tập', short: 'Học tập', icon: GraduationCap });
  if (role === 'STUDENT' || role === 'INSTRUCTOR') items.push({ href: '/assistant', label: 'Trợ lý AI', icon: Bot });
  if (role === 'INSTRUCTOR') items.push({ href: '/instructor', label: 'Không gian Giảng viên', short: 'Giảng dạy', icon: LayoutDashboard });
  if (role === 'ADMIN') {
    items.push({ href: '/admin', label: 'Quản Trị Hệ Thống', short: 'Quản trị', icon: ShieldCheck });
    items.push({ href: '/instructor', label: 'Quản lý Đào tạo', short: 'Đào tạo', icon: LayoutDashboard });
  }
  if (signedIn) items.push({ href: '/workspaces', label: 'Không Gian Học Tập', short: 'Nhóm học', icon: Users });
  return items;
}

/** Lối tắt trong menu tài khoản theo vai trò. */
function accountLinks(role: string | undefined): Pick<NavItem, 'href' | 'label' | 'icon'>[] {
  const links: Pick<NavItem, 'href' | 'label' | 'icon'>[] = [{ href: '/profile', label: 'Hồ sơ cá nhân', icon: UserRound }];
  if (role === 'STUDENT') links.push({ href: '/student', label: 'Bảng học tập', icon: GraduationCap });
  if (role === 'INSTRUCTOR' || role === 'ADMIN') links.push({ href: '/instructor', label: 'Quản lý đào tạo', icon: LayoutDashboard });
  if (role === 'ADMIN') links.push({ href: '/admin', label: 'Quản trị hệ thống', icon: ShieldCheck });
  links.push({ href: '/messages', label: 'Tin nhắn', icon: MessageSquare });
  return links;
}

export default function Navbar() {
  const pathname = usePathname();
  const { user, logout, isLoading } = useAuth();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  useEscapeClose(accountOpen, () => setAccountOpen(false));
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [accountOpen]);
  const [mounted, setMounted] = useState(false);
  const logoutPanelRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

    // Đổi trang thì đóng menu di động và menu tài khoản.
  useEffect(() => {
    setMenuOpen(false);
    setAccountOpen(false);
  }, [pathname]);

  useDialogA11y(showLogoutModal, () => setShowLogoutModal(false), logoutPanelRef);
  useDialogA11y(menuOpen, () => setMenuOpen(false), menuPanelRef);

  const isActive = (item: Pick<NavItem, 'href' | 'exact'>) => (item.exact ? pathname === item.href : pathname.startsWith(item.href));
  const items = navItems(user?.role, Boolean(user));

  return (
    <>
            <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
      <div aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-brand-500 via-violet-500 to-amber-400" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        {/* Logo */}
        <Link href="/" className="flex shrink-0 items-center gap-3 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-violet-500 flex items-center justify-center text-white shadow-glow-brand group-hover:scale-[1.04] transition-transform">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div className="whitespace-nowrap">
            <span className="font-bold text-xl tracking-tight bg-gradient-to-r from-brand-700 to-violet-600 bg-clip-text text-transparent">
              Smart LMS
            </span>
            <span className="hidden xl:inline-block ml-2 px-2 py-0.5 text-xs font-semibold bg-accent-soft text-accent-strong rounded-full border border-amber-200">
              AI EdTech
            </span>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav aria-label="Điều hướng chính" className="hidden md:flex min-w-0 items-center gap-1 text-sm font-medium">
          {items.map((item) => {
            const active = isActive(item);
            const Icon = item.icon;
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                title={item.short ? item.label : undefined}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-xl transition-ui ${
                  active ? 'text-brand-700 bg-brand-50 font-bold shadow-xs border border-brand-200/70' : 'text-slate-600 hover:text-brand-600 hover:bg-slate-50 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-brand-600' : 'text-slate-500'}`} />
                {item.short ? (
                  <>
                    <span className="lg:hidden">{item.short}</span>
                    <span className="hidden lg:inline">{item.label}</span>
                  </>
                ) : (
                  <span>{item.label}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Auth Section */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {!isLoading && user ? (
            <div className="flex items-center gap-1 sm:gap-2 md:pl-2 md:border-l border-slate-200">
              {/* Message Icon Button */}
              <Link
                href="/messages"
                aria-label="Tin nhắn"
                className={`relative p-2 rounded-xl transition-ui focus:outline-none focus:ring-2 focus:ring-brand-500/30 flex items-center justify-center ${
                  isActive({ href: '/messages' })
                    ? 'text-brand-600 bg-brand-50 shadow-xs'
                    : 'text-slate-600 hover:text-brand-600 hover:bg-slate-100'
                }`}
                title="Đoạn chat & Tin nhắn"
              >
                <MessageSquare className="w-5 h-5" />
              </Link>

              {/* Notification Bell */}
              <NotificationBell />

              {/* Menu tài khoản: avatar + tên, mở danh sách lối tắt và đăng xuất */}
              <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((value) => !value)}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                                className={`flex min-w-0 items-center gap-2.5 p-1 pr-1.5 rounded-2xl hover:bg-slate-100 transition-ui group ${
                  accountOpen || isActive({ href: '/profile' }) ? 'bg-slate-100 ring-1 ring-slate-200' : ''
                }`}
                title="Tài khoản"
              >
                <img
                  src={user.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.full_name)}`}
                  alt={user.full_name}
                  className="w-9 h-9 shrink-0 rounded-full ring-2 ring-brand-500/30 object-cover group-hover:scale-[1.04] transition-transform"
                />
                <div className="hidden lg:block min-w-0 max-w-[10rem] text-left pr-1.5">
                  <p className="truncate text-xs font-semibold text-slate-800 leading-tight group-hover:text-brand-600 transition-colors">
                    {user.full_name}
                  </p>
                  <div className="flex items-center gap-1 mt-0.5 whitespace-nowrap">
                    <span className={`inline-block text-xs font-bold px-1.5 py-0.5 rounded border ${ROLE_CHIP[user.role] ?? ROLE_CHIP.STUDENT}`}>
                      {ROLE_LABEL[user.role] ?? user.role}
                    </span>
                    {user.student_code && (
                      <span className="text-xs font-mono text-slate-500">
                        {user.student_code}
                      </span>
                    )}
                                    </div>
                </div>
                <ChevronDown className={`hidden sm:block w-4 h-4 shrink-0 text-slate-400 transition-transform duration-200 ${accountOpen ? 'rotate-180' : ''}`} />
              </button>

              {accountOpen && (
                <div role="menu" aria-label="Tài khoản" className="absolute right-0 top-full z-50 mt-2 w-72 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop animate-pop">
                  <div className="relative isolate overflow-hidden bg-gradient-to-br from-brand-600 via-indigo-600 to-violet-600 px-4 py-4 text-white">
                    <div aria-hidden className="absolute inset-0 -z-10 bg-dots bg-dot-grid opacity-10" />
                    <div className="flex items-center gap-3">
                      <img
                        src={user.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.full_name)}`}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-white/40"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{user.full_name}</p>
                        <p className="truncate text-xs text-indigo-100">{user.email}</p>
                        <p className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-xs">
                          <span className="rounded-md bg-white/20 px-1.5 py-0.5 font-bold">{ROLE_LABEL[user.role] ?? user.role}</span>
                          {user.student_code ? <span className="font-mono text-indigo-100">{user.student_code}</span> : null}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="p-1.5">
                    {accountLinks(user.role).map(({ href, label, icon: Icon }) => (
                      <Link
                        key={href}
                        href={href}
                        role="menuitem"
                        onClick={() => setAccountOpen(false)}
                        className="flex min-h-[40px] items-center gap-3 rounded-xl px-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-brand-700"
                      >
                        <Icon className="h-4 w-4 text-slate-400" />
                        {label}
                      </Link>
                    ))}
                    <div className="my-1 h-px bg-slate-100" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setShowLogoutModal(true);
                      }}
                      className="flex w-full min-h-[40px] items-center gap-3 rounded-xl px-3 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" /> Đăng xuất
                    </button>
                  </div>
                </div>
              )}
              </div>
            </div>
          ) : isLoading ? (
            /* Đang xác thực phiên: giữ chỗ khu tài khoản thay vì hiện nút "Đăng nhập" rồi nhảy */
            <div aria-hidden className="flex items-center gap-2 md:pl-2 md:border-l border-slate-200">
              <span className="h-9 w-9 animate-pulse rounded-xl bg-slate-100" />
              <span className="h-9 w-9 animate-pulse rounded-xl bg-slate-100" />
              <span className="h-9 w-9 animate-pulse rounded-full bg-slate-200" />
              <span className="hidden lg:block h-8 w-28 animate-pulse rounded-lg bg-slate-100" />
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                href="/login"
                className="whitespace-nowrap px-4 py-2 text-sm font-semibold text-slate-700 hover:text-brand-600 transition-colors"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="whitespace-nowrap px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg shadow-glow-brand transition-ui hover:-translate-y-0.5"
              >
                Đăng ký
              </Link>
            </div>
          )}

          {/* Menu cho màn hẹp (< 768px): mọi link điều hướng nằm trong drawer */}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Mở menu"
            aria-expanded={menuOpen}
            className="md:hidden inline-grid h-10 w-10 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

    </header>

    {mounted && menuOpen && createPortal(
      <div className="fixed inset-0 z-[9998] md:hidden bg-slate-900/50 animate-fade-in" onMouseDown={(event) => event.target === event.currentTarget && setMenuOpen(false)}>
        <div
          ref={menuPanelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
          className="ml-auto flex h-full w-[82%] max-w-xs flex-col bg-white shadow-pop animate-slide-in-right-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 h-16">
            <span className="font-bold text-slate-900">Menu</span>
            <button type="button" onClick={() => setMenuOpen(false)} aria-label="Đóng menu" className="inline-grid h-10 w-10 place-items-center rounded-xl text-slate-500 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto p-3 space-y-1">
            {[...items, ...(user ? [{ href: '/messages', label: 'Tin nhắn', icon: MessageSquare }] : [])].map((item) => {
              const active = isActive(item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-ui ${
                    active ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'text-brand-600' : 'text-slate-500'}`} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-slate-100 p-3">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setShowLogoutModal(true);
                }}
                className="flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-semibold text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-5 w-5" /> Đăng xuất
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link href="/login" className="rounded-xl border border-slate-200 py-2.5 text-center text-sm font-semibold text-slate-700">
                  Đăng nhập
                </Link>
                <Link href="/register" className="rounded-xl bg-brand-600 py-2.5 text-center text-sm font-semibold text-white">
                  Đăng ký
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>,
      document.body
    )}

    {/* Logout Confirmation Dialog Modal (Rendered to body for perfect screen centering) */}
    {mounted && showLogoutModal && createPortal(
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in" onMouseDown={(event) => event.target === event.currentTarget && setShowLogoutModal(false)}>
        <div ref={logoutPanelRef} role="dialog" aria-modal="true" aria-labelledby="logout-title" className="bg-white rounded-3xl max-w-sm w-full p-6 sm:p-7 shadow-pop border border-slate-100 text-center animate-pop">
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-red-50/50">
            <LogOut className="w-7 h-7" />
          </div>

          <h3 id="logout-title" className="text-lg font-bold text-slate-900 mb-2">
            Xác nhận đăng xuất
          </h3>
          <p className="text-sm text-slate-500 mb-6 leading-relaxed">
            Bạn muốn đăng xuất khỏi <strong>Smart LMS</strong>?
          </p>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setShowLogoutModal(false)}
              className="flex-1 whitespace-nowrap py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold rounded-xl transition-colors"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLogoutModal(false);
                logout();
              }}
              className="flex-1 whitespace-nowrap py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-xl shadow-md shadow-red-500/20 transition-ui hover:shadow-lg"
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
