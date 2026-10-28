'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { courseLevelLabel } from '@khoaluanlms/ui-semantics';
import { useAuth } from '../../lib/auth-context';
import { fetchApi } from '../../lib/api';
import { ArrowRight, BookOpen, Calendar as CalendarIcon, CheckCircle2, Clock, PlayCircle, TrendingUp } from 'lucide-react';
import CourseSearchBox from '../../components/ai/CourseSearchBox';
import LearningPathWidget from '../../components/ai/LearningPathWidget';
import { Avatar, Button, Card, CoverImage, EmptyState, ProgressBar, ProgressRing, SkeletonList, StatChip, Tabs } from '../../components/ui';
import dynamic from 'next/dynamic';

// Tab Lịch và Phân tích (biểu đồ) chỉ tải khi mở; tab mặc định là Khóa học.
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

type DashboardTab = 'courses' | 'calendar' | 'analytics';

const isDone = (item: EnrolledCourse) => item.progress_percentage >= 100 || item.status === 'COMPLETED';

export default function StudentDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [enrollments, setEnrollments] = useState<EnrolledCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('courses');

  useEffect(() => {
    if (authLoading) return;
    if (!user) router.push('/login');
    else if (user.role === 'ADMIN') router.push('/admin');
    else if (user.role === 'INSTRUCTOR') router.push('/instructor');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user?.role !== 'STUDENT') return;
    let cancelled = false;
    setLoading(true);
    fetchApi('/enrollments/my-courses')
      .then((res) => {
        if (!cancelled && res.success && res.data?.enrollments) setEnrollments(res.data.enrollments);
      })
      .catch((err) => console.error('Lỗi tải khóa học đã ghi danh:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.role]);

  if (authLoading || !user) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <SkeletonList count={3} />
      </div>
    );
  }

  const completedCount = enrollments.filter(isDone).length;
  const inProgressCount = enrollments.length - completedCount;
  const avgProgress = enrollments.length ? Math.round(enrollments.reduce((acc, e) => acc + (e.progress_percentage || 0), 0) / enrollments.length) : 0;
  const resume = enrollments
    .filter((item) => !isDone(item))
    .sort((a, b) => new Date(b.last_accessed_at || b.enrolled_at).getTime() - new Date(a.last_accessed_at || a.enrolled_at).getTime())[0];
  const firstName = user.full_name?.trim().split(/\s+/).pop() || user.full_name;

  return (
    <div className="min-h-screen bg-slate-50/60 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Xin chào, {firstName}</h1>
          {enrollments.length ? (
            <div className="flex items-center gap-4">
              <ProgressRing value={avgProgress} size={48} stroke={5} label="Tiến độ trung bình">
                <span className="text-xs font-bold text-slate-900">{avgProgress}%</span>
              </ProgressRing>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <StatChip icon={BookOpen} value={enrollments.length} label="Khóa học" />
                <StatChip icon={Clock} value={inProgressCount} label="Đang học" tone="primary" />
                <StatChip icon={CheckCircle2} value={completedCount} label="Hoàn thành" tone="success" />
              </div>
            </div>
          ) : null}
        </header>

        {resume ? (
          <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-chip bg-slate-100">
                {resume.course.thumbnail_url ? (
                  <CoverImage src={resume.course.thumbnail_url} sizes="96px" />
                ) : (
                  <BookOpen className="m-auto mt-5 h-6 w-6 text-slate-400" aria-hidden />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-500">Tiếp tục học</p>
                <p className="truncate text-base font-bold text-slate-900">{resume.course.title}</p>
                <ProgressBar value={resume.progress_percentage || 0} className="mt-2 max-w-xs" label={`Tiến độ ${Math.round(resume.progress_percentage || 0)}%`} />
              </div>
            </div>
            <Button icon={PlayCircle} onClick={() => router.push(`/courses/${resume.course.id}/learn`)} className="shrink-0">
              Học tiếp
            </Button>
          </Card>
        ) : null}

        <LearningPathWidget limit={3} />

        <Tabs<DashboardTab>
          label="Bảng học tập"
          value={dashboardTab}
          onChange={setDashboardTab}
          items={[
            { value: 'courses', label: 'Khóa học', icon: BookOpen, count: enrollments.length },
            { value: 'calendar', label: 'Lịch', icon: CalendarIcon },
            { value: 'analytics', label: 'Phân tích', icon: TrendingUp },
          ]}
        />

        {dashboardTab === 'analytics' ? (
          <StudentAnalyticsView />
        ) : dashboardTab === 'calendar' ? (
          <CalendarView />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="w-full max-w-md">
                <CourseSearchBox placeholder="Tìm trong tài liệu…" compact />
              </div>
              <Link href="/" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">
                Khám phá khóa học <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>

            {loading ? (
              <SkeletonList count={3} />
            ) : enrollments.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="Chưa có khóa học"
                body="Ghi danh một khóa để bắt đầu học."
                action={<Button onClick={() => router.push('/')}>Khám phá khóa học</Button>}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {enrollments.map((item) => {
                  const c = item.course;
                  const progress = Math.round(item.progress_percentage || 0);
                  return (
                    <Link
                      key={item.id}
                      href={`/courses/${c.id}`}
                      className="group flex flex-col overflow-hidden rounded-card border border-slate-200 bg-white transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                    >
                      <div className="relative h-36 w-full overflow-hidden bg-slate-100">
                        {c.thumbnail_url ? (
                          <CoverImage src={c.thumbnail_url} />
                        ) : (
                          <BookOpen className="absolute inset-0 m-auto h-8 w-8 text-slate-300" aria-hidden />
                        )}
                        <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-slate-700">{courseLevelLabel(c.level)}</span>
                      </div>
                      <div className="flex flex-1 flex-col gap-3 p-4">
                        <h3 className="line-clamp-2 text-base font-bold leading-snug text-slate-900 group-hover:text-brand-700">{c.title}</h3>
                        <span className="inline-flex min-w-0 items-center gap-2 text-xs text-slate-600">
                          <Avatar name={c.instructor?.full_name || 'GV'} src={c.instructor?.avatar_url} size={20} />
                          <span className="truncate">{c.instructor?.full_name}</span>
                        </span>
                        <div className="mt-auto flex items-center gap-2">
                          <ProgressBar value={progress} tone={progress >= 100 ? 'success' : 'primary'} className="flex-1" label={`Tiến độ ${progress}%`} />
                          <span className="w-9 text-right text-xs font-bold text-slate-700">{progress}%</span>
                        </div>
                      </div>
                    </Link>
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
