'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { prefetchCourse, useMyDaily, useMyEnrollments } from '../../lib/queries';
import { useQueryClient } from '@tanstack/react-query';
import { fetchApi } from '../../lib/api';
import {
  GraduationCap,
  BookOpen,
  CheckCircle2,
  Clock,
  ArrowRight,
  User,
  ShieldCheck,
  TrendingUp,
  Users,
  Award,
  Calendar as CalendarIcon,
  Flame,
  PlayCircle,
  Search,
  Sparkles,
} from 'lucide-react';
import CourseSearchBox from '../../components/ai/CourseSearchBox';
import LearningPathWidget from '../../components/ai/LearningPathWidget';
import { CourseCover, CourseProgress, CoverChip, HeroBackdrop, PillTabs, SkeletonCards, SkeletonList, StatCard, cardSurface } from '../../components/ui';
import { courseLevelLabel } from '@khoaluanlms/ui-semantics';
import { learningStreak } from '../../lib/learning-streak';
import { preloadWhenIdle } from '../../lib/idle-preload';
import { courseState, filterCourses, greetingFor, pickResumeCourse, type CourseSort, type CourseStatusFilter } from '../../lib/student-home';

const STATUS_FILTERS: { value: CourseStatusFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang học' },
  { value: 'done', label: 'Hoàn thành' },
  { value: 'new', label: 'Chưa bắt đầu' },
];
import UpcomingStrip from '../../components/student/UpcomingStrip';
import dynamic from 'next/dynamic';

