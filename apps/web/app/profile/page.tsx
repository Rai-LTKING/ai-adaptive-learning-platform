'use client';

import React, { useState, useEffect } from 'react';
import LearningPathWidget from '../../components/ai/LearningPathWidget';
import { PillTabs } from '../../components/ui';
import { useMyDaily, useMyEnrollments } from '../../lib/queries';
import { learningStreak } from '../../lib/learning-streak';

const ROLE_NAME: Record<string, string> = { ADMIN: 'Quản trị viên', INSTRUCTOR: 'Giảng viên', STUDENT: 'Sinh viên' };
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth, Role } from '../../lib/auth-context';
import { fetchApi } from '../../lib/api';
import {
  User,
  Mail,
  Phone,
  Calendar,
  MapPin,
  Briefcase,
  GraduationCap,
  ShieldCheck,
  Lock,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Sparkles,
  BookOpen,
  Award,
  IdCard,
  TrendingUp,
  BrainCircuit,
  Flame,
  CheckCircle,
  BarChart3,
  Target,
  Lightbulb,
  ShieldAlert,
  BookCheck,
  Users,
  AlertTriangle,
  ChevronRight,
  KeyRound,
  X,
  Pencil,
} from 'lucide-react';
import MediaUploadInput from '../../components/MediaUploadInput';
import OtpInput from '../../components/OtpInput';
import { useEscapeClose } from '../../components/ui/Overlay';

