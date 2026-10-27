'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { ArrowRight, LogOut } from 'lucide-react';
import { Avatar, Button, RoleChip, Skeleton } from '../../components/ui';

export default function AlreadyLoggedInPage() {
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();

  useEffect(() => {
    if (!isLoading && !user) router.replace('/login');
  }, [isLoading, user, router]);

  if (isLoading || !user) {
    return (
      <div className="min-h-[85vh] flex items-center justify-center bg-slate-50 px-4">
        <Skeleton className="h-48 w-full max-w-sm rounded-card" />
      </div>
    );
  }

  const handleContinue = () => router.push(user.role === 'ADMIN' ? '/admin' : user.role === 'INSTRUCTOR' ? '/instructor' : '/student');

  const handleSwitch = () => {
    logout(false);
    router.replace('/login');
  };

  return (
    <div className="min-h-[92vh] flex items-center justify-center px-4 py-12 bg-slate-50">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold text-slate-900 text-center mb-5">Bạn đang đăng nhập</h1>
        <div className="bg-white border border-slate-200 rounded-card p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <Avatar name={user.full_name} src={(user as any).avatar_url} size={44} />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{user.full_name}</p>
              <p className="text-xs text-slate-500 font-mono truncate">{user.email || user.student?.student_code || user.student_code}</p>
            </div>
            <RoleChip role={user.role} className="ml-auto" />
          </div>
          <div className="space-y-2">
            <Button trailingIcon={ArrowRight} onClick={handleContinue} block size="lg">
              Tiếp tục
            </Button>
            <Button variant="secondary" icon={LogOut} onClick={handleSwitch} block>
              Đổi tài khoản
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
