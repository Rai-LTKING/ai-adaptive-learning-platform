'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../lib/auth-context';
import { fetchApi, fetchCollabApi } from '../../../lib/api';
import {
  User,
  Mail,
  Phone,
  Calendar,
  MapPin,
  Briefcase,
  GraduationCap,
  Award,
  BookOpen,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  BookCheck,
  Flame,
  Clock,
  Sparkles,
  Shield,
  Layers,
  ChevronRight,
  TrendingUp,
  MessageSquare,
} from 'lucide-react';

export default function UserPublicProfilePage() {
  const params = useParams();
  const router = useRouter();
  const { user: currentUser, isLoading: authLoading } = useAuth();
  const userId = params?.id as string;

  const [targetUser, setTargetUser] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'COURSES' | 'ACADEMICS'>('OVERVIEW');
  const [startingChat, setStartingChat] = useState(false);

  const handleStartChat = async () => {
    setStartingChat(true);
    try {
      const res = await fetchCollabApi('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: userId }),
      });
      if (res.success && res.data) {
        router.push(`/messages?conversation=${res.data.id}`);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setStartingChat(false);
    }
  };

  // Academic transcript data (if viewing a student and authorized)
  const [transcript, setTranscript] = useState<any>(null);
  const [loadingTranscript, setLoadingTranscript] = useState<boolean>(false);

  // If viewing self, redirect to /profile
  useEffect(() => {
    if (currentUser && userId && currentUser.id === userId) {
      router.replace('/profile');
    }
  }, [currentUser, userId, router]);

  // Load target user profile
  useEffect(() => {
    if (authLoading) return;
    if (!currentUser) {
      router.push('/login');
      return;
    }

    const loadProfile = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchApi(`/auth/profile/${userId}`);
        if (res.success && res.data?.profile) {
          setTargetUser(res.data.profile);
        } else {
          setError(res.message || 'Không tìm thấy hồ sơ người dùng.');
        }
      } catch (err: any) {
        setError(err.message || 'Lỗi khi tải thông tin hồ sơ.');
      } finally {
        setLoading(false);
      }
    };

    if (userId) loadProfile();
  }, [userId, currentUser, authLoading, router]);

  // Load academic transcript if student profile and viewer is Instructor/Admin
  useEffect(() => {
    const canViewGrades =
      targetUser?.role === 'STUDENT' &&
      (currentUser?.role === 'INSTRUCTOR' || currentUser?.role === 'ADMIN' || currentUser?.id === targetUser?.id);

    if (activeTab === 'ACADEMICS' && canViewGrades && !transcript) {
      const loadTranscript = async () => {
        setLoadingTranscript(true);
        try {
          const res = await fetchApi(`/grades/student/academic-transcript?student_id=${userId}`);
          if (res.success && res.data) {
            setTranscript(res.data);
          }
        } catch (err) {
          console.error('Error fetching student transcript:', err);
        } finally {
          setLoadingTranscript(false);
        }
      };
      loadTranscript();
    }
  }, [activeTab, targetUser, currentUser, userId, transcript]);

  if (loading) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-600 mx-auto" />
          <p className="text-xs text-slate-500 font-medium">Đang tải hồ sơ người dùng...</p>
        </div>
      </div>
    );
  }

  if (error || !targetUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-rose-50 text-rose-600 border border-rose-200 mx-auto flex items-center justify-center">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-slate-900">Không Thể Tải Hồ Sơ</h2>
        <p className="text-xs text-slate-500 leading-relaxed">{error || 'Người dùng không tồn tại hoặc đã bị xóa.'}</p>
        <div>
          <button
            onClick={() => router.back()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại trang trước
          </button>
        </div>
      </div>
    );
  }

  const isTargetInstructor = targetUser.role === 'INSTRUCTOR';
  const isTargetStudent = targetUser.role === 'STUDENT';
  const canViewGrades =
    isTargetStudent &&
    (currentUser?.role === 'INSTRUCTOR' || currentUser?.role === 'ADMIN' || currentUser?.id === targetUser.id);

  const roleBadgeStyle =
    targetUser.role === 'ADMIN'
      ? 'bg-purple-100 text-purple-800 border-purple-200'
      : isTargetInstructor
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : 'bg-blue-100 text-blue-800 border-blue-200';

  return (
    <div className="min-h-screen bg-slate-50/60 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Navigation Bar */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => router.back()}
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-brand-600 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại
          </button>

          <span className="text-xs text-slate-400 font-medium">Hồ sơ người dùng • Smart LMS</span>
        </div>

        {/* Profile Header Card */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row items-center sm:items-start justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
            <img
              src={
                targetUser.avatar_url ||
                `https://ui-avatars.com/api/?name=${encodeURIComponent(targetUser.full_name)}&background=random`
              }
              alt={targetUser.full_name}
              className="w-24 h-24 rounded-3xl object-cover ring-4 ring-slate-100 shadow-md"
            />
            <div>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                <span className={`px-3 py-0.5 rounded-full text-xs font-black uppercase tracking-wider border ${roleBadgeStyle}`}>
                  {isTargetInstructor ? 'Giảng Viên' : isTargetStudent ? 'Học Viên' : 'Quản Trị Viên'}
                </span>
                {targetUser.student_code && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    Mã SV: {targetUser.student_code}
                  </span>
                )}
                {targetUser.instructor_code && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    Mã GV: {targetUser.instructor_code}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center justify-center sm:justify-start gap-2">
                {targetUser.academic_title && (
                  <span className="text-emerald-700 font-semibold text-lg">{targetUser.academic_title}</span>
                )}
                {targetUser.full_name}
              </h1>
              <p className="text-sm text-slate-500 font-medium mt-0.5">
                {targetUser.email || 'Chưa cập nhật email'}
                {targetUser.department && ` • Khoa ${targetUser.department}`}
                {targetUser.student?.major && ` • Ngành ${targetUser.student.major}`}
              </p>
            </div>
          </div>

          <div className="flex sm:flex-col gap-2 shrink-0">
            <button
              onClick={handleStartChat}
              disabled={startingChat}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" /> {startingChat ? 'Đang mở...' : 'Nhắn Tin'}
            </button>
            {targetUser.email && (
              <a
                href={`mailto:${targetUser.email}`}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" /> Gửi Email
              </a>
            )}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 overflow-x-auto gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('OVERVIEW')}
            className={`pb-3 px-4 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'OVERVIEW'
                ? 'border-brand-600 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <User className="w-4 h-4" />
            {isTargetInstructor ? 'Thông Tin & Chuyên Môn' : 'Thông Tin Học Vụ'}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('COURSES')}
            className={`pb-3 px-4 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'COURSES'
                ? 'border-brand-600 text-brand-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            {isTargetInstructor
              ? `Khóa Học Giảng Dạy (${targetUser.instructed_courses?.length || 0})`
              : `Khóa Học Đã Ghi Danh (${targetUser.enrollments?.length || 0})`}
          </button>

          {canViewGrades && (
            <button
              type="button"
              onClick={() => setActiveTab('ACADEMICS')}
              className={`pb-3 px-4 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'ACADEMICS'
                  ? 'border-brand-600 text-brand-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Award className="w-4 h-4" />
              Kết Quả Học Tập (Hồ Sơ Điểm)
            </button>
          )}
        </div>

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'OVERVIEW' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-6">
              {/* Bio & Intro */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-3">
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-brand-600" />
                  Giới Thiệu & Tiểu Sử
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {targetUser.bio || targetUser.instructor?.bio || 'Chưa có thông tin giới thiệu cá nhân.'}
                </p>
              </div>

              {/* Specialization / Academic Details */}
              {isTargetInstructor && (
                <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-emerald-600" />
                    Lĩnh Vực Giảng Dạy & Nghiên Cứu
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                      <span className="text-slate-400 font-semibold block">Học hàm / Học vị:</span>
                      <span className="font-bold text-slate-900 text-sm">
                        {targetUser.academic_title || targetUser.instructor?.academic_title || 'Chưa cập nhật'}
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                      <span className="text-slate-400 font-semibold block">Khoa / Bộ môn:</span>
                      <span className="font-bold text-slate-900 text-sm">
                        {targetUser.department || targetUser.instructor?.department || 'Chưa cập nhật'}
                      </span>
                    </div>

                    <div className="sm:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                      <span className="text-slate-400 font-semibold block">Chuyên ngành đào tạo:</span>
                      <span className="font-bold text-slate-900 text-sm">
                        {targetUser.specialization || targetUser.instructor?.specialization || 'Khoa học máy tính & Công nghệ phần mềm'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {isTargetStudent && (
                <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-blue-600" />
                    Thông Tin Đào Tạo & Lớp Học
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                      <span className="text-slate-400 font-semibold block">Ngành học chuyên môn:</span>
                      <span className="font-bold text-slate-900 text-sm">
                        {targetUser.student?.major || 'Công nghệ Thông tin'}
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
                      <span className="text-slate-400 font-semibold block">Lớp sinh hoạt / Khóa:</span>
                      <span className="font-bold text-slate-900 text-sm">
                        {targetUser.student?.class_name || 'K26-CNTT'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Side Information Column */}
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-4">
                <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                  Thông Tin Cơ Bản
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-2.5 text-slate-600">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{targetUser.email}</span>
                  </div>
                  {targetUser.phone && (
                    <div className="flex items-center gap-2.5 text-slate-600">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{targetUser.phone}</span>
                    </div>
                  )}
                  {targetUser.gender && (
                    <div className="flex items-center gap-2.5 text-slate-600">
                      <User className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>Giới tính: {targetUser.gender}</span>
                    </div>
                  )}
                  {targetUser.address && (
                    <div className="flex items-center gap-2.5 text-slate-600">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="truncate">{targetUser.address}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Stats Highlight */}
              <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-3xl p-6 shadow-md space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">
                  Thống Kê Nền Tảng
                </h3>
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="p-3 bg-white/10 rounded-2xl border border-white/10">
                    <span className="text-2xl font-black block">
                      {isTargetInstructor
                        ? targetUser.instructed_courses?.length || 0
                        : targetUser.enrollments?.length || 0}
                    </span>
                    <span className="text-[10px] text-slate-300 uppercase font-bold">
                      {isTargetInstructor ? 'Khóa Giảng Dạy' : 'Môn Đã Học'}
                    </span>
                  </div>
                  <div className="p-3 bg-white/10 rounded-2xl border border-white/10">
                    <span className="text-2xl font-black block text-emerald-400">
                      {isTargetInstructor
                        ? targetUser.instructed_courses?.reduce(
                            (acc: number, c: any) => acc + (c._count?.enrollments || 0),
                            0
                          ) || 0
                        : targetUser.enrollments?.filter((e: any) => e.status === 'COMPLETED').length || 0}
                    </span>
                    <span className="text-[10px] text-slate-300 uppercase font-bold">
                      {isTargetInstructor ? 'Học Viên Đã Dạy' : 'Môn Hoàn Thành'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: COURSES */}
        {activeTab === 'COURSES' && (
          <div className="space-y-4">
            <h3 className="text-sm font-black text-slate-900">
              {isTargetInstructor ? 'Các Khóa Học Giảng Viên Đang Giảng Dạy' : 'Danh Sách Khóa Học Sinh Viên Đang Tham Gia'}
            </h3>

            {isTargetInstructor ? (
              targetUser.instructed_courses && targetUser.instructed_courses.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {targetUser.instructed_courses.map((c: any) => (
                    <div
                      key={c.id}
                      className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 group"
                    >
                      <div className="space-y-3">
                        {c.thumbnail_url ? (
                          <img
                            src={c.thumbnail_url}
                            alt={c.title}
                            className="w-full h-36 rounded-2xl object-cover group-hover:scale-[1.02] transition-transform"
                          />
                        ) : (
                          <div className="w-full h-36 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
                            <BookOpen className="w-8 h-8" />
                          </div>
                        )}
                        <div>
                          {c.course_code && (
                            <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                              {c.course_code}
                            </span>
                          )}
                          <h4 className="font-bold text-sm text-slate-900 line-clamp-2 mt-1">{c.title}</h4>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span>{c._count?.enrollments || 0} học viên</span>
                        <Link
                          href={`/courses/${c.id}`}
                          className="font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1"
                        >
                          Xem khóa học <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center text-slate-500 text-xs">
                  Giảng viên hiện chưa đăng ký khóa học công khai nào.
                </div>
              )
            ) : targetUser.enrollments && targetUser.enrollments.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {targetUser.enrollments.map((enr: any) => (
                  <div
                    key={enr.id}
                    className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        {enr.course?.course_code && (
                          <span className="text-[10px] font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                            {enr.course.course_code}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            enr.status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {enr.status === 'COMPLETED' ? 'Đã hoàn thành' : 'Đang học'}
                        </span>
                      </div>
                      <h4 className="font-bold text-sm text-slate-900 line-clamp-2">{enr.course?.title}</h4>
                      {enr.course?.instructor && (
                        <p className="text-[11px] text-slate-500">
                          GV: {enr.course.instructor.academic_title || ''} {enr.course.instructor.full_name}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-3 border-t border-slate-100">
                      <div className="flex justify-between text-[11px] font-bold text-slate-600">
                        <span>Tiến độ học</span>
                        <span className="font-mono text-emerald-600">{enr.progress_percentage || 0}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="bg-emerald-500 h-full rounded-full"
                          style={{ width: `${enr.progress_percentage || 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center text-slate-500 text-xs">
                Học viên chưa ghi danh khóa học nào.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ACADEMICS (Only for Student and Authorized Viewers) */}
        {activeTab === 'ACADEMICS' && canViewGrades && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {loadingTranscript ? (
              <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center space-y-3">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600 mx-auto" />
                <p className="text-xs text-slate-500">Đang tải bảng điểm chi tiết của sinh viên...</p>
              </div>
            ) : transcript ? (
              <>
                {/* Transcript KPI Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                    <span className="text-xs font-bold text-slate-500">GPA Thang 10</span>
                    <div className="text-2xl font-black text-slate-900">
                      {transcript.summary?.gpa10 !== null ? transcript.summary?.gpa10 : '--'}
                      <span className="text-xs text-slate-400 font-semibold"> / 10.0</span>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 inline-block">
                      {transcript.summary?.ranking}
                    </span>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                    <span className="text-xs font-bold text-slate-500">GPA Thang 4.0</span>
                    <div className="text-2xl font-black text-slate-900">
                      {transcript.summary?.gpa4 !== null ? transcript.summary?.gpa4 : '--'}
                      <span className="text-xs text-slate-400 font-semibold"> / 4.0</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Hệ quy đổi tín chỉ</p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                    <span className="text-xs font-bold text-slate-500">Tín Chỉ Hoàn Thành</span>
                    <div className="text-2xl font-black text-slate-900">
                      {transcript.summary?.totalPassedCredits || 0}
                      <span className="text-xs text-slate-400 font-semibold"> tín chỉ</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Tích lũy các môn đạt</p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-1">
                    <span className="text-xs font-bold text-slate-500">Môn Đã Có Điểm</span>
                    <div className="text-2xl font-black text-slate-900">
                      {transcript.summary?.gradedCoursesCount || 0}
                      <span className="text-xs text-slate-400 font-semibold"> / {transcript.summary?.totalCourses || 0}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Học phần đã tổng kết</p>
                  </div>
                </div>

                {/* Detailed Table */}
                <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                        <Award className="w-4 h-4 text-brand-600" />
                        Bảng Điểm Học Tập Các Môn Học
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Điểm số thực tế trích xuất từ Sổ Điểm điện tử của các khóa học
                      </p>
                    </div>
                  </div>

                  {transcript.courses && transcript.courses.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                          <tr>
                            <th className="py-3 px-3">Môn Học</th>
                            <th className="py-3 px-3 text-center">Mã HP</th>
                            <th className="py-3 px-3 text-center">Thường Kỳ (20%)</th>
                            <th className="py-3 px-3 text-center">Giữa Kỳ (30%)</th>
                            <th className="py-3 px-3 text-center">Cuối Kỳ (50%)</th>
                            <th className="py-3 px-3 text-center font-black">Điểm Hệ 10</th>
                            <th className="py-3 px-3 text-center">Điểm Chữ</th>
                            <th className="py-3 px-3 text-center">Đánh Giá</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {transcript.courses.map((item: any) => (
                            <tr key={item.course_id} className="hover:bg-slate-50/60">
                              <td className="py-3 px-3">
                                <span className="font-bold text-slate-900 block">{item.course_title}</span>
                                {item.instructor && (
                                  <span className="text-[10px] text-slate-500">
                                    GV: {item.instructor.academic_title || ''} {item.instructor.full_name}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">
                                {item.course_code}
                              </td>
                              <td className="py-3 px-3 text-center font-semibold text-slate-700">
                                {item.calculation?.regularAvg !== null ? `${item.calculation.regularAvg}đ` : '--'}
                              </td>
                              <td className="py-3 px-3 text-center font-semibold text-slate-700">
                                {item.calculation?.midtermScore !== null ? `${item.calculation.midtermScore}đ` : '--'}
                              </td>
                              <td className="py-3 px-3 text-center font-semibold text-slate-700">
                                {item.calculation?.finalExamScore !== null ? `${item.calculation.finalExamScore}đ` : '--'}
                              </td>
                              <td className="py-3 px-3 text-center font-black text-sm">
                                {item.calculation?.finalScore !== null ? (
                                  <span className="text-emerald-600">{item.calculation.finalScore}</span>
                                ) : item.calculation?.isPendingFinal ? (
                                  <span className="text-amber-600 text-xs font-bold">Chờ thi CK</span>
                                ) : (
                                  <span className="text-slate-400">--</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center font-black text-slate-900">
                                {item.conversion?.letter || '--'}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    item.conversion?.isPassed
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : item.calculation?.finalScore === null
                                      ? 'bg-slate-100 text-slate-600'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}
                                >
                                  {item.conversion?.classification || 'Đang học'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="text-center py-8 text-slate-400 text-xs">
                      Sinh viên chưa có dữ liệu điểm học tập.
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
