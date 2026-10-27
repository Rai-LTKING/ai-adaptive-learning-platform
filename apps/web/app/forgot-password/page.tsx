'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isStrongPassword } from '@khoaluanlms/ui-semantics';
import { useAuth } from '../../lib/auth-context';
import { ArrowLeft, Eye, EyeOff, KeyRound, Send } from 'lucide-react';
import OtpInput from '../../components/OtpInput';
import { Alert, Button, Field, IconButton, Input, PasswordChecklist, Stepper } from '../../components/ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const router = useRouter();
  const { requestPasswordResetOtp, resetPasswordWithOtp } = useAuth();

  const [step, setStep] = useState<'REQUEST' | 'RESET'>('REQUEST');
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const emailError = emailTouched && !EMAIL_RE.test(email.trim()) ? 'Email chưa đúng định dạng.' : null;
  const confirmError = confirmTouched && confirmPassword !== newPassword ? 'Mật khẩu nhập lại chưa khớp.' : null;

  const handleRequestOtp = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setError('');
    setSuccessMsg('');
    setEmailTouched(true);
    if (!EMAIL_RE.test(email.trim())) return;

    setLoading(true);
    try {
      await requestPasswordResetOtp(email.trim());
      setStep('RESET');
      setResendCooldown(60);
    } catch (err: any) {
      setError(err.message || 'Chưa gửi được mã. Thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccessMsg('');
    setConfirmTouched(true);

    const fullOtp = otpDigits.join('');
    if (fullOtp.length !== 6) {
      setError('Nhập đủ 6 chữ số.');
      return;
    }
    if (!isStrongPassword(newPassword)) {
      setError('Mật khẩu mới chưa đủ mạnh.');
      return;
    }
    if (newPassword !== confirmPassword) return;

    setLoading(true);
    try {
      await resetPasswordWithOtp(email.trim(), fullOtp, newPassword);
      setSuccessMsg('Đã đổi mật khẩu. Đang chuyển tới đăng nhập…');
      setTimeout(() => router.push('/login'), 1500);
    } catch (err: any) {
      setError(err.message || 'Chưa đổi được mật khẩu. Kiểm tra lại mã OTP.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[90vh] flex items-center justify-center px-4 py-12 bg-slate-50">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold text-slate-900 text-center mb-5">Quên mật khẩu</h1>

        <div className="bg-white border border-slate-200 rounded-card p-6 shadow-sm space-y-5">
          <Stepper steps={['Email', 'Mật khẩu mới']} current={step === 'REQUEST' ? 0 : 1} />

          {error ? (
            <Alert tone="danger" role="alert">
              {error}
            </Alert>
          ) : successMsg ? (
            <Alert tone="success" role="status">
              {successMsg}
            </Alert>
          ) : null}

          {step === 'REQUEST' ? (
            <form onSubmit={handleRequestOtp} className="space-y-4" noValidate>
              <Field label="Email" error={emailError}>
                {(props) => (
                  <Input {...props} type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setEmailTouched(true)} placeholder="ten@iuh.edu.vn" />
                )}
              </Field>
              <Button type="submit" icon={Send} loading={loading} block size="lg">
                Gửi mã
              </Button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
              <div>
                <p className="mb-2 text-center text-sm text-slate-700">
                  Mã 6 số đã gửi tới <strong>{email}</strong>
                </p>
                <OtpInput value={otpDigits} onChange={setOtpDigits} disabled={loading} autoFocus />
              </div>

              <Field label="Mật khẩu mới">
                {(props) => (
                  <div className="relative">
                    <Input {...props} type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="pr-11" />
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
              {newPassword ? <PasswordChecklist password={newPassword} /> : null}

              <Field label="Nhập lại mật khẩu" error={confirmError}>
                {(props) => (
                  <Input {...props} type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} onBlur={() => setConfirmTouched(true)} />
                )}
              </Field>

              <div className="flex items-center justify-between text-xs">
                <button type="button" onClick={() => setStep('REQUEST')} className="font-semibold text-slate-600 hover:text-slate-900">
                  Đổi email
                </button>
                <button type="button" disabled={resendCooldown > 0 || loading} onClick={() => void handleRequestOtp()} className="font-semibold text-brand-600 hover:text-brand-700 disabled:text-slate-400">
                  {resendCooldown > 0 ? `Gửi lại sau ${resendCooldown}s` : 'Gửi lại mã'}
                </button>
              </div>

              <Button type="submit" icon={KeyRound} loading={loading} block size="lg">
                Đổi mật khẩu
              </Button>
            </form>
          )}
        </div>

        <p className="text-center mt-5">
          <Link href="/login" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" aria-hidden /> Quay lại đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