export default function ProfilePage() {
  const router = useRouter();
  const { user, updateProfile, changePassword, refreshUser, isLoading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<'PERSONAL' | 'PROFESSIONAL' | 'SECURITY' | 'ACADEMICS'>('PERSONAL');
  const studentId = user?.role === 'STUDENT' ? user.id : null;
  const myCourses = useMyEnrollments(studentId).data ?? [];
  const streak = learningStreak(useMyDaily(studentId).data ?? []);

  // Academics Tab Data
  const [academicsData, setAcademicsData] = useState<any>(null);
  const [loadingAcademics, setLoadingAcademics] = useState<boolean>(false);

  // Personal form fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('Nam');
  const [address, setAddress] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');

  // Role specific fields
  const [major, setMajor] = useState('');
  const [className, setClassName] = useState('');
  const [department, setDepartment] = useState('');
  const [academicTitle, setAcademicTitle] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [bio, setBio] = useState('');

  // Password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Status
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Change email (#23) — OTP-verified, mirrors the first-login email-verification flow
  const [showChangeEmailModal, setShowChangeEmailModal] = useState(false);
  useEscapeClose(showChangeEmailModal, () => setShowChangeEmailModal(false));
  const [emailOtpStep, setEmailOtpStep] = useState<'INPUT' | 'OTP'>('INPUT');
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailOtpDigits, setEmailOtpDigits] = useState<string[]>(Array(6).fill(''));
  const [emailChangeError, setEmailChangeError] = useState('');
  const [emailChangeLoading, setEmailChangeLoading] = useState(false);
  const [emailOtpCountdown, setEmailOtpCountdown] = useState(300);
  const [emailResendCooldown, setEmailResendCooldown] = useState(0);

  useEffect(() => {
    if (!showChangeEmailModal || emailOtpStep !== 'OTP') return;
    const timer = setInterval(() => {
      setEmailOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      setEmailResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [showChangeEmailModal, emailOtpStep]);

  const formatOtpTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  const resetChangeEmailModal = () => {
    setShowChangeEmailModal(false);
    setEmailOtpStep('INPUT');
    setNewEmailInput('');
    setEmailOtpDigits(Array(6).fill(''));
    setEmailChangeError('');
  };

  const handleSendEmailOtp = async () => {
    setEmailChangeError('');
    if (!newEmailInput.trim() || !newEmailInput.includes('@')) {
      setEmailChangeError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    setEmailChangeLoading(true);
    try {
      const res = await fetchApi('/auth/change-email/send-otp', {
        method: 'POST',
        body: JSON.stringify({ newEmail: newEmailInput.trim() }),
      });
      if (res.success) {
        setEmailOtpStep('OTP');
        setEmailOtpDigits(Array(6).fill(''));
        setEmailOtpCountdown(300);
        setEmailResendCooldown(60);
      } else {
        setEmailChangeError(res.message || 'Không thể gửi mã OTP.');
      }
    } catch (err: any) {
      setEmailChangeError(err.message || 'Không thể gửi mã OTP.');
    } finally {
      setEmailChangeLoading(false);
    }
  };

  const handleVerifyEmailOtp = async (code: string) => {
    setEmailChangeError('');
    setEmailChangeLoading(true);
    try {
      const res = await fetchApi('/auth/change-email/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ newEmail: newEmailInput.trim(), otp: code }),
      });
      if (res.success && res.data?.tokens) {
        localStorage.setItem('lms_token', res.data.tokens.accessToken);
        localStorage.setItem('lms_refresh', res.data.tokens.refreshToken);
        await refreshUser();
        resetChangeEmailModal();
        setSuccessMsg('Đổi email thành công!');
      } else {
        setEmailChangeError(res.message || 'Mã OTP không hợp lệ.');
      }
    } catch (err: any) {
      setEmailChangeError(err.message || 'Mã OTP không hợp lệ.');
    } finally {
      setEmailChangeLoading(false);
    }
  };

  // Load real academics data
  useEffect(() => {
    if (activeTab === 'ACADEMICS' && user) {
      const loadAcademics = async () => {
        setLoadingAcademics(true);
        try {
          if (user.role === 'STUDENT') {
            const res = await fetchApi('/grades/student/academic-transcript');
            if (res.success && res.data) {
              setAcademicsData(res.data);
            }
          } else {
            const res = await fetchApi('/grades/instructor/teaching-analytics');
            if (res.success && res.data) {
              setAcademicsData(res.data);
            }
          }
        } catch (err) {
          console.error('Error loading academics data:', err);
        } finally {
          setLoadingAcademics(false);
        }
      };
      loadAcademics();
    }
  }, [activeTab, user]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }

    if (user) {
      setFullName(user.full_name || '');
      setPhone(user.phone || '');
      setDateOfBirth(user.date_of_birth ? user.date_of_birth.slice(0, 10) : '');
      setGender(user.gender || 'Nam');
      setAddress(user.address || '');
      setAvatarUrl(user.avatar_url || '');

      setMajor(user.student?.major || '');
      setClassName(user.student?.class_name || '');

      setDepartment(user.department || user.instructor?.department || '');
      setAcademicTitle(user.academic_title || user.instructor?.academic_title || '');
      setSpecialization(user.specialization || user.instructor?.specialization || '');
      setBio(user.bio || user.instructor?.bio || '');
    }
  }, [user, authLoading, router]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      await updateProfile({
        full_name: fullName,
        phone,
        date_of_birth: dateOfBirth ? new Date(dateOfBirth).toISOString() : null,
        gender,
        address,
        avatar_url: avatarUrl,
        major,
        class_name: className,
        department,
        academic_title: academicTitle,
        specialization,
        bio,
      });

      setSuccessMsg('Cập nhật hồ sơ cá nhân thành công!');
    } catch (err: any) {
      setError(err.message || 'Không thể cập nhật thông tin hồ sơ.');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (newPassword.length < 8) {
      setError('Mật khẩu mới phải từ 8 ký tự trở lên.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Xác nhận mật khẩu mới không khớp.');
      return;
    }

    setLoading(true);
    try {
      const msg = await changePassword(currentPassword, newPassword);
      setSuccessMsg(msg || 'Đổi mật khẩu thành công!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setError(err.message || 'Không thể đổi mật khẩu.');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-600" />
      </div>
    );
  }

  const roleBadgeStyle =
    user.role === 'ADMIN'
      ? 'bg-purple-100 text-purple-800 border-purple-200'
      : user.role === 'INSTRUCTOR'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : 'bg-blue-100 text-blue-800 border-blue-200';

  return (
    <div className="min-h-screen bg-slate-50/60 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto">
                {/* Profile Header Card: ảnh bìa gradient + avatar đè lên */}
        <div className="mb-8 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card animate-fade-up">
          <div className="relative isolate h-28 overflow-hidden bg-gradient-to-r from-brand-600 via-indigo-600 to-violet-600 sm:h-32">
            <div aria-hidden className="absolute inset-0 -z-10 bg-dots bg-dot-grid opacity-10" />
            <div aria-hidden className="absolute -right-10 -top-16 -z-10 h-48 w-48 rounded-full bg-amber-300/30 blur-3xl" />
          </div>
          {/* Chỉ ảnh đại diện nhô lên đè ảnh bìa (z-10 để nằm trên ảnh bìa); tên, email nằm hẳn dưới ảnh bìa. Trước đây cả
              khối bị kéo lên nên ảnh bìa (phần tử relative, vẽ sau cùng lớp) che mất nhãn vai trò và tên. */}
          <div className="relative z-10 flex flex-col gap-5 px-6 pb-6 sm:flex-row sm:items-end sm:justify-between sm:px-8">
            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-end sm:text-left">
              <img
                src={user.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.full_name)}&background=random`}
                alt={user.full_name}
                className="-mt-12 h-24 w-24 shrink-0 rounded-3xl bg-white object-cover sm:self-start shadow-card-hover ring-4 ring-white sm:h-28 sm:w-28"
              />
              <div className="min-w-0 pb-1 sm:pt-4">
                <div className="mb-1.5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  <span className={`whitespace-nowrap px-3 py-0.5 rounded-full text-xs font-bold border ${roleBadgeStyle}`}>{ROLE_NAME[user.role] ?? user.role}</span>
                  {user.student_code && (
                    <span className="whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">Mã SV: {user.student_code}</span>
                  )}
                  {user.instructor_code && (
                    <span className="whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">Mã GV: {user.instructor_code}</span>
                  )}
                </div>
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{user.full_name}</h1>
                <p className="truncate text-sm text-slate-500 font-medium mt-0.5">{user.email || 'Chưa cập nhật email'}</p>
                {user.role === 'STUDENT' && (
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700">
                      <BookOpen className="h-3.5 w-3.5" /> {myCourses.length}&nbsp;khóa học
                    </span>
                    {streak > 0 && (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-strong">
                        <Flame className="h-3.5 w-3.5" /> {streak}&nbsp;ngày liên tiếp
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 justify-center gap-2 sm:pb-1">
              {user.role === 'STUDENT' && (
                <button onClick={() => router.push('/student')} className="whitespace-nowrap px-4 py-2.5 rounded-xl bg-gradient-to-r from-brand-600 to-violet-600 text-white text-xs font-bold shadow-glow-brand transition-ui hover:-translate-y-0.5">
                  Vào bảng học tập
                </button>
              )}
              {user.role === 'INSTRUCTOR' && (
                <button onClick={() => router.push('/instructor')} className="whitespace-nowrap px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-md transition-ui hover:-translate-y-0.5 hover:bg-emerald-700">
                  Vào studio giảng viên
                </button>
              )}
              {user.role === 'ADMIN' && (
                <button onClick={() => router.push('/admin')} className="whitespace-nowrap px-4 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold shadow-md transition-ui hover:-translate-y-0.5 hover:bg-violet-700">
                  Vào bảng quản trị
                </button>
              )}
            </div>
          </div>
        </div>

                {/* Navigation Tabs */}
        <PillTabs
          className="mb-8 w-fit"
          label="Hồ sơ"
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            setError('');
            setSuccessMsg('');
          }}
          items={[
            { value: 'PERSONAL' as const, label: 'Thông tin cá nhân', icon: User },
            ...(user.role !== 'ADMIN'
              ? [{ value: 'PROFESSIONAL' as const, label: user.role === 'STUDENT' ? 'Thông Tin Học Vụ' : 'Chuyên Môn & Giảng Dạy', icon: user.role === 'STUDENT' ? GraduationCap : Briefcase }]
              : []),
            { value: 'SECURITY' as const, label: 'Bảo mật & mật khẩu', icon: Lock },
            { value: 'ACADEMICS' as const, label: user.role === 'STUDENT' ? 'Kết Quả Học Tập' : 'Kết Quả Giảng Dạy', icon: Award },
          ]}
        />

        {/* Feedback alerts */}
        {error && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs sm:text-sm font-medium flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Tab 1: Personal Info */}
        {activeTab === 'PERSONAL' && (
          <form onSubmit={handleUpdateProfile} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <User className="w-4 h-4 text-brand-600" />
              Thông tin cơ bản
            </h3>

            {/* Avatar upload */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">Ảnh đại diện (Avatar)</label>
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <img
                  src={avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || 'User')}&background=random`}
                  alt="Preview"
                  className="w-20 h-20 rounded-2xl object-cover ring-2 ring-slate-200 shadow-sm shrink-0"
                />
                <div className="flex-1 w-full">
                  <MediaUploadInput
                    label="Ảnh đại diện"
                    type="image"
                    folder="avatars"
                    value={avatarUrl}
                    onChange={(url) => setAvatarUrl(url)}
                    placeholder="URL ảnh đại diện hoặc tải tệp lên..."
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Họ và tên <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Địa chỉ email</label>
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    disabled
                    value={user.email || ''}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-500 cursor-not-allowed"
                  />
                  <button
                    type="button"
                    onClick={() => setShowChangeEmailModal(true)}
                    className="flex-shrink-0 px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-ui flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Đổi
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Số Điện Thoại</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0912345678"
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Ngày sinh</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Giới tính</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700">Địa Chỉ Thường Trú</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã, quận/huyện..."
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="py-2.5 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-ui disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Đang lưu...' : 'Lưu thay đổi thông tin'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Professional / student info */}
        {activeTab === 'PROFESSIONAL' && user.role !== 'ADMIN' && (
          <form onSubmit={handleUpdateProfile} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              {user.role === 'STUDENT' ? <GraduationCap className="w-4 h-4 text-brand-600" /> : <Briefcase className="w-4 h-4 text-brand-600" />}
              {user.role === 'STUDENT' ? 'Thông Tin Học Vụ Sinh Viên' : 'Chuyên Môn & Giảng Dạy'}
            </h3>

            {user.role === 'STUDENT' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Mã số sinh viên (MSSV)</label>
                  <input
                    type="text"
                    disabled
                    value={user.student_code || 'Chưa cấp'}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-700 cursor-not-allowed"
                  />
                  <p className="text-xs text-slate-500">Mã sinh viên do hệ thống trường quản lý tự động cấp.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Chuyên ngành đào tạo</label>
                  <input
                    type="text"
                    value={major}
                    onChange={(e) => setMajor(e.target.value)}
                    placeholder="Ví dụ: Kỹ thuật Phần mềm, Trí tuệ Nhân tạo..."
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Lớp sinh hoạt / khóa học</label>
                  <input
                    type="text"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Ví dụ: K26-CNTT01"
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Mã số giảng viên</label>
                  <input
                    type="text"
                    disabled
                    value={user.instructor_code || 'Chưa cấp'}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-700 cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Học hàm / học vị</label>
                  <input
                    type="text"
                    value={academicTitle}
                    onChange={(e) => setAcademicTitle(e.target.value)}
                    placeholder="Ví dụ: Tiến sĩ, Thạc sĩ, PGS.TS..."
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Khoa / viện Phụ Trách</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Ví dụ: Khoa Công nghệ Thông tin"
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Chuyên môn nghiên cứu</label>
                  <input
                    type="text"
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="Ví dụ: Trí tuệ nhân tạo, Khoa học dữ liệu..."
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">Giới thiệu bản thân & kinh nghiệm</label>
                  <textarea
                    rows={4}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Mô tả quá trình công tác, hướng nghiên cứu và các dự án tiêu biểu..."
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="py-2.5 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-ui disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 3: Security & password */}
        {activeTab === 'SECURITY' && (
          <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6 max-w-2xl">
            <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Lock className="w-4 h-4 text-brand-600" />
              Đổi mật khẩu đăng nhập
            </h3>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Mật khẩu hiện tại <span className="text-red-500">*</span></label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Mật khẩu mới (Tối thiểu 8 ký tự) <span className="text-red-500">*</span></label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Xác nhận mật khẩu mới <span className="text-red-500">*</span></label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="py-2.5 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-ui disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Đang cập nhật...' : 'Xác nhận đổi mật khẩu'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 4: Academics & analytics (Revamped for Student & instructor) */}
        {activeTab === 'ACADEMICS' && (
          <div className="space-y-8">
            {loadingAcademics ? (
              <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
                <div className="w-10 h-10 border-4 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                <p className="text-slate-500 font-medium">Đang tổng hợp dữ liệu học tập & giảng dạy...</p>
              </div>
            ) : user.role === 'STUDENT' ? (
              /* STUDENT ACADEMICS VIEW */
              <>
                {/* Metrics Overview */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div className="bg-gradient-to-br from-brand-600 to-indigo-700 rounded-3xl p-6 text-white shadow-lg shadow-brand-500/10">
                    <div className="flex items-center justify-between opacity-80 mb-2">
                      <span className="text-xs font-bold">Điểm Trung Bình (GPA)</span>
                      <Award className="w-5 h-5" />
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold">
                        {academicsData?.summary?.gpa10 ?? academicsData?.summary?.cumulativeGpa10 ?? '0.00'}
                      </span>
                      <span className="text-xs opacity-70">/ 10</span>
                      <span className="ml-auto text-lg font-bold bg-white/20 px-2 py-0.5 rounded-lg">
                        {academicsData?.summary?.gpa4 ?? academicsData?.summary?.cumulativeGpa4 ?? '0.00'} / 4.0
                      </span>
                    </div>
                    <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                      <span>Xếp loại:</span>
                      <span className="font-bold bg-emerald-400/20 text-emerald-200 px-2.5 py-0.5 rounded-full">
                        {academicsData?.summary?.ranking || 'Chưa xếp loại'}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                      <span className="text-xs font-bold">Tín chỉ tích lũy</span>
                      <BookCheck className="w-5 h-5 text-emerald-600" />
                    </div>
                    <div className="text-3xl font-bold text-slate-800">
                      {academicsData?.summary?.totalPassedCredits ?? 0}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Tổng số tín chỉ hoàn thành</p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                      <span className="text-xs font-bold">Khóa học đã đăng ký</span>
                      <BookOpen className="w-5 h-5 text-blue-600" />
                    </div>
                    <div className="text-3xl font-bold text-slate-800">
                      {academicsData?.summary?.totalCourses ?? 0}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">
                      Đã qua môn: <span className="font-bold text-emerald-600">
                        {academicsData?.summary?.gradedCoursesCount ?? academicsData?.summary?.completedCourses ?? 0}
                      </span>
                    </p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                      <span className="text-xs font-bold">Tỷ lệ hoàn thành</span>
                      <TrendingUp className="w-5 h-5 text-purple-600" />
                    </div>
                    <div className="text-3xl font-bold text-slate-800">
                      {academicsData?.summary?.totalCourses > 0
                        ? Math.round(
                            ((academicsData.summary.gradedCoursesCount ?? academicsData.summary.completedCourses ?? 0) /
                              academicsData.summary.totalCourses) *
                              100
                          )
                        : 0}%
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
                      <div
                        className="bg-purple-600 h-full rounded-full transition-bar"
                        style={{
                          width: `${
                            academicsData?.summary?.totalCourses > 0
                              ? Math.round(
                                  ((academicsData.summary.gradedCoursesCount ?? academicsData.summary.completedCourses ?? 0) /
                                    academicsData.summary.totalCourses) *
                                    100
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Academic Transcript Table */}
                <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
                  <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        <Award className="w-5 h-5 text-brand-600" />
                        Bảng điểm học tập chi tiết
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Cơ cấu tính điểm chuẩn: Đánh giá quá trình (20%) + Thi giữa kỳ (30%) + Thi cuối kỳ (50%)
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm tabular-nums">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 text-xs font-bold border-b border-slate-100">
                          <th className="py-3.5 px-4">Mã môn</th>
                          <th className="py-3.5 px-4 min-w-[200px]">Tên học phần / khóa học</th>
                          <th className="py-3.5 px-3 text-center">Tín chỉ</th>
                          <th className="py-3.5 px-3 text-center">Quá Trình (20%)</th>
                          <th className="py-3.5 px-3 text-center">Giữa Kỳ (30%)</th>
                          <th className="py-3.5 px-3 text-center">Cuối Kỳ (50%)</th>
                          <th className="py-3.5 px-3 text-center">Thang 10</th>
                          <th className="py-3.5 px-3 text-center">Điểm chữ</th>
                          <th className="py-3.5 px-3 text-center">Thang 4</th>
                          <th className="py-3.5 px-4 text-center">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {academicsData?.courses && academicsData.courses.length > 0 ? (
                          academicsData.courses.map((c: any) => {
                            const courseCode = c.course_code || c.code || (c.course_id ? `CRS-${c.course_id.slice(0, 5)}` : '—');
                            const courseTitle = c.course_title || c.title || 'Khóa học';
                            const instructorName = c.instructor?.full_name || c.instructor_name || 'Giảng viên';
                            const regScore = c.calculation?.regularAvg ?? c.regular_score;
                            const midScore = c.calculation?.midtermScore ?? c.midterm_score;
                            const finScore = c.calculation?.finalExamScore ?? c.final_score;
                            const finalWeighted = c.calculation?.finalScore ?? c.weighted_final;
                            const letterGrade = c.conversion?.letter ?? c.letter_grade;
                            const gpaValue = c.conversion?.gpa4 ?? c.gpa4;
                            const isPassed = c.conversion?.isPassed ?? c.is_passed ?? false;
                            const isPending = c.calculation?.isPendingFinal ?? false;

                            return (
                              <tr key={c.course_id} className="hover:bg-slate-50/70 transition-colors">
                                <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-500">
                                  {courseCode}
                                </td>
                                <td className="py-3.5 px-4">
                                  <Link
                                    href={`/courses/${c.course_id}`}
                                    className="font-bold text-slate-900 hover:text-brand-600 transition-colors line-clamp-1"
                                  >
                                    {courseTitle}
                                  </Link>
                                  <span className="text-xs text-slate-500">GV: {instructorName}</span>
                                </td>
                                <td className="py-3.5 px-3 text-center font-semibold text-slate-700">{c.credits || 3}</td>
                                <td className="py-3.5 px-3 text-center font-mono">
                                  {regScore !== null && regScore !== undefined ? regScore : '—'}
                                </td>
                                <td className="py-3.5 px-3 text-center font-mono">
                                  {midScore !== null && midScore !== undefined ? midScore : '—'}
                                </td>
                                <td className="py-3.5 px-3 text-center font-mono">
                                  {finScore !== null && finScore !== undefined ? finScore : '—'}
                                </td>
                                <td className="py-3.5 px-3 text-center font-mono font-bold text-brand-600">
                                  {finalWeighted !== null && finalWeighted !== undefined ? (
                                    finalWeighted
                                  ) : isPending ? (
                                    <span className="text-amber-600 text-xs font-bold">Chờ thi CK</span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="py-3.5 px-3 text-center font-bold">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-xs ${
                                      letterGrade === 'A'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : letterGrade?.startsWith('B')
                                        ? 'bg-blue-100 text-blue-700'
                                        : letterGrade?.startsWith('C')
                                        ? 'bg-amber-100 text-amber-700'
                                        : letterGrade === 'F'
                                        ? 'bg-red-100 text-red-700'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {letterGrade || '—'}
                                  </span>
                                </td>
                                <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-700">
                                  {gpaValue != null && !isNaN(Number(gpaValue)) ? Number(gpaValue).toFixed(1) : '—'}
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <span
                                    className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${
                                      isPassed
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : 'bg-red-50 text-red-700 border border-red-200'
                                    }`}
                                  >
                                    {isPassed ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Đạt
                                      </>
                                    ) : (
                                      <>
                                        <AlertCircle className="w-3.5 h-3.5" /> Chưa đạt
                                      </>
                                    )}
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={10} className="py-8 text-center text-slate-500">
                              Chưa có dữ liệu bảng điểm nào được ghi nhận.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Gợi ý học tiếp: dữ liệu thật từ ai-service (trước đây là 3 đoạn chữ viết cố định). */}
                <div className="bg-gradient-to-r from-indigo-50/50 via-purple-50/40 to-blue-50/50 border border-indigo-100 rounded-3xl p-6 sm:p-8">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2.5 bg-indigo-600 text-white rounded-2xl shadow-md shadow-indigo-500/20">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <h4 className="text-base font-bold text-slate-900">Gợi ý học tập từ AI</h4>
                  </div>
                  <LearningPathWidget limit={3} compact />
                </div>
              </>
            ) : (
              /* INSTRUCTOR ANALYTICS VIEW */
              <>
                {/* Teaching Overview Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div className="bg-gradient-to-br from-brand-600 to-indigo-700 rounded-3xl p-6 text-white shadow-lg shadow-brand-500/10">
                    <div className="flex items-center justify-between opacity-80 mb-2">
                      <span className="text-xs font-bold">Học viên quản lý</span>
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="text-3xl font-bold">{academicsData?.overallStats?.totalStudents ?? 0}</div>
                    <p className="text-xs opacity-80 mt-2">
                      Phụ trách qua {academicsData?.overallStats?.totalCourses ?? 0} lớp học phần
                    </p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                      <span className="text-xs font-bold">Điểm Trung Bình Chung</span>
                      <Award className="w-5 h-5 text-emerald-600" />
                    </div>
                    <div className="text-3xl font-bold text-slate-800">
                      {academicsData?.overallStats?.overallAverageGrade ?? '0.00'}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Tính trên toàn bộ các lớp giảng dạy</p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                      <span className="text-xs font-bold">Tỷ lệ đạt toàn khóa</span>
                      <TrendingUp className="w-5 h-5 text-blue-600" />
                    </div>
                    <div className="text-3xl font-bold text-emerald-600">
                      {academicsData?.overallStats?.overallPassRate ?? 0}%
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full transition-bar"
                        style={{ width: `${academicsData?.overallStats?.overallPassRate ?? 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-500 mb-2">
                      <span className="text-xs font-bold">Cần chú ý đặc biệt</span>
                      <ShieldAlert className="w-5 h-5 text-amber-500" />
                    </div>
                    <div className="text-3xl font-bold text-amber-600">
                      {academicsData?.atRiskStudents?.length ?? 0}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Học viên có điểm &lt; 5.0 hoặc tiến độ chậm</p>
                  </div>
                </div>

                {/* Course-by-course Performance */}
                <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
                  <div className="p-6 border-b border-slate-100">
                    <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-brand-600" />
                      Thống kê kết quả giảng dạy theo từng lớp học
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm tabular-nums">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 text-xs font-bold border-b border-slate-100">
                          <th className="py-3.5 px-4">Lớp / khóa học</th>
                          <th className="py-3.5 px-3 text-center">Sĩ số</th>
                          <th className="py-3.5 px-3 text-center">Đã đạt</th>
                          <th className="py-3.5 px-3 text-center">Chưa đạt</th>
                          <th className="py-3.5 px-3 text-center">Tỷ lệ đạt</th>
                          <th className="py-3.5 px-3 text-center">Điểm TB Lớp</th>
                          <th className="py-3.5 px-4 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {academicsData?.courses && academicsData.courses.length > 0 ? (
                          academicsData.courses.map((c: any) => {
                            const courseId = c.id || c.course_id || '';
                            const courseTitle = c.title || c.course_title || 'Khóa học';
                            const courseCode = c.code || c.course_code || (courseId ? courseId.slice(0, 8) : '—');
                            const totalEnrolled = c.total_enrolled ?? c._count?.enrollments ?? 0;
                            const passedCount = c.passed_count ?? 0;
                            const failedCount = c.failed_count ?? 0;
                            const passRate = c.pass_rate ?? 0;
                            const avgGrade = c.average_grade ?? c.average_score ?? '0.00';

                            return (
                              <tr key={courseId} className="hover:bg-slate-50/70 transition-colors">
                                <td className="py-3.5 px-4">
                                  <Link
                                    href={`/courses/${courseId}`}
                                    className="font-bold text-slate-900 hover:text-brand-600 transition-colors"
                                  >
                                    {courseTitle}
                                  </Link>
                                  <span className="block text-xs font-mono text-slate-500">{courseCode}</span>
                                </td>
                                <td className="py-3.5 px-3 text-center font-bold text-slate-700">{totalEnrolled}</td>
                                <td className="py-3.5 px-3 text-center font-bold text-emerald-600">{passedCount}</td>
                                <td className="py-3.5 px-3 text-center font-bold text-red-500">{failedCount}</td>
                                <td className="py-3.5 px-3 text-center">
                                  <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                                    {passRate}%
                                  </span>
                                </td>
                                <td className="py-3.5 px-3 text-center font-mono font-bold text-brand-600">
                                  {avgGrade}
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <Link
                                    href={`/courses/${courseId}`}
                                    className="inline-flex items-center gap-1 text-xs font-bold text-brand-600 hover:text-brand-700 bg-brand-50 hover:bg-brand-100 px-3 py-1.5 rounded-xl transition-ui"
                                  >
                                    Ma trận điểm <ChevronRight className="w-3.5 h-3.5" />
                                  </Link>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-500">
                              Chưa có lớp học nào có dữ liệu học tập.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* At-Risk Warning & high Achievers */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Early Warning Students */}
                  <div className="bg-white rounded-3xl border border-amber-200/80 p-6 shadow-sm">
                    <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
                      <div className="flex items-center gap-2">
                        <div className="p-2 bg-amber-100 text-amber-700 rounded-xl">
                          <AlertTriangle className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">Cảnh báo sớm: Học viên cần hỗ trợ</h4>
                          <p className="text-xs text-slate-500">Điểm số dưới 5.0 hoặc tiến độ dưới 30%</p>
                        </div>
                      </div>
                      <span className="text-xs font-bold bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full">
                        {academicsData?.atRiskStudents?.length || 0} học viên
                      </span>
                    </div>

                    <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                      {academicsData?.atRiskStudents && academicsData.atRiskStudents.length > 0 ? (
                        academicsData.atRiskStudents.map((st: any) => {
                          const studentId = st.student_id || st.student?.id || '';
                          const studentName = st.full_name || st.student?.full_name || 'Học viên';
                          const studentCode = st.student_code || st.student?.student_code || 'Chưa cấp mã';
                          const courseTitle = st.course_title || st.course?.title || '';
                          const studentScore = st.grade ?? st.final_score;
                          const studentProgress = st.progress ?? st.progress_percentage ?? 0;

                          return (
                            <div
                              key={`${st.course_id}-${studentId}`}
                              className="p-3 bg-amber-50/50 hover:bg-amber-50 rounded-2xl border border-amber-100 flex items-center justify-between transition-colors"
                            >
                              <div>
                                <Link
                                  href={`/profile/${studentId}`}
                                  className="text-sm font-bold text-slate-900 hover:text-brand-600 transition-colors block"
                                >
                                  {studentName}
                                </Link>
                                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                  <span>{studentCode}</span>
                                  <span>•</span>
                                  <span className="line-clamp-1">{courseTitle}</span>
                                </div>
                              </div>
                              <div className="text-right flex items-center gap-3">
                                <div>
                                  <span className="text-xs font-bold text-red-600 block">
                                    {studentScore !== null && studentScore !== undefined ? `${studentScore} đ` : 'Chưa có điểm'}
                                  </span>
                                  <span className="text-xs text-slate-500">Tiến độ: {studentProgress}%</span>
                                </div>
                                <Link
                                  href={`/profile/${studentId}`}
                                  className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-500 hover:text-brand-600 hover:border-brand-200 shadow-sm"
                                  title="Xem hồ sơ học viên"
                                >
                                  <ChevronRight className="w-4 h-4" />
                                </Link>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-6 text-center text-xs text-slate-500">
                          Tuyệt vời! Không có học viên nào nằm trong danh sách cần cảnh báo sớm.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Top Students Roster */}
                  <div className="bg-white rounded-3xl border border-emerald-200/80 p-6 shadow-sm">
                    <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
                      <div className="flex items-center gap-2">
                        <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                          <Award className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">Bảng vinh danh: Học viên xuất sắc</h4>
                          <p className="text-xs text-slate-500">Điểm tổng kết từ 8.5 trở lên</p>
                        </div>
                      </div>
                      <span className="text-xs font-bold bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full">
                        {academicsData?.topStudents?.length || 0} học viên
                      </span>
                    </div>

                    <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                      {academicsData?.topStudents && academicsData.topStudents.length > 0 ? (
                        academicsData.topStudents.map((st: any) => {
                          const studentId = st.student_id || st.student?.id || '';
                          const studentName = st.full_name || st.student?.full_name || 'Học viên';
                          const studentCode = st.student_code || st.student?.student_code || 'Chưa cấp mã';
                          const courseTitle = st.course_title || st.course?.title || '';
                          const studentScore = st.grade ?? st.final_score;

                          return (
                            <div
                              key={`${st.course_id}-${studentId}`}
                              className="p-3 bg-emerald-50/50 hover:bg-emerald-50 rounded-2xl border border-emerald-100 flex items-center justify-between transition-colors"
                            >
                              <div>
                                <Link
                                  href={`/profile/${studentId}`}
                                  className="text-sm font-bold text-slate-900 hover:text-brand-600 transition-colors block"
                                >
                                  {studentName}
                                </Link>
                                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                  <span>{studentCode}</span>
                                  <span>•</span>
                                  <span className="line-clamp-1">{courseTitle}</span>
                                </div>
                              </div>
                              <div className="text-right flex items-center gap-3">
                                <span className="text-sm font-bold text-emerald-600 bg-white px-2.5 py-1 rounded-xl border border-emerald-200 shadow-sm">
                                  {studentScore !== null && studentScore !== undefined ? `${studentScore} đ` : '—'}
                                </span>
                                <Link
                                  href={`/profile/${studentId}`}
                                  className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-500 hover:text-brand-600 hover:border-brand-200 shadow-sm"
                                  title="Xem hồ sơ học viên"
                                >
                                  <ChevronRight className="w-4 h-4" />
                                </Link>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-6 text-center text-xs text-slate-500">
                          Chưa có học viên nào đạt mốc điểm xuất sắc (&ge; 8.5).
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* CHANGE EMAIL MODAL (#23) */}
      {showChangeEmailModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 animate-pop duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                {emailOtpStep === 'OTP' ? <KeyRound className="w-4 h-4 text-brand-600" /> : <Mail className="w-4 h-4 text-brand-600" />}
                {emailOtpStep === 'OTP' ? 'Xác thực OTP' : 'Đổi email'}
              </h3>
              <button onClick={resetChangeEmailModal} className="p-1 text-slate-500 hover:text-slate-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            {emailChangeError && (
              <div className="mt-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                {emailChangeError}
              </div>
            )}

            {emailOtpStep === 'INPUT' ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-slate-500">
                  Mã xác thực 6 số sẽ gửi đến email mới.
                </p>
                <input
                  type="email"
                  value={newEmailInput}
                  onChange={(e) => setNewEmailInput(e.target.value)}
                  placeholder="email-moi@example.com"
                  autoFocus
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
                <button
                  onClick={handleSendEmailOtp}
                  disabled={emailChangeLoading || !newEmailInput.trim()}
                  className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-ui"
                >
                  {emailChangeLoading ? 'Đang gửi...' : 'Gửi mã xác thực'}
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-4 text-center">
                <p className="text-xs text-slate-500">
                  Mã xác thực đã được gửi đến <span className="font-bold text-slate-700">{newEmailInput}</span>
                </p>
                <OtpInput
                  value={emailOtpDigits}
                  onChange={setEmailOtpDigits}
                  onComplete={handleVerifyEmailOtp}
                  disabled={emailChangeLoading || emailOtpCountdown <= 0}
                />
                <p className="text-xs text-slate-500">
                  {emailOtpCountdown > 0 ? `Mã hết hạn sau ${formatOtpTime(emailOtpCountdown)}` : 'Mã đã hết hạn.'}
                </p>
                <button
                  onClick={() => handleVerifyEmailOtp(emailOtpDigits.join(''))}
                  disabled={emailChangeLoading || emailOtpDigits.some((d) => !d)}
                  className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-ui"
                >
                  {emailChangeLoading ? 'Đang xác thực...' : 'Xác nhận'}
                </button>
                <button
                  onClick={handleSendEmailOtp}
                  disabled={emailResendCooldown > 0 || emailChangeLoading}
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:text-slate-400 disabled:cursor-not-allowed"
                >
                  {emailResendCooldown > 0 ? `Gửi lại mã (${emailResendCooldown}s)` : 'Gửi lại mã'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
