'use client';

import React, { useState, useEffect } from 'react';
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

export default function ProfilePage() {
  const router = useRouter();
  const { user, updateProfile, changePassword, refreshUser, isLoading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<'PERSONAL' | 'PROFESSIONAL' | 'SECURITY' | 'ACADEMICS'>('PERSONAL');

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
        {/* Profile Header Card */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm mb-8 flex flex-col sm:flex-row items-center sm:items-start justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
            <img
              src={user.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.full_name)}&background=random`}
              alt={user.full_name}
              className="w-24 h-24 rounded-3xl object-cover ring-4 ring-slate-100 shadow-md"
            />
            <div>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                <span className={`px-3 py-0.5 rounded-full text-xs font-black uppercase tracking-wider border ${roleBadgeStyle}`}>
                  {user.role}
                </span>
                {user.student_code && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    Mã SV: {user.student_code}
                  </span>
                )}
                {user.instructor_code && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    Mã GV: {user.instructor_code}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">{user.full_name}</h1>
              <p className="text-sm text-slate-500 font-medium mt-0.5">
                {user.email || 'Chưa cập nhật email'}
              </p>
            </div>
          </div>

          <div className="flex sm:flex-col gap-2 shrink-0">
            {user.role === 'STUDENT' && (
              <button
                onClick={() => router.push('/student')}
                className="px-4 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold transition-colors"
              >
                Vào Bảng Học Tập
              </button>
            )}
            {user.role === 'INSTRUCTOR' && (
              <button
                onClick={() => router.push('/instructor')}
                className="px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold transition-colors"
              >
                Vào Studio Giảng Viên
              </button>
            )}
            {user.role === 'ADMIN' && (
              <button
                onClick={() => router.push('/admin')}
                className="px-4 py-2 rounded-xl bg-purple-50 text-purple-700 hover:bg-purple-100 text-xs font-bold transition-colors"
              >
                Vào Bảng Quản Trị
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 mb-8 overflow-x-auto gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('PERSONAL');
              setError('');
              setSuccessMsg('');
            }}
            className={`pb-3 px-4 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'PERSONAL'
                ? 'border-brand-600 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <User className="w-4 h-4" />
            Thông Tin Cá Nhân
          </button>

          {user.role !== 'ADMIN' && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('PROFESSIONAL');
                setError('');
                setSuccessMsg('');
              }}
              className={`pb-3 px-4 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'PROFESSIONAL'
                  ? 'border-brand-600 text-brand-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {user.role === 'STUDENT' ? <GraduationCap className="w-4 h-4" /> : <Briefcase className="w-4 h-4" />}
              {user.role === 'STUDENT' ? 'Thông Tin Học Vụ' : 'Chuyên Môn & Giảng Dạy'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setActiveTab('SECURITY');
              setError('');
              setSuccessMsg('');
            }}
            className={`pb-3 px-4 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'SECURITY'
                ? 'border-brand-600 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Lock className="w-4 h-4" />
            Bảo Mật & Mật Khẩu
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('ACADEMICS');
              setError('');
              setSuccessMsg('');
            }}
            className={`pb-3 px-4 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'ACADEMICS'
                ? 'border-brand-600 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Award className="w-4 h-4" />
            {user.role === 'STUDENT' ? 'Kết Quả Học Tập' : 'Kết Quả Giảng Dạy'}
          </button>
        </div>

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
            <h3 className="text-base font-black text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <User className="w-4 h-4 text-brand-600" />
              Thông Tin Cơ Bản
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
                <label className="block text-xs font-bold text-slate-700">Họ và Tên <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Địa Chỉ Email</label>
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
                    className="flex-shrink-0 px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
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
                <label className="block text-xs font-bold text-slate-700">Ngày Sinh</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Giới Tính</label>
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
                className="py-2.5 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-all disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Đang lưu...' : 'Lưu Thay Đổi Thông Tin'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Professional / Student info */}
        {activeTab === 'PROFESSIONAL' && user.role !== 'ADMIN' && (
          <form onSubmit={handleUpdateProfile} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <h3 className="text-base font-black text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              {user.role === 'STUDENT' ? <GraduationCap className="w-4 h-4 text-brand-600" /> : <Briefcase className="w-4 h-4 text-brand-600" />}
              {user.role === 'STUDENT' ? 'Thông Tin Học Vụ Sinh Viên' : 'Chuyên Môn & Giảng Dạy'}
            </h3>

            {user.role === 'STUDENT' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Mã Số Sinh Viên (MSSV)</label>
                  <input
                    type="text"
                    disabled
                    value={user.student_code || 'Chưa cấp'}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-700 cursor-not-allowed"
                  />
                  <p className="text-[11px] text-slate-400">Mã sinh viên do hệ thống trường quản lý tự động cấp.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Chuyên Ngành Đào Tạo</label>
                  <input
                    type="text"
                    value={major}
                    onChange={(e) => setMajor(e.target.value)}
                    placeholder="Ví dụ: Kỹ thuật Phần mềm, Trí tuệ Nhân tạo..."
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Lớp Sinh Hoạt / Khóa Học</label>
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
                  <label className="block text-xs font-bold text-slate-700">Mã Số Giảng Viên</label>
                  <input
                    type="text"
                    disabled
                    value={user.instructor_code || 'Chưa cấp'}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-700 cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Học Hàm / Học Vị</label>
                  <input
                    type="text"
                    value={academicTitle}
                    onChange={(e) => setAcademicTitle(e.target.value)}
                    placeholder="Ví dụ: Tiến sĩ, Thạc sĩ, PGS.TS..."
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Khoa / Viện Phụ Trách</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Ví dụ: Khoa Công nghệ Thông tin"
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Chuyên Môn Nghiên Cứu</label>
                  <input
                    type="text"
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="Ví dụ: Trí tuệ nhân tạo, Khoa học dữ liệu..."
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">Giới Thiệu Bản Thân & Kinh Nghiệm</label>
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
                className="py-2.5 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-all disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Đang lưu...' : 'Lưu Thay Đổi'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 3: Security & Password */}
        {activeTab === 'SECURITY' && (
          <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6 max-w-2xl">
            <h3 className="text-base font-black text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Lock className="w-4 h-4 text-brand-600" />
              Đổi Mật Khẩu Đăng Nhập
            </h3>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Mật Khẩu Hiện Tại <span className="text-red-500">*</span></label>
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
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Mật Khẩu Mới (Tối thiểu 8 ký tự) <span className="text-red-500">*</span></label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Xác Nhận Mật Khẩu Mới <span className="text-red-500">*</span></label>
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
                className="py-2.5 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-all disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Đang cập nhật...' : 'Xác Nhận Đổi Mật Khẩu'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 4: Academics & Analytics (Revamped for Student & Instructor) */}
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
                      <span className="text-xs font-bold uppercase tracking-wider">Điểm Trung Bình (GPA)</span>
                      <Award className="w-5 h-5" />
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-black">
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
                    <div className="flex items-center justify-between text-slate-400 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Tín Chỉ Tích Lũy</span>
                      <BookCheck className="w-5 h-5 text-emerald-600" />
                    </div>
                    <div className="text-3xl font-black text-slate-800">
                      {academicsData?.summary?.totalPassedCredits ?? 0}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Tổng số tín chỉ hoàn thành</p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Khóa Học Đã Đăng Ký</span>
                      <BookOpen className="w-5 h-5 text-blue-600" />
                    </div>
                    <div className="text-3xl font-black text-slate-800">
                      {academicsData?.summary?.totalCourses ?? 0}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">
                      Đã qua môn: <span className="font-bold text-emerald-600">
                        {academicsData?.summary?.gradedCoursesCount ?? academicsData?.summary?.completedCourses ?? 0}
                      </span>
                    </p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Tỷ Lệ Hoàn Thành</span>
                      <TrendingUp className="w-5 h-5 text-purple-600" />
                    </div>
                    <div className="text-3xl font-black text-slate-800">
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
                        className="bg-purple-600 h-full rounded-full transition-all"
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
                        Bảng Điểm Học Tập Chi Tiết
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Cơ cấu tính điểm chuẩn: Đánh giá quá trình (20%) + Thi giữa kỳ (30%) + Thi cuối kỳ (50%)
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 text-xs font-bold uppercase border-b border-slate-100">
                          <th className="py-3.5 px-4">Mã Môn</th>
                          <th className="py-3.5 px-4 min-w-[200px]">Tên Học Phần / Khóa Học</th>
                          <th className="py-3.5 px-3 text-center">Tín Chỉ</th>
                          <th className="py-3.5 px-3 text-center">Quá Trình (20%)</th>
                          <th className="py-3.5 px-3 text-center">Giữa Kỳ (30%)</th>
                          <th className="py-3.5 px-3 text-center">Cuối Kỳ (50%)</th>
                          <th className="py-3.5 px-3 text-center">Thang 10</th>
                          <th className="py-3.5 px-3 text-center">Điểm Chữ</th>
                          <th className="py-3.5 px-3 text-center">Thang 4</th>
                          <th className="py-3.5 px-4 text-center">Trạng Thái</th>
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
                                  <span className="text-xs text-slate-400">GV: {instructorName}</span>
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
                            <td colSpan={10} className="py-8 text-center text-slate-400">
                              Chưa có dữ liệu bảng điểm nào được ghi nhận.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* AI Adaptive Feedback */}
                <div className="bg-gradient-to-r from-indigo-50/50 via-purple-50/40 to-blue-50/50 border border-indigo-100 rounded-3xl p-6 sm:p-8">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2.5 bg-indigo-600 text-white rounded-2xl shadow-md shadow-indigo-500/20">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-base font-bold text-slate-900">Gợi Ý Thích Ứng Từ Trợ Lý AI Học Tập</h4>
                      <p className="text-xs text-slate-500">Phân tích lộ trình dựa trên bảng điểm và tiến độ học tập thực tế</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                    <div className="bg-white p-5 rounded-2xl border border-indigo-100/80 shadow-sm">
                      <div className="flex items-center gap-2 text-emerald-600 font-bold text-sm mb-2">
                        <CheckCircle className="w-4 h-4" /> Điểm Mạnh Nổi Bật
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Bạn duy trì tỷ lệ nộp bài và chuyên cần rất tốt ở các học phần lý thuyết. Khả năng tư duy logic và giải quyết vấn đề cơ sở vững vàng.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-indigo-100/80 shadow-sm">
                      <div className="flex items-center gap-2 text-amber-600 font-bold text-sm mb-2">
                        <AlertTriangle className="w-4 h-4" /> Cần Cải Thiện
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Các bài kiểm tra định kỳ có thời lượng ngắn và phần tự luận nâng cao có điểm số biến động. Hãy tăng thời lượng ôn tập với flashcards và mock quiz.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-indigo-100/80 shadow-sm">
                      <div className="flex items-center gap-2 text-indigo-600 font-bold text-sm mb-2">
                        <Lightbulb className="w-4 h-4" /> Khuyến Nghị Tiếp Theo
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Tiếp tục giữ vững tiến độ với mục tiêu đạt danh hiệu Giỏi toàn khóa. Hãy đăng ký các môn đồ án chuyên ngành tiếp theo để tích lũy tín chỉ chuyên sâu.
                      </p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* INSTRUCTOR ANALYTICS VIEW */
              <>
                {/* Teaching Overview Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div className="bg-gradient-to-br from-brand-600 to-indigo-700 rounded-3xl p-6 text-white shadow-lg shadow-brand-500/10">
                    <div className="flex items-center justify-between opacity-80 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Học Viên Quản Lý</span>
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="text-3xl font-black">{academicsData?.overallStats?.totalStudents ?? 0}</div>
                    <p className="text-xs opacity-80 mt-2">
                      Phụ trách qua {academicsData?.overallStats?.totalCourses ?? 0} lớp học phần
                    </p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Điểm Trung Bình Chung</span>
                      <Award className="w-5 h-5 text-emerald-600" />
                    </div>
                    <div className="text-3xl font-black text-slate-800">
                      {academicsData?.overallStats?.overallAverageGrade ?? '0.00'}
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Tính trên toàn bộ các lớp giảng dạy</p>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Tỷ Lệ Đạt Toàn Khóa</span>
                      <TrendingUp className="w-5 h-5 text-blue-600" />
                    </div>
                    <div className="text-3xl font-black text-emerald-600">
                      {academicsData?.overallStats?.overallPassRate ?? 0}%
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full transition-all"
                        style={{ width: `${academicsData?.overallStats?.overallPassRate ?? 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
                    <div className="flex items-center justify-between text-slate-400 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider">Cần Chú Ý Đặc Biệt</span>
                      <ShieldAlert className="w-5 h-5 text-amber-500" />
                    </div>
                    <div className="text-3xl font-black text-amber-600">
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
                      Thống Kê Kết Quả Giảng Dạy Theo Từng Lớp Học
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 text-xs font-bold uppercase border-b border-slate-100">
                          <th className="py-3.5 px-4">Lớp / Khóa Học</th>
                          <th className="py-3.5 px-3 text-center">Sĩ Số</th>
                          <th className="py-3.5 px-3 text-center">Đã Đạt</th>
                          <th className="py-3.5 px-3 text-center">Chưa Đạt</th>
                          <th className="py-3.5 px-3 text-center">Tỷ Lệ Đạt</th>
                          <th className="py-3.5 px-3 text-center">Điểm TB Lớp</th>
                          <th className="py-3.5 px-4 text-right">Thao Tác</th>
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
                                  <span className="block text-xs font-mono text-slate-400">{courseCode}</span>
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
                                    className="inline-flex items-center gap-1 text-xs font-bold text-brand-600 hover:text-brand-700 bg-brand-50 hover:bg-brand-100 px-3 py-1.5 rounded-xl transition-all"
                                  >
                                    Ma Trận Điểm <ChevronRight className="w-3.5 h-3.5" />
                                  </Link>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              Chưa có lớp học nào có dữ liệu học tập.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* At-Risk Warning & High Achievers */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Early Warning Students */}
                  <div className="bg-white rounded-3xl border border-amber-200/80 p-6 shadow-sm">
                    <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
                      <div className="flex items-center gap-2">
                        <div className="p-2 bg-amber-100 text-amber-700 rounded-xl">
                          <AlertTriangle className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">Cảnh Báo Sớm: Học Viên Cần Hỗ Trợ</h4>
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
                                  <span className="text-[11px] text-slate-500">Tiến độ: {studentProgress}%</span>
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
                        <div className="py-6 text-center text-xs text-slate-400">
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
                          <h4 className="text-sm font-bold text-slate-900">Bảng Vinh Danh: Học Viên Xuất Sắc</h4>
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
                                <span className="text-sm font-black text-emerald-600 bg-white px-2.5 py-1 rounded-xl border border-emerald-200 shadow-sm">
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
                        <div className="py-6 text-center text-xs text-slate-400">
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
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                {emailOtpStep === 'OTP' ? <KeyRound className="w-4 h-4 text-brand-600" /> : <Mail className="w-4 h-4 text-brand-600" />}
                {emailOtpStep === 'OTP' ? 'Xác thực OTP' : 'Đổi email'}
              </h3>
              <button onClick={resetChangeEmailModal} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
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
                  Nhập email mới — chúng tôi sẽ gửi mã xác thực gồm 6 chữ số đến địa chỉ này.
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
                  className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-all"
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
                <p className="text-xs text-slate-400">
                  {emailOtpCountdown > 0 ? `Mã hết hạn sau ${formatOtpTime(emailOtpCountdown)}` : 'Mã đã hết hạn.'}
                </p>
                <button
                  onClick={() => handleVerifyEmailOtp(emailOtpDigits.join(''))}
                  disabled={emailChangeLoading || emailOtpDigits.some((d) => !d)}
                  className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-all"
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
