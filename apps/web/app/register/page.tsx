'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { isStrongPassword } from '@khoaluanlms/ui-semantics';
import { useAuth } from '../../lib/auth-context';
import { ArrowLeft, Briefcase, CheckCircle2, Clock, GraduationCap, RefreshCw, UserPlus } from 'lucide-react';
import OtpInput from '../../components/OtpInput';
import { Alert, Button, Field, InfoTip, Input, PasswordChecklist, SegmentedControl, Stepper } from '../../components/ui';

type RegisterRole = 'STUDENT' | 'INSTRUCTOR';

const ROLE_OPTIONS = [
  { value: 'STUDENT' as const, label: 'Sinh viên', icon: GraduationCap },
  { value: 'INSTRUCTOR' as const, label: 'Giảng viên', icon: Briefcase },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function maskEmail(value: string) {
  const [name, domain] = value.split('@');
  return domain ? `${name.slice(0, 2)}***@${domain}` : value;
}

export default function RegisterPage() {
  const router = useRouter();
  const { register, verifyOtp, resendOtp } = useAuth();

  const [selectedRole, setSelectedRole] = useState<RegisterRole>('STUDENT');
  const [step, setStep] = useState<'FORM' | 'OTP'>('FORM');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [countdown, setCountdown] = useState(300);
  const [resendCooldown, setResendCooldown] = useState(60);

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (step !== 'OTP' || countdown <= 0) return;
    const timer = setInterval(() => setCountdown((prev) => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [step, countdown]);

  useEffect(() => {
    if (step !== 'OTP' || resendCooldown <= 0) return;
    const timer = setInterval(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [step, resendCooldown]);

  const fieldErrors = {
    fullName: fullName.trim().length >= 2 ? null : 'Họ tên cần ít nhất 2 ký tự.',
    email: EMAIL_RE.test(email.trim()) ? null : 'Email chưa đúng định dạng.',
    password: isStrongPassword(password) ? null : 'Mật khẩu chưa đủ mạnh.',
    confirmPassword: confirmPassword && confirmPassword === password ? null : 'Mật khẩu nhập lại chưa khớp.',
  };
  const shownError = (key: keyof typeof fieldErrors) => (touched[key] ? fieldErrors[key] : null);
  const blur = (key: keyof typeof fieldErrors) => () => setTouched((prev) => ({ ...prev, [key]: true }));

  const handleFormSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccessMessage('');
    setTouched({ fullName: true, email: true, password: true, confirmPassword: true });
    if (Object.values(fieldErrors).some(Boolean)) return;

    setLoading(true);
    try {
      const res = await register({ full_name: fullName.trim(), email: email.trim(), password, role: selectedRole });
      if (res.requireOtp) {
        setStep('OTP');
        setCountdown(300);
        setResendCooldown(60);
      }
    } catch (err: any) {
      setError(err.message || 'Đăng ký thất bại. Kiểm tra lại thông tin.');
    } finally {
      setLoading(false);
    }
  };

  const submitOtp = async (code?: string) => {
    const fullOtp = code || otpDigits.join('');
    if (fullOtp.length !== 6) {
      setError('Nhập đủ 6 chữ số.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const user = await verifyOtp({ email: email.trim(), otp: fullOtp, purpose: 'REGISTRATION' });
      setSuccessMessage(
        selectedRole === 'INSTRUCTOR'
          ? 'Đã gửi yêu cầu duyệt tới quản trị viên.'
          : user.student_code
            ? `Đăng ký thành công. MSSV: ${user.student_code}`
            : 'Đăng ký thành công.',
      );
      setTimeout(() => router.push(user.role === 'INSTRUCTOR' ? '/instructor' : '/'), 1500);
    } catch (err: any) {
      setError(err.message || 'Mã OTP không đúng hoặc đã hết hạn.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setError('');
    setSuccessMessage('');
    setLoading(true);
    try {
      setSuccessMessage(await resendOtp(email.trim(), 'REGISTRATION'));
      setResendCooldown(60);
      setCountdown(300);
      setOtpDigits(['', '', '', '', '', '']);
    } catch (err: any) {
      setError(err.message || 'Chưa gửi lại được mã. Thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[90vh] flex items-center justify-center px-4 py-12 bg-slate-50">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-bold text-slate-900 text-center mb-5">Tạo tài khoản</h1>

        <div className="bg-white border border-slate-200 rounded-card p-6 shadow-sm space-y-5">
          <Stepper steps={['Thông tin', 'Xác thực email']} current={step === 'FORM' ? 0 : 1} />

          {error ? (
            <Alert tone="danger" role="alert">
              {error}
            </Alert>
          ) : successMessage ? (
            <Alert tone="success" role="status">
              {successMessage}
            </Alert>
          ) : null}

          {step === 'FORM' ? (
            <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
              <div>
                <div className="mb-1.5 flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-700">Vai trò</span>
                  {selectedRole === 'INSTRUCTOR' ? (
                    <InfoTip label="Duyệt giảng viên">Tài khoản giảng viên cần quản trị viên duyệt trước khi tạo khóa học.</InfoTip>
                  ) : null}
                </div>
                <SegmentedControl label="Vai trò" value={selectedRole} onChange={setSelectedRole} options={ROLE_OPTIONS} className="flex w-full [&>*]:flex-1 [&>*]:justify-center" />
              </div>

              <Field label="Họ và tên" error={shownError('fullName')}>
                {(props) => <Input {...props} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} onBlur={blur('fullName')} placeholder="Nguyễn Văn A" />}
              </Field>

              <Field label="Email" error={shownError('email')}>
                {(props) => <Input {...props} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={blur('email')} placeholder="ten@iuh.edu.vn" />}
              </Field>

              <Field label="Mật khẩu" error={shownError('password')}>
                {(props) => <Input {...props} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} onBlur={blur('password')} />}
              </Field>
              {password ? <PasswordChecklist password={password} /> : null}

              <Field label="Nhập lại mật khẩu" error={shownError('confirmPassword')}>
                {(props) => <Input {...props} type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} onBlur={blur('confirmPassword')} />}
              </Field>

              <Button type="submit" icon={UserPlus} loading={loading} block size="lg">
                Tạo tài khoản
              </Button>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="text-center">
                <p className="text-sm text-slate-700">
                  Mã 6 số đã gửi tới <strong>{maskEmail(email)}</strong>
                </p>
                <p className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold ${countdown < 60 ? 'text-rose-600' : 'text-slate-500'}`}>
                  <Clock className="w-3.5 h-3.5" aria-hidden /> <span className="font-mono">{formatTime(countdown)}</span>
                </p>
              </div>

              <OtpInput value={otpDigits} onChange={setOtpDigits} onComplete={(code) => submitOtp(code)} disabled={loading || countdown <= 0} autoFocus />

              <Button icon={CheckCircle2} onClick={() => submitOtp()} loading={loading} disabled={countdown <= 0} block size="lg">
                Kích hoạt tài khoản
              </Button>

              <div className="flex items-center justify-between text-xs pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setStep('FORM');
                    setError('');
                    setSuccessMessage('');
                    setOtpDigits(['', '', '', '', '', '']);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden /> Sửa thông tin
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || loading}
                  className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700 disabled:text-slate-400"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden />
                  {resendCooldown > 0 ? `Gửi lại sau ${resendCooldown}s` : 'Gửi lại mã'}
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-sm text-slate-600 mt-5">
          Đã có tài khoản?{' '}
          <Link href="/login" className="font-semibold text-brand-600 hover:text-brand-700 hover:underline">
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
