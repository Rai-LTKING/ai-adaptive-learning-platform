'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { isStrongPassword } from '@khoaluanlms/ui-semantics';
import { useAuth } from '../../lib/auth-context';
import { ArrowRight, CheckCircle2, Clock, Eye, EyeOff, RefreshCw, Send } from 'lucide-react';
import OtpInput from '../../components/OtpInput';
import { Alert, Button, Field, IconButton, Input, PasswordChecklist, Stepper } from '../../components/ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export default function FirstLoginSetupPage() {
  const router = useRouter();
  const { firstLoginChangePassword, firstLoginSendOtp, firstLoginVerifyOtp } = useAuth();

  // 1: đổi mật khẩu tạm, 2: email, 3: OTP
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [tempUser, setTempUser] = useState<any>(null);
  const [tempToken, setTempToken] = useState<string>('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);

  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [countdown, setCountdown] = useState<number>(300);
  const [resendCooldown, setResendCooldown] = useState<number>(60);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const savedToken = sessionStorage.getItem('lms_temp_token');
    const savedUser = sessionStorage.getItem('lms_temp_user');
    if (!savedToken) {
      router.push('/login');
      return;
    }
    setTempToken(savedToken);
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        setTempUser(parsed);
        if (parsed.email) setEmail(parsed.email);
        if (!parsed.must_change_password && parsed.email) setCurrentStep(2);
      } catch {
        // Dữ liệu tạm hỏng: vẫn đi từ bước 1.
      }
    }
  }, [router]);

  useEffect(() => {
    if (currentStep !== 3 || countdown <= 0) return;
    const timer = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [currentStep, countdown]);

  useEffect(() => {
    if (currentStep !== 3 || resendCooldown <= 0) return;
    const timer = setInterval(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [currentStep, resendCooldown]);

  const emailError = emailTouched && !EMAIL_RE.test(email.trim()) ? 'Email chưa đúng định dạng.' : null;
  const confirmError = confirmTouched && confirmPassword !== newPassword ? 'Mật khẩu nhập lại chưa khớp.' : null;

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccessMsg('');
    setConfirmTouched(true);
    if (!isStrongPassword(newPassword)) {
      setError('Mật khẩu mới chưa đủ mạnh.');
      return;
    }
    if (newPassword !== confirmPassword) return;

    setLoading(true);
    try {
      await firstLoginChangePassword('', newPassword, tempToken);
      setCurrentStep(2);
    } catch (err: any) {
      setError(err.message || 'Chưa đổi được mật khẩu. Thử lại.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmailOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccessMsg('');
    setEmailTouched(true);
    if (!EMAIL_RE.test(email.trim())) return;

    setLoading(true);
    try {
      await firstLoginSendOtp(email.trim(), tempToken);
      setCurrentStep(3);
      setCountdown(300);
      setResendCooldown(60);
    } catch (err: any) {
      setError(err.message || 'Chưa gửi được mã. Kiểm tra lại email.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    const code = codeOverride || otpDigits.join('');
    if (code.length !== 6) {
      setError('Nhập đủ 6 chữ số.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await firstLoginVerifyOtp(email.trim(), code, tempToken);
      setSuccessMsg('Đã kích hoạt tài khoản.');
      setTimeout(() => router.push('/student'), 1000);
    } catch (err: any) {
      setError(err.message || 'Mã OTP không đúng hoặc đã hết hạn.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      await firstLoginSendOtp(email.trim(), tempToken);
      setResendCooldown(60);
      setCountdown(300);
      setOtpDigits(['', '', '', '', '', '']);
    } catch (err: any) {
      setError(err.message || 'Chưa gửi lại được mã.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[92vh] flex items-center justify-center px-4 py-12 bg-slate-50">
      <div className="w-full max-w-md">
        <div className="text-center mb-5">
          <h1 className="text-2xl font-bold text-slate-900">Thiết lập tài khoản</h1>
          {tempUser ? (
            <p className="text-sm text-slate-600 mt-1">
              {tempUser.full_name}
              {tempUser.student_code ? <span className="font-mono text-slate-500"> · {tempUser.student_code}</span> : null}
            </p>
          ) : null}
        </div>

        <div className="bg-white border border-slate-200 rounded-card p-6 shadow-sm space-y-5">
          <Stepper steps={['Mật khẩu', 'Email', 'Xác thực']} current={currentStep - 1} />

          {error ? (
            <Alert tone="danger" role="alert">
              {error}
            </Alert>
          ) : successMsg ? (
            <Alert tone="success" role="status">
              {successMsg}
            </Alert>
          ) : null}

          {currentStep === 1 && (
            <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
              <Field label="Mật khẩu mới">
                {(props) => (
                  <div className="relative">
                    <Input {...props} type={showNewPassword ? 'text' : 'password'} autoComplete="new-password" autoFocus value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="pr-11" />
                    <IconButton
                      icon={showNewPassword ? EyeOff : Eye}
                      label={showNewPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      onClick={() => setShowNewPassword((value) => !value)}
                      className="absolute right-1 top-1/2 -translate-y-1/2"
                      size="sm"
                    />
                  </div>
                )}
              </Field>
              <PasswordChecklist password={newPassword} />
              <Field label="Nhập lại mật khẩu" error={confirmError}>
                {(props) => (
                  <Input {...props} type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} onBlur={() => setConfirmTouched(true)} />
                )}
              </Field>
              <Button type="submit" trailingIcon={ArrowRight} loading={loading} block size="lg">
                Lưu và tiếp tục
              </Button>
            </form>
          )}

          {currentStep === 2 && (
            <form onSubmit={handleSendEmailOtp} className="space-y-4" noValidate>
              <Field label="Email" hint="Mã xác thực sẽ gửi tới email này." error={emailError}>
                {(props) => (
                  <Input {...props} type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setEmailTouched(true)} placeholder="ten@gmail.com" />
                )}
              </Field>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setCurrentStep(1)}>
                  Quay lại
                </Button>
                <Button type="submit" icon={Send} loading={loading} block>
                  Gửi mã
                </Button>
              </div>
            </form>
          )}

          {currentStep === 3 && (
            <div className="space-y-5">
              <p className="text-center text-sm text-slate-700">
                Mã 6 số đã gửi tới <strong>{email}</strong>
              </p>
              <OtpInput value={otpDigits} onChange={setOtpDigits} onComplete={(code) => handleVerifyOtp(code)} disabled={loading} autoFocus />
              <div className="flex items-center justify-between text-xs">
                <span className={`inline-flex items-center gap-1 font-semibold ${countdown < 60 ? 'text-rose-600' : 'text-slate-500'}`}>
                  <Clock className="w-3.5 h-3.5" aria-hidden /> <span className="font-mono">{formatTime(countdown)}</span>
                </span>
                <button
                  type="button"
                  disabled={resendCooldown > 0 || loading}
                  onClick={handleResendOtp}
                  className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700 disabled:text-slate-400"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden />
                  {resendCooldown > 0 ? `Gửi lại sau ${resendCooldown}s` : 'Gửi lại mã'}
                </button>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setCurrentStep(2)}>
                  Đổi email
                </Button>
                <Button icon={CheckCircle2} onClick={() => handleVerifyOtp()} loading={loading} disabled={otpDigits.some((d) => d === '')} block>
                  Kích hoạt
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
