'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { useAuth, type Role } from '../lib/auth-context';
import { SkeletonPage } from './ui';

/** Trang chính của từng vai trò (dùng sau đăng nhập và khi vào nhầm trang). */
export function roleHome(role?: string | null): string {
  if (role === 'ADMIN') return '/admin';
  if (role === 'INSTRUCTOR') return '/instructor';
  return '/student';
}

/**
 * Chặn trang theo đăng nhập/vai trò, cùng một kiểu cho mọi trang:
 * - Chưa đăng nhập → về /login?next=<trang này>, đăng nhập xong quay lại đúng chỗ.
 * - Sai vai trò → thẻ "Không có quyền truy cập" kèm nút về trang chính của mình.
 * Backend vẫn là lớp chặn thật; đây chỉ để giao diện không hiện khung trống hay form dùng không được.
 */
export default function AuthGate({ roles, children }: { roles?: Role[]; children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (isLoading || user) return;
    const next = `${pathname}${window.location.search}`;
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [isLoading, user, pathname, router]);

  if (isLoading || !user) return <SkeletonPage label="Đang kiểm tra đăng nhập" />;

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-sm">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 mb-4">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Không có quyền truy cập</h1>
          <p className="text-sm text-slate-500 mt-1">Trang này không dành cho tài khoản của bạn.</p>
          <Link
            href={roleHome(user.role)}
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Về trang của tôi
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/** Chỉ chấp nhận đường dẫn nội bộ cho tham số `next` (chặn chuyển hướng ra trang ngoài). */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  if (next.startsWith('/login') || next.startsWith('/register')) return null;
  return next;
}
