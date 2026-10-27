'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Bot, GraduationCap, LayoutDashboard, LogOut, Menu, MessageSquare, ShieldCheck, UsersRound, X, type LucideIcon } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import NotificationBell from './NotificationBell';
import { Avatar, ConfirmDialog, IconButton, cn } from './ui';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

function navItems(role: string | undefined): NavItem[] {
  const items: NavItem[] = [{ href: '/', label: 'Khám phá', icon: BookOpen }];
  if (role === 'STUDENT') items.push({ href: '/student', label: 'Học tập', icon: GraduationCap });
  if (role === 'INSTRUCTOR') items.push({ href: '/instructor', label: 'Giảng dạy', icon: LayoutDashboard });
  if (role === 'ADMIN') {
    items.push({ href: '/admin', label: 'Quản trị', icon: ShieldCheck });
    // Trang /instructor cũng là nơi admin quản lý mọi khóa học.
    items.push({ href: '/instructor', label: 'Khóa học', icon: LayoutDashboard });
  }
  if (role === 'STUDENT' || role === 'INSTRUCTOR') items.push({ href: '/assistant', label: 'Trợ lý AI', icon: Bot });
  if (role) items.push({ href: '/workspaces', label: 'Nhóm học tập', icon: UsersRound });
  return items;
}

export default function Navbar() {
  const pathname = usePathname();
  const { user, logout, isLoading } = useAuth();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Đổi trang thì đóng menu trên màn hẹp.
  useEffect(() => setMenuOpen(false), [pathname]);

  const isActive = (path: string) => (path === '/' ? pathname === '/' : pathname.startsWith(path));
  const items = navItems(user?.role);

  const linkClass = (active: boolean) =>
    cn(
      'flex items-center gap-2 rounded-control px-3 py-2 text-sm font-semibold transition-colors',
      active ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
    );

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            {user ? (
              <IconButton className="md:hidden" icon={menuOpen ? X : Menu} label={menuOpen ? 'Đóng menu' : 'Mở menu'} aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={() => setMenuOpen((v) => !v)} />
            ) : null}
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-chip bg-brand-600 text-white">
                <GraduationCap className="h-5 w-5" aria-hidden />
              </span>
              <span className="text-lg font-bold text-slate-900">Smart LMS</span>
            </Link>
          </div>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 md:flex">
            {items.map(({ href, label, icon: Icon }) => (
              <Link key={href + label} href={href} aria-current={isActive(href) ? 'page' : undefined} className={linkClass(isActive(href))}>
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1 sm:gap-2">
            {!isLoading && user ? (
              <>
                <Link
                  href="/messages"
                  aria-label="Tin nhắn"
                  title="Tin nhắn"
                  className={cn('grid h-10 w-10 place-items-center rounded-control transition-colors', isActive('/messages') ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800')}
                >
                  <MessageSquare className="h-5 w-5" aria-hidden />
                </Link>
                <NotificationBell />
                <Link href="/profile" title="Hồ sơ" className={cn('flex items-center gap-2 rounded-full p-1 pr-2 transition-colors hover:bg-slate-100', isActive('/profile') && 'bg-slate-100')}>
                  <Avatar name={user.full_name} src={user.avatar_url} size={32} />
                  <span className="hidden max-w-[140px] truncate text-sm font-semibold text-slate-800 lg:block">{user.full_name}</span>
                </Link>
                <IconButton className="hidden sm:inline-grid" icon={LogOut} label="Đăng xuất" tone="danger" onClick={() => setConfirmLogout(true)} />
              </>
            ) : !isLoading ? (
              <>
                <Link href="/login" className="rounded-control px-3 py-2 text-sm font-semibold text-slate-700 hover:text-brand-700">
                  Đăng nhập
                </Link>
                <Link href="/register" className="rounded-control bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">
                  Đăng ký
                </Link>
              </>
            ) : null}
          </div>
        </div>

        {user && menuOpen ? (
          <nav id="mobile-nav" aria-label="Điều hướng" className="border-t border-slate-100 bg-white px-4 py-3 md:hidden">
            <ul className="space-y-1">
              {items.map(({ href, label, icon: Icon }) => (
                <li key={href + label}>
                  <Link href={href} aria-current={isActive(href) ? 'page' : undefined} className={linkClass(isActive(href))}>
                    <Icon className="h-4 w-4" aria-hidden />
                    {label}
                  </Link>
                </li>
              ))}
              <li>
                <button type="button" onClick={() => setConfirmLogout(true)} className={cn(linkClass(false), 'w-full text-rose-600 hover:text-rose-700')}>
                  <LogOut className="h-4 w-4" aria-hidden />
                  Đăng xuất
                </button>
              </li>
            </ul>
          </nav>
        ) : null}
      </header>

      <ConfirmDialog
        open={confirmLogout}
        title="Đăng xuất?"
        confirmLabel="Đăng xuất"
        danger
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          logout();
        }}
      />
    </>
  );
}
