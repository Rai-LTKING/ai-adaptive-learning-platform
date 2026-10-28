'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bot, BookOpen, GraduationCap, LayoutDashboard, MessageSquare, ShieldCheck, Sparkles, Users, type LucideIcon } from 'lucide-react';
import { useAuth } from '../lib/auth-context';

/**
 * Trang làm việc toàn màn hình (cao đúng viewport, tự cuộn bên trong): không vẽ footer, nếu không footer sẽ đẩy
 * cả trang cuộn được và chen vào giữa khung học/chat.
 */
export function isImmersiveRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith('/messages') ||
    /^\/workspaces\/[^/]+/.test(pathname) ||
    /^\/courses\/[^/]+\/learn/.test(pathname) ||
    /^\/courses\/[^/]+\/quiz\/[^/]+\/take/.test(pathname)
  );
}

interface FooterLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

function linksFor(role: string | undefined): FooterLink[] {
  const links: FooterLink[] = [{ href: '/', label: 'Khám phá khóa học', icon: BookOpen }];
  if (role === 'STUDENT') links.push({ href: '/student', label: 'Bảng học tập', icon: GraduationCap });
  if (role === 'INSTRUCTOR' || role === 'ADMIN') links.push({ href: '/instructor', label: 'Quản lý đào tạo', icon: LayoutDashboard });
  if (role === 'ADMIN') links.push({ href: '/admin', label: 'Quản trị hệ thống', icon: ShieldCheck });
  if (role === 'STUDENT' || role === 'INSTRUCTOR') links.push({ href: '/assistant', label: 'Trợ lý AI', icon: Bot });
  if (role) {
    links.push({ href: '/workspaces', label: 'Không gian học tập', icon: Users });
    links.push({ href: '/messages', label: 'Tin nhắn', icon: MessageSquare });
  }
  return links;
}

const FEATURES = ['AI Tutor theo tài liệu khóa', 'Lộ trình học thích ứng', 'Phân tích học tập & cảnh báo sớm', 'Nhóm học, chat và họp trực tuyến'];

export default function Footer() {
  const pathname = usePathname();
  const { user } = useAuth();
  if (isImmersiveRoute(pathname)) return null;

  const links = linksFor(user?.role);
  return (
    <footer className="relative isolate mt-auto overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-slate-300 flex-shrink-0">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-dots bg-dot-grid opacity-[0.05]" />
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 -z-10 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl" />
      <div aria-hidden className="h-0.5 bg-gradient-to-r from-brand-500 via-violet-500 to-amber-400" />

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div className="space-y-3">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-tr from-brand-600 to-violet-500 text-white shadow-glow-brand">
              <GraduationCap className="h-6 w-6" />
            </span>
            <span className="text-lg font-bold text-white">Smart LMS</span>
          </Link>
          <p className="max-w-sm text-sm leading-relaxed text-slate-400">Nền tảng học tập thích ứng: học theo lộ trình riêng, có AI Tutor và phân tích học tập.</p>
        </div>

        <nav aria-label="Liên kết nhanh">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Đi tới</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2 md:grid-cols-1">
            {links.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="group inline-flex items-center gap-2 whitespace-nowrap text-sm text-slate-300 transition-colors hover:text-white">
                  <Icon className="h-4 w-4 text-slate-500 transition-colors group-hover:text-amber-300" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Tính năng</p>
          <ul className="space-y-2">
            {FEATURES.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm text-slate-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                {feature}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>© 2026 Smart LMS · AI-Driven Adaptive Learning Platform</p>
          <p>Learning Analytics · AI Tutor · Collaborative Workspace</p>
        </div>
      </div>
    </footer>
  );
}
