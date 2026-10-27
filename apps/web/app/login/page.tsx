'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { ChevronDown, Eye, EyeOff, GraduationCap, LogIn, UserRound } from 'lucide-react';
import { Alert, Button, Field, Input, Popover, IconButton } from '../../components/ui';

/** Khối tài khoản mẫu chỉ hiện khi bật NEXT_PUBLIC_DEMO=1 (hoặc khi chạy dev). */
const SHOW_DEMO = process.env.NEXT_PUBLIC_DEMO === '1' || process.env.NODE_ENV === 'development';

const DEMO_ACCOUNTS = [
  { label: 'Quản trị viên', identifier: 'admin@lms.edu.vn', password: 'Admin@123456' },
  { label: 'Giảng viên', identifier: 'giangvien@lms.edu.vn', password: 'Giangvien@123456' },
  { label: 'Sinh viên', identifier: '22692271', password: 'Sinhvien@123456' },
  { label: 'Sinh viên lần đầu', identifier: '22692272', password: '123456789' },
];

type IdentifierKind = 'EMAIL' | 'STUDENT_CODE' | 'INSTRUCTOR_CODE' | 'UNKNOWN';

// Cùng quy tắc với mobile (apps/mobile/src/lib/validation.ts).
function identifierKind(value: string): IdentifierKind {
  const v = value.trim();
  if (!v) return 'UNKNOWN';
  if (v.includes('@')) return 'EMAIL';
  if (/^\d{6,10}$/.test(v)) return 'STUDENT_CODE';
  if (/^gv\w+$/i.test(v)) return 'INSTRUCTOR_CODE';
  return 'UNKNOWN';
}

function validateIdentifier(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Nhập email, mã sinh viên hoặc mã giảng viên.';
  if (v.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Email chưa đúng định dạng.';
  return null;
}

export default function LoginPage() {
  const router = useRouter();
  const { login, user, isLoading: authLoading } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (!authLoading && user && !loading) router.replace('/already-logged-in');
  }, [authLoading, user, loading, router]);

  const idError = touched ? validateIdentifier(identifier) : null;
  const kind = identifierKind(identifier);
  const idHint = kind === 'STUDENT_CODE' ? 'Mã sinh viên' : kind === 'INSTRUCTOR_CODE' ? 'Mã giảng viên' : undefined;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (user) {
      router.replace('/already-logged-in');
      return;
    }
    setTouched(true);
    setError('');
    if (validateIdentifier(identifier)) return;
    if (!password) {
      setError('Nhập mật khẩu.');
      return;
    }
    setLoading(true);
    try {
      const res = await login(identifier.trim(), password);
      if (res.requireFirstLoginSetup) {
        router.replace('/first-login-setup');
        return;
      }
      const role = res.role || res.user?.role;
      router.replace(role === 'ADMIN' ? '/admin' : role === 'INSTRUCTOR' ? '/instructor' : '/student');
    } catch (err: any) {
      setError(err.message || 'Đăng nhập không thành công. Kiểm tra lại thông tin.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[92vh] flex items-center justify-center px-4 py-12 bg-slate-50">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-card bg-brand-600 text-white mb-3">
            <GraduationCap className="w-7 h-7" aria-hidden />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Đăng nhập</h1>
        </div>

        <div className="bg-white border border-slate-200 rounded-card p-6 shadow-sm">
          {error ? (
            <Alert tone="danger" role="alert" className="mb-4">
              {error}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Field label="Email hoặc mã số" error={idError} hint={idHint}>
              {(props) => (
                <Input
                  {...props}
                  autoComplete="username"
                  autoFocus
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  onBlur={() => setTouched(true)}
                  placeholder="ten@iuh.edu.vn hoặc 22692271"
                />
              )}
            </Field>

            <Field
              label="Mật khẩu"
              info={
                <Link href="/forgot-password" className="ml-auto text-xs font-semibold text-brand-600 hover:text-brand-700 hover:underline">
                  Quên mật khẩu?
                </Link>
              }
            >
              {(props) => (
                <div className="relative">
                  <Input
                    {...props}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-11"
                  />
                  <IconButton
                    icon={showPassword ? EyeOff : Eye}
                    label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-1 top-1/2 -translate-y-1/2"
                    size="sm"
                  />
                </div>
              )}
            </Field>

            <Button type="submit" icon={LogIn} loading={loading} block size="lg">
              Đăng nhập
            </Button>
          </form>

          {SHOW_DEMO ? (
            <div className="mt-5 pt-4 border-t border-slate-100 flex justify-center">
              <Popover
                label="Tài khoản demo"
                align="center"
                className="p-1"
                trigger={({ open, toggle, id }) => (
                  <button type="button" onClick={toggle} aria-expanded={open} aria-controls={id} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
                    <UserRound className="w-3.5 h-3.5" aria-hidden /> Tài khoản demo <ChevronDown className="w-3.5 h-3.5" aria-hidden />
                  </button>
                )}
              >
                <span className="block w-64">
                  {DEMO_ACCOUNTS.map((account) => (
                    <button
                      key={account.identifier}
                      type="button"
                      onClick={() => {
                        setIdentifier(account.identifier);
                        setPassword(account.password);
                        setTouched(false);
                        setError('');
                      }}
                      className="w-full text-left px-3 py-2 rounded-control hover:bg-slate-50"
                    >
                      <span className="block text-sm font-semibold text-slate-900">{account.label}</span>
                      <span className="block text-xs text-slate-500 font-mono">{account.identifier} · {account.password}</span>
                    </button>
                  ))}
                </span>
              </Popover>
            </div>
          ) : null}
        </div>

        <p className="text-center text-sm text-slate-600 mt-5">
          Chưa có tài khoản?{' '}
          <Link href="/register" className="font-semibold text-brand-600 hover:text-brand-700 hover:underline">
            Đăng ký
          </Link>
        </p>
      </div>
    </div>
  );
}
