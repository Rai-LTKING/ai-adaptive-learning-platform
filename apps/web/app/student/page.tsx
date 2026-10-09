'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { fetchApi } from '../../lib/api';
import {
  GraduationCap,
  BookOpen,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  User,
  ShieldCheck,
  TrendingUp,
  MessageSquare,
  Users,
  Layers,
  Award,
  Calendar as CalendarIcon,
} from 'lucide-react';
import CalendarView from '../../components/CalendarView';
import StudentAnalyticsView from '../../components/analytics/StudentAnalyticsView';
import CourseSearchBox from '../../components/ai/CourseSearchBox';

interface EnrolledCourse {
  id: string;
  course_id: string;
  progress_percentage: number;
  status: string;
  enrolled_at: string;
  last_accessed_at: string;
  course: {
    id: string;
    title: string;
    description?: string;
    thumbnail_url?: string;
    level: string;
    instructor: {
      id: string;
      full_name: string;
      avatar_url?: string;
    };
    _count?: {
      lessons: number;
    };
  };
}

export default function StudentDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [enrollments, setEnrollments] = useState<EnrolledCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [dashboardTab, setDashboardTab] = useState<'calendar' | 'courses' | 'analytics'>('calendar');

  // Route Guard
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.push('/login');
        return;
      }
      if (user.role === 'ADMIN') {
        router.push('/admin');
        return;
      }
      if (user.role === 'INSTRUCTOR') {
        router.push('/instructor');
        return;
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user && user.role === 'STUDENT') {
      loadMyCourses();
    }
  }, [user]);

  const loadMyCourses = async () => {
    setLoading(true);
    try {
      const res = await fetchApi('/enrollments/my-courses');
      if (res.success && res.data?.enrollments) {
        setEnrollments(res.data.enrollments);
      }
    } catch (err) {
      console.error('Lỗi tải khóa học đã ghi danh:', err);
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || (!user && loading)) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-600" />
      </div>
    );
  }

  const completedCount = enrollments.filter((e) => e.progress_percentage >= 100 || e.status === 'COMPLETED').length;
  const inProgressCount = enrollments.length - completedCount;
  const avgProgress = enrollments.length
    ? Math.round(enrollments.reduce((acc, e) => acc + (e.progress_percentage || 0), 0) / enrollments.length)
    : 0;

  return (
    <div className="min-h-screen bg-slate-50/60 pb-16">
      {/* Hero Welcome Banner */}
      <div className="bg-gradient-to-r from-brand-700 via-indigo-700 to-slate-900 text-white py-10 px-4 sm:px-6 lg:px-8 shadow-lg shadow-indigo-950/10">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <img
              src={user?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.full_name || 'Student')}&background=random`}
              alt={user?.full_name}
              className="w-16 h-16 rounded-2xl ring-4 ring-white/20 object-cover shadow-md"
            />
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-500/30 text-blue-200 border border-blue-400/30">
                  Cổng Sinh Viên
                </span>
                {user?.student_code && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-white/10 text-white border border-white/20">
                    MSSV: {user.student_code}
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Xin chào, {user?.full_name}! 👋
              </h1>
              <p className="text-xs sm:text-sm text-indigo-200 mt-0.5">
                {user?.email ? user.email : 'Tài khoản Sinh viên chính thức'} • Chúc bạn có một ngày học tập hiệu quả!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/profile"
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 backdrop-blur-md transition-all flex items-center gap-1.5"
            >
              <User className="w-4 h-4" />
              Hồ Sơ Cá Nhân
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold shadow-lg shadow-brand-500/25 transition-all flex items-center gap-1.5"
            >
              <BookOpen className="w-4 h-4" />
              Khám Phá Khóa Học
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6">
        {/* KPI Stats Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Khóa Học Đã Đăng Ký</p>
              <h3 className="text-2xl font-black text-slate-900 mt-1">{enrollments.length}</h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <BookOpen className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Đang Học</p>
              <h3 className="text-2xl font-black text-amber-600 mt-1">{inProgressCount}</h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Hoàn Thành</p>
              <h3 className="text-2xl font-black text-emerald-600 mt-1">{completedCount}</h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tiến Độ Trung Bình</p>
              <h3 className="text-2xl font-black text-indigo-600 mt-1">{avgProgress}%</h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <TrendingUp className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* AI Smart Services Quick Access Bar */}
        <div className="mb-8 p-5 bg-gradient-to-r from-indigo-50 via-purple-50 to-blue-50 rounded-3xl border border-indigo-100 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-900">Tính Năng Học Tập Thông Minh AI (Adaptive Engine)</h4>
              <p className="text-xs text-slate-600">Trợ lý AI Tutor RAG, Flashcards lặp lại ngắt quãng & Không gian làm việc cộng tác</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white text-indigo-700 border border-indigo-200 shadow-sm flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-indigo-500" /> Flashcards SM-2
            </span>
            <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white text-purple-700 border border-purple-200 shadow-sm flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-purple-500" /> AI Tutor RAG
            </span>
          </div>
        </div>

        {/* Dashboard Navigation Tabs: Calendar vs Courses */}
        <div className="flex items-center gap-2 mb-6 border-b border-slate-200 pb-3">
          <button
            onClick={() => setDashboardTab('calendar')}
            className={`px-5 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
              dashboardTab === 'calendar'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            <CalendarIcon className="w-4 h-4" />
            Lịch Học & Hạn Nộp
          </button>

          <button
            onClick={() => setDashboardTab('courses')}
            className={`px-5 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
              dashboardTab === 'courses'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Khóa Học Của Tôi ({enrollments.length})
          </button>

          <button
            onClick={() => setDashboardTab('analytics')}
            className={`px-5 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
              dashboardTab === 'analytics'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            Phân Tích Học Tập
          </button>
        </div>

        {dashboardTab === 'analytics' ? (
          <StudentAnalyticsView />
        ) : dashboardTab === 'calendar' ? (
          <div className="mb-12">
            <CalendarView />
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-xl font-black text-slate-900 tracking-tight">
                  Khóa Học Đang Theo Học
                </h2>
                <p className="text-xs text-slate-500">Các chương trình học bạn đã ghi danh hoặc được Giảng viên phân công</p>
                <div className="mt-3 max-w-md">
                  <CourseSearchBox placeholder="Tìm trong tài liệu của mọi khóa đang học..." compact />
                </div>
              </div>
              <Link
                href="/"
                className="text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1"
              >
                Xem tất cả môn học <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

          {loading ? (
            <div className="p-12 text-center text-slate-400 font-medium text-sm">
              Đang tải danh sách khóa học của bạn...
            </div>
          ) : enrollments.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-lg mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
                <BookOpen className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">Chưa Có Khóa Học Nào</h3>
              <p className="text-xs text-slate-500 mb-6">
                Bạn chưa ghi danh vào khóa học nào. Hãy khám phá thư viện khóa học công khai hoặc liên hệ Giảng viên để được thêm vào lớp học!
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-2 py-3 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs shadow-md shadow-brand-500/20 transition-all"
              >
                Khám Phá Khóa Học Ngay
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {enrollments.map((item) => {
                const c = item.course;
                const progress = Math.round(item.progress_percentage || 0);

                return (
                  <div
                    key={item.id}
                    className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between group"
                  >
                    <div>
                      {/* Thumbnail */}
                      <div className="relative h-44 w-full overflow-hidden bg-slate-100">
                        <img
                          src={c.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600'}
                          alt={c.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-slate-900/80 text-white backdrop-blur-md">
                          {c.level}
                        </div>
                      </div>

                      {/* Content */}
                      <div className="p-5">
                        <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                          <span className="font-semibold text-slate-700">Giảng viên:</span>
                          <span>{c.instructor?.full_name}</span>
                        </div>

                        <h3 className="font-bold text-slate-900 text-base line-clamp-2 mb-3 leading-snug group-hover:text-brand-600 transition-colors">
                          {c.title}
                        </h3>

                        {/* Progress Bar */}
                        <div className="space-y-1.5 pt-2">
                          <div className="flex justify-between text-xs font-bold">
                            <span className="text-slate-600">Tiến độ hoàn thành:</span>
                            <span className="text-brand-600">{progress}%</span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-brand-600 to-indigo-600 rounded-full transition-all"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="p-5 pt-0">
                      <Link
                        href={`/courses/${c.id}`}
                        className="w-full py-2.5 px-4 bg-slate-50 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 hover:border-brand-200 rounded-xl text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 transition-all"
                      >
                        <span>Tiếp Tục Học Tập</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