// Tab Lịch và Phân tích (biểu đồ) chỉ tải khi mở.
const CalendarView = dynamic(() => import('../../components/CalendarView'), { ssr: false, loading: () => <SkeletonList count={3} /> });
const StudentAnalyticsView = dynamic(() => import('../../components/analytics/StudentAnalyticsView'), { ssr: false, loading: () => <SkeletonList count={3} /> });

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

  const enrollmentsQuery = useMyEnrollments<EnrolledCourse>(user?.role === 'STUDENT' ? user.id : null);
  const enrollments = enrollmentsQuery.data ?? [];
  const loading = enrollmentsQuery.isPending;
      const [dashboardTab, setDashboardTab] = useState<'calendar' | 'courses' | 'analytics'>('courses');
    const queryClient = useQueryClient();
  const [courseQuery, setCourseQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CourseStatusFilter>('all');
  const [courseSort, setCourseSort] = useState<CourseSort>('recent');
  const dailyQuery = useMyDaily(user?.role === 'STUDENT' ? user.id : null);
  const streak = learningStreak(dailyQuery.data ?? []);

  // Tab Lịch / phân tích tải lười: tải sẵn mã khi rảnh để bấm tab là hiện ngay.
  useEffect(() => preloadWhenIdle([() => import('../../components/CalendarView'), () => import('../../components/analytics/StudentAnalyticsView')]), []);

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


  if (authLoading || (!user && loading)) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-600" />
      </div>
    );
  }

  const completedCount = enrollments.filter((e) => e.progress_percentage >= 100 || e.status === 'COMPLETED').length;
  const inProgressCount = enrollments.length - completedCount;
      const resume = pickResumeCourse(enrollments);
  const statusCounts = {
    all: enrollments.length,
    active: enrollments.filter((e) => courseState(e) === 'active').length,
    done: enrollments.filter((e) => courseState(e) === 'done').length,
    new: enrollments.filter((e) => courseState(e) === 'new').length,
  };
  const visibleCourses = filterCourses(enrollments, courseQuery, statusFilter, courseSort);
  const avgProgress = enrollments.length
    ? Math.round(enrollments.reduce((acc, e) => acc + (e.progress_percentage || 0), 0) / enrollments.length)
    : 0;

  return (
    <div className="min-h-screen bg-slate-50/60 pb-16">
      {/* Hero Welcome Banner */}
      <div className="relative overflow-hidden bg-gradient-to-r from-brand-700 via-indigo-700 to-slate-900 text-white pt-10 pb-14 px-4 sm:px-6 lg:px-8 shadow-lg shadow-indigo-950/10">
        <HeroBackdrop />
        <div className="relative max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex min-w-0 items-center gap-4 animate-fade-up">
            <img
              src={user?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.full_name || 'Student')}&background=random`}
              alt={user?.full_name}
              className="w-16 h-16 shrink-0 rounded-2xl ring-4 ring-white/20 object-cover shadow-md"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-500/30 text-blue-200 border border-blue-400/30">
                  Cổng sinh viên
                </span>
                {user?.student_code && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-white/10 text-white border border-white/20">
                                        MSSV: {user.student_code}
                  </span>
                )}
                {streak > 0 && (
                  <span className="inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400/20 text-amber-200 border border-amber-300/40" title="Số ngày liên tiếp có học">
                    <Flame className="w-3.5 h-3.5 text-amber-300" /> {streak}&nbsp;ngày liên tiếp
                  </span>
                )}
              </div>
                            <p className="text-sm font-semibold text-indigo-200">{greetingFor()} 👋</p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{user?.full_name}</h1>
              <p className="truncate text-xs sm:text-sm text-indigo-200 mt-0.5">
                {inProgressCount > 0 ? `Bạn đang theo ${inProgressCount} khóa — tiếp tục giữ nhịp nhé!` : 'Chúc bạn có một ngày học tập hiệu quả!'}
              </p>
            </div>
          </div>

                    {/* Học tiếp: khóa chưa xong được mở gần nhất, vào thẳng bài đang học */}
          {resume ? (
            <Link
              href={`/courses/${resume.course.id}/learn`}
              onMouseEnter={() => prefetchCourse(queryClient, resume.course.id)}
              className="group flex w-full max-w-md items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-3 pr-4 backdrop-blur-md transition-ui duration-200 hover:-translate-y-0.5 hover:bg-white/15 animate-fade-up [animation-delay:80ms] md:w-[26rem]"
            >
              <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-xl bg-white/10">
                {resume.course.thumbnail_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={resume.course.thumbnail_url} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" />
                ) : (
                  <BookOpen className="absolute inset-0 m-auto h-7 w-7 text-white/70" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-300">Học tiếp</p>
                <p className="truncate text-sm font-bold text-white">{resume.course.title}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-400" style={{ width: `${Math.round(resume.progress_percentage || 0)}%` }} />
                  </div>
                  <span className="shrink-0 text-xs font-bold text-white tabular-nums">{Math.round(resume.progress_percentage || 0)}%</span>
                </div>
              </div>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand-700 shadow-lg transition-transform group-hover:translate-x-0.5">
                <PlayCircle className="h-5 w-5" />
              </span>
            </Link>
          ) : (
            <Link
              href="/"
              className="whitespace-nowrap px-4 py-2.5 rounded-xl bg-white text-brand-700 hover:bg-indigo-50 text-xs font-bold shadow-lg shadow-indigo-950/20 transition-ui hover:-translate-y-0.5 flex items-center gap-1.5"
            >
              <BookOpen className="w-4 h-4" />
              Khám phá khóa học
            </Link>
          )}
        </div>
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8">
                {/* Số liệu gọn trong một dải */}
        <div className="mb-6 grid grid-cols-2 divide-slate-100 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card animate-fade-up [animation-delay:80ms] sm:grid-cols-4 sm:divide-x">
          {[
            { label: 'Đã đăng ký', value: enrollments.length, unit: 'khóa', icon: BookOpen, tone: 'bg-blue-50 text-blue-600' },
            { label: 'Đang học', value: inProgressCount, unit: 'khóa', icon: Clock, tone: 'bg-amber-50 text-amber-600' },
            { label: 'Hoàn thành', value: completedCount, unit: 'khóa', icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-600' },
            { label: 'Tiến độ TB', value: avgProgress, unit: '%', icon: TrendingUp, tone: 'bg-violet-50 text-violet-600' },
          ].map(({ label, value, unit, icon: Icon, tone }) => (
            <div key={label} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block whitespace-nowrap tabular-nums">
                  <span className="text-xl font-bold text-slate-900">{value}</span> <span className="text-xs font-semibold text-slate-500">{unit}</span>
                </span>
                <span className="block truncate text-xs text-slate-500">{label}</span>
              </span>
            </div>
          ))}
        </div>

        {/* Lộ trình gợi ý (Adaptive Engine, cập nhật realtime): luôn hiện trên các tab */}
        <div className="mb-6 animate-fade-up [animation-delay:120ms]">
          <LearningPathWidget limit={6} />
        </div>

        {/* Dashboard Navigation Tabs */}
        <PillTabs
          className="mb-6 w-fit"
          label="Bảng học tập"
          value={dashboardTab}
          onChange={setDashboardTab}
          items={[
            { value: 'courses', label: 'Khóa học của tôi', icon: BookOpen, count: enrollments.length },
            { value: 'calendar', label: 'Lịch học & hạn nộp', icon: CalendarIcon },
            { value: 'analytics', label: 'Phân tích học tập', icon: TrendingUp },
          ]}
        />

        {dashboardTab === 'analytics' ? (
          <StudentAnalyticsView />
        ) : dashboardTab === 'calendar' ? (
          <div className="mb-12">
            <CalendarView />
          </div>
                ) : (
          <div className="grid items-start gap-6 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
                        <div className="mb-4 flex items-end justify-between gap-4">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">Khóa học của tôi</h2>
              <Link href="/" className="group shrink-0 whitespace-nowrap text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1">
                Khám phá thêm <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            {/* Thanh công cụ: tìm khóa học, lọc trạng thái, sắp xếp */}
            {enrollments.length > 0 && (
              <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-2xs sm:flex-row sm:items-center">
                <label className="relative min-w-0 flex-1">
                  <span className="sr-only">Tìm khóa học</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={courseQuery}
                    onChange={(event) => setCourseQuery(event.target.value)}
                    placeholder="Tìm theo tên khóa hoặc giảng viên…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-sm placeholder:text-slate-400 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </label>
                <div role="group" aria-label="Lọc theo trạng thái" className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
                  {STATUS_FILTERS.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={statusFilter === value}
                      onClick={() => setStatusFilter(value)}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition-ui ${
                        statusFilter === value ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {label}
                      <span className={`rounded-full px-1.5 tabular-nums ${statusFilter === value ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{statusCounts[value]}</span>
                    </button>
                  ))}
                </div>
                <label className="shrink-0">
                  <span className="sr-only">Sắp xếp</span>
                  <select
                    value={courseSort}
                    onChange={(event) => setCourseSort(event.target.value as CourseSort)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 sm:w-auto"
                  >
                    <option value="recent">Mở gần nhất</option>
                    <option value="progress">Tiến độ cao nhất</option>
                    <option value="name">Tên A–Z</option>
                  </select>
                </label>
              </div>
            )}


          {loading ? (
            <SkeletonCards count={3} label="Đang tải khóa học của bạn" />
          ) : enrollments.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center max-w-lg mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
                <BookOpen className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-800 mb-1">Chưa có khóa học nào</h3>
              <p className="text-xs text-slate-500 mb-6">
                Bạn chưa ghi danh khóa học nào.
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-2 py-3 px-6 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs shadow-md shadow-brand-500/20 transition-ui"
              >
                Khám phá khóa học ngay
              </Link>
            </div>
          ) : (
                                    visibleCourses.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Search className="mx-auto mb-3 h-8 w-8 text-slate-300" />
              <p className="text-sm font-bold text-slate-700">Không có khóa học khớp bộ lọc</p>
              <button
                type="button"
                onClick={() => {
                  setCourseQuery('');
                  setStatusFilter('all');
                }}
                className="mt-3 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition-ui hover:-translate-y-0.5"
              >
                Xóa bộ lọc
              </button>
            </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {visibleCourses.map((item, index) => {
                const c = item.course;
                const progress = Math.round(item.progress_percentage || 0);

                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => prefetchCourse(queryClient, c.id)}
                    onFocus={() => prefetchCourse(queryClient, c.id)}
                    onTouchStart={() => prefetchCourse(queryClient, c.id)}
                    style={index < 6 ? { animationDelay: `${index * 40}ms` } : undefined}
                    className={`group ${cardSurface} overflow-hidden flex flex-col justify-between animate-fade-up`}
                  >
                    <div>
                      {/* Thumbnail */}
                      <CourseCover
                        src={c.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600'}
                        alt={c.title}
                        className="h-36"
                        badge={<CoverChip dark>{courseLevelLabel(c.level) || c.level}</CoverChip>}
                      />

                      {/* Content */}
                      <div className="p-5">
                        <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 mb-2">
                          <span className="shrink-0 font-semibold text-slate-700">Giảng viên:</span>
                          <span className="truncate">{c.instructor?.full_name}</span>
                        </div>

                        <h3 className="font-bold text-slate-900 text-base line-clamp-2 mb-3 leading-snug group-hover:text-brand-600 transition-colors">
                          {c.title}
                        </h3>

                        {/* Progress Bar */}
                        <div className="pt-2">
                          <CourseProgress value={progress} label="Tiến độ hoàn thành" />
                        </div>
                      </div>
                    </div>

                    {/* Action Button */}
                    <div className="p-5 pt-0">
                      <Link
                        href={`/courses/${c.id}`}
                        className="w-full py-2.5 px-4 bg-slate-50 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 hover:border-brand-200 rounded-xl text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 transition-ui"
                      >
                        <span className="whitespace-nowrap">Tiếp tục học tập</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </div>
                  </div>
                );
                                          })}
            </div>
            )
          )}
          </div>

          {/* Cột phụ: việc sắp đến hạn và gợi ý học tiếp (chỉ ở tab Khóa học để các tab khác gọn) */}
          <aside className="order-first min-w-0 space-y-6 lg:order-none lg:sticky lg:top-24">
            {user ? <UpcomingStrip userId={user.id} variant="list" /> : null}
                        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-violet-50 text-violet-600">
                  <Sparkles className="h-4 w-4" />
                </span>
                Tìm trong tài liệu
              </h2>
              <CourseSearchBox placeholder="Hỏi hoặc tìm một khái niệm…" compact />
            </div>
          </aside>
        </div>
        )}
      </div>
    </div>
  );
}
