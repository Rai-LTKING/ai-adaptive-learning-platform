'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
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
} from 'lucide-react';
import MediaUploadInput from '../../components/MediaUploadInput';

export default function ProfilePage() {
  const router = useRouter();
  const { user, updateProfile, changePassword, isLoading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<'PERSONAL' | 'PROFESSIONAL' | 'SECURITY' | 'ACADEMICS'>('PERSONAL');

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
            Kết Quả Học Tập & Phân Tích AI
          </button>
        </div>

        {/* Feedback alerts */}
        {error && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1">{error}</div>
          </div>
        )}

        {successMsg && (
          <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-medium flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="flex-1">{successMsg}</div>
          </div>
        )}

        {/* Tab 1: Personal Info Form */}
        {activeTab === 'PERSONAL' && (
          <form onSubmit={handleUpdateProfile} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Họ Và Tên
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Địa Chỉ Email (Đã liên kết)
                </label>
                <input
                  type="email"
                  disabled
                  value={user.email || ''}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-500 cursor-not-allowed"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">Email được quản lý qua xác thực OTP bảo mật</span>
              </div>

              {user.student_code && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Mã Số Học Viên (Student ID)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={user.student_code}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-600 cursor-not-allowed"
                  />
                  <span className="text-[11px] text-slate-400 mt-1 block">Mã số sinh viên do nhà trường cấp, không được tự ý sửa</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Số Điện Thoại
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="ví dụ: 0901234567"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Ngày Sinh
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Giới Tính
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Địa Chỉ Liên Hệ
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Địa chỉ cư trú"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="sm:col-span-2">
                <MediaUploadInput
                  label="Ảnh Đại Diện (Avatar)"
                  type="image"
                  folder="avatars"
                  value={avatarUrl}
                  onChange={(url) => setAvatarUrl(url)}
                  placeholder="https://... hoặc tải ảnh chân dung từ thiết bị"
                  helperText="Tải ảnh chân dung từ máy tính hoặc dán liên kết ảnh trực tiếp"
                />
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={loading}
                className="py-3 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-all disabled:opacity-60"
              >
                {loading ? 'Đang lưu...' : 'Lưu Thay Đổi Thông Tin'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Professional / Student Academic Info Form */}
        {activeTab === 'PROFESSIONAL' && user.role === 'STUDENT' && (
          <form onSubmit={handleUpdateProfile} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Chuyên Ngành Học
                </label>
                <input
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  placeholder="ví dụ: Kỹ thuật Phần mềm, Trí tuệ Nhân tạo"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Lớp Sinh Hoạt
                </label>
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="ví dụ: DHKTPM18A"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={loading}
                className="py-3 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-all disabled:opacity-60"
              >
                {loading ? 'Đang lưu...' : 'Lưu Thông Tin Học Vụ'}
              </button>
            </div>
          </form>
        )}

        {activeTab === 'PROFESSIONAL' && user.role === 'INSTRUCTOR' && (
          <form onSubmit={handleUpdateProfile} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Khoa / Viện Giảng Dạy
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="ví dụ: Khoa Công nghệ Thông tin"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Học Vị / Học Hàm
                </label>
                <input
                  type="text"
                  value={academicTitle}
                  onChange={(e) => setAcademicTitle(e.target.value)}
                  placeholder="ví dụ: Tiến sĩ, Thạc sĩ, Phó Giáo sư"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Lĩnh Vực Chuyên Môn
                </label>
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder="ví dụ: Hệ thống phân tán, Microservices, RAG LLM"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Tiểu Sử (Bio)
                </label>
                <textarea
                  rows={4}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tóm tắt quá trình công tác, nghiên cứu khoa học..."
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={loading}
                className="py-3 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-all disabled:opacity-60"
              >
                {loading ? 'Đang lưu...' : 'Lưu Thông Tin Giảng Dạy'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 3: Security & Change Password */}
        {activeTab === 'SECURITY' && (
          <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6 max-w-xl">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Mật Khẩu Hiện Tại
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full pl-10 pr-11 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Mật Khẩu Mới (Tối thiểu 8 ký tự, có chữ hoa, số, ký tự đặc biệt)
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Xác Nhận Mật Khẩu Mới
              </label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="py-3 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-sm shadow-md shadow-brand-500/20 transition-all disabled:opacity-60"
              >
                {loading ? 'Đang cập nhật mật khẩu...' : 'Xác Nhận Đổi Mật Khẩu'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 4: Academics & AI Analytics */}
        {activeTab === 'ACADEMICS' && (
          <div className="space-y-8">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">GPA Thang 10</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Giỏi
                  </span>
                </div>
                <div className="text-2xl font-black text-slate-900">8.45<span className="text-xs text-slate-400 font-semibold"> / 10.0</span></div>
                <p className="text-[11px] text-slate-500">Điểm trung bình tích lũy</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">GPA Thang 4.0</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-blue-50 text-blue-700 border border-blue-200">
                    B+
                  </span>
                </div>
                <div className="text-2xl font-black text-slate-900">3.42<span className="text-xs text-slate-400 font-semibold"> / 4.0</span></div>
                <p className="text-[11px] text-slate-500">Quy đổi hệ 4 tín chỉ</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">Tín Chỉ Hoàn Thành</span>
                  <BookCheck className="w-4 h-4 text-brand-600" />
                </div>
                <div className="text-2xl font-black text-slate-900">16<span className="text-xs text-slate-400 font-semibold"> / 130 tín</span></div>
                <p className="text-[11px] text-slate-500">Tiến độ đào tạo: 12.3%</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">Chuỗi Học Tập</span>
                  <Flame className="w-4 h-4 text-amber-500" />
                </div>
                <div className="text-2xl font-black text-amber-600 flex items-center gap-1.5">
                  14 <span className="text-xs text-slate-500 font-bold">ngày liên tục 🔥</span>
                </div>
                <p className="text-[11px] text-slate-500">Duy trì streak xuất sắc</p>
              </div>
            </div>

            {/* Academic Transcript Table */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Award className="w-5 h-5 text-brand-600" />
                    Bảng Điểm Học Tập Chi Tiết
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">Kết quả đánh giá quá trình, bài tập và điểm tổng kết học phần</p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3.5 px-4">Môn Học / Học Phần</th>
                      <th className="py-3.5 px-3 text-center">Mã HP</th>
                      <th className="py-3.5 px-3 text-center">Quá Trình (10%)</th>
                      <th className="py-3.5 px-3 text-center">Bài Tập (30%)</th>
                      <th className="py-3.5 px-3 text-center">Thi / Quiz (60%)</th>
                      <th className="py-3.5 px-3 text-center">Điểm Hệ 10</th>
                      <th className="py-3.5 px-3 text-center">Điểm Chữ</th>
                      <th className="py-3.5 px-3 text-center">Trạng Thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-slate-900 block">Kiến Trúc Microservices & Cloud Native</span>
                        <span className="text-[10px] text-slate-500">Giảng viên hướng dẫn: TS. Nguyễn Văn A</span>
                      </td>
                      <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-700">INT3306</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">9.5</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">8.8</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">8.5</td>
                      <td className="py-3.5 px-3 text-center font-black text-emerald-600 text-sm">8.7</td>
                      <td className="py-3.5 px-3 text-center font-black text-slate-900">A</td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Đạt
                        </span>
                      </td>
                    </tr>

                    <tr className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-slate-900 block">Lập Trình Web Nâng Cao với Next.js & TypeScript</span>
                        <span className="text-[10px] text-slate-500">Giảng viên hướng dẫn: ThS. Trần Thị B</span>
                      </td>
                      <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-700">WEB204</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">9.0</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">8.5</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">8.0</td>
                      <td className="py-3.5 px-3 text-center font-black text-emerald-600 text-sm">8.3</td>
                      <td className="py-3.5 px-3 text-center font-black text-slate-900">B+</td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Đạt
                        </span>
                      </td>
                    </tr>

                    <tr className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-slate-900 block">Nhập Môn Học Máy & Trí Tuệ Nhân Tạo (AI/ML)</span>
                        <span className="text-[10px] text-slate-500">Giảng viên hướng dẫn: TS. Lê Văn C</span>
                      </td>
                      <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-700">AI101</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">9.5</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">8.2</td>
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">8.5</td>
                      <td className="py-3.5 px-3 text-center font-black text-emerald-600 text-sm">8.5</td>
                      <td className="py-3.5 px-3 text-center font-black text-slate-900">A</td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Đạt
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* AI Learning Analytics Preview Card (Tuần 8 Preview) */}
            <div className="bg-gradient-to-br from-indigo-900 via-slate-900 to-slate-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-indigo-800/40 space-y-6 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-96 h-96 bg-brand-500/10 rounded-full blur-3xl pointer-events-none" />
              
              {/* Header Preview Badge */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center border border-indigo-400/30">
                    <BrainCircuit className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-black tracking-tight text-white">
                        AI Learning Analytics & Năng Lực Học Tập
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/30 text-indigo-200 border border-indigo-400/30">
                        Tuần 8 Preview
                      </span>
                    </div>
                    <p className="text-xs text-indigo-200/70 mt-0.5">
                      Phân tích hành vi học tập, dự báo rủi ro học tập và gợi ý lộ trình thích ứng
                    </p>
                  </div>
                </div>

                <span className="text-[11px] text-indigo-300 font-mono bg-white/5 px-3 py-1 rounded-xl border border-white/10">
                  Analytics-Service • v1.0
                </span>
              </div>

              {/* Skills Breakdown Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Skill Matrix */}
                <div className="space-y-3 bg-white/5 p-5 rounded-2xl border border-white/10">
                  <h4 className="text-xs font-black text-indigo-200 uppercase tracking-wider flex items-center gap-1.5">
                    <Target className="w-4 h-4 text-indigo-400" />
                    Đo Lường Năng Lực Chuyên Môn (Adaptive Skill Index)
                  </h4>

                  <div className="space-y-2.5 text-xs">
                    <div>
                      <div className="flex justify-between py-1 font-medium">
                        <span className="text-slate-300">Tư Duy Kiến Trúc & Backend</span>
                        <span className="font-bold text-indigo-300">88% (Thành thạo)</span>
                      </div>
                      <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-indigo-500 to-brand-400 rounded-full" style={{ width: '88%' }} />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between py-1 font-medium">
                        <span className="text-slate-300">Logic Thuật Toán & Cơ Sở Dữ Liệu</span>
                        <span className="font-bold text-emerald-300">92% (Xuất sắc)</span>
                      </div>
                      <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full" style={{ width: '92%' }} />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between py-1 font-medium">
                        <span className="text-slate-300">Giải Quyết Vấn Đề (Problem Solving)</span>
                        <span className="font-bold text-amber-300">82% (Khá - Tốt)</span>
                      </div>
                      <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-amber-500 to-yellow-400 rounded-full" style={{ width: '82%' }} />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between py-1 font-medium">
                        <span className="text-slate-300">Kỹ Năng Tự Học & Khám Phá Tài Liệu</span>
                        <span className="font-bold text-purple-300">85% (Tốt)</span>
                      </div>
                      <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-purple-500 to-pink-400 rounded-full" style={{ width: '85%' }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Risk and Trajectory */}
                <div className="space-y-4">
                  {/* Dropout Risk Forecast */}
                  <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 flex items-start gap-3">
                    <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <h5 className="text-xs font-bold text-emerald-300">
                        Chỉ Số Cảnh Báo Sớm: 96% An Toàn (Nguy Cơ Thấp)
                      </h5>
                      <p className="text-[11px] text-emerald-200/70 mt-0.5 leading-relaxed">
                        Mô hình dự báo của hệ thống đánh giá bạn hoàn thành đúng hạn 100% bài tập và có tần suất tương tác bài học đều đặn. Không phát hiện nguy cơ học vụ.
                      </p>
                    </div>
                  </div>

                  {/* AI Recommendation */}
                  <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-start gap-3">
                    <Lightbulb className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <h5 className="text-xs font-bold text-amber-300">
                        Khuyến Nghị Lộ Trình Thích Ứng (Personalized Recommendation)
                      </h5>
                      <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                        Bạn đã nắm vững các kiến thức căn bản của microservices. Hãy thử sức với bài toán Message Queue (Kafka/RabbitMQ) và tối ưu hóa bộ nhớ đệm Redis để nâng cao điểm đánh giá năng lực.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
