'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronRight, GraduationCap, PlayCircle, Search, Users } from 'lucide-react';
import { courseLevelLabel } from '@khoaluanlms/ui-semantics';
import { useAuth } from '../lib/auth-context';
import { fetchApi } from '../lib/api';
import { EmptyState, ProgressBar, Skeleton, StatChip, UserChip, cn } from '../components/ui';

interface Course {
  id: string;
  title: string;
  description: string;
  thumbnail_url: string;
  level: string;
  status: string;
  instructor: { id: string; full_name: string; avatar_url: string };
  category: { id: string; name: string };
  _count: { lessons: number; enrollments: number };
}

interface EnrolledCourse {
  id: string;
  progress_percentage: number;
  status: string;
  course: Course;
}

interface PublicStats {
  courses: number;
  students: number;
  instructors: number;
}

const FALLBACK_COVER = 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80';

export default function HomePage() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [myCourses, setMyCourses] = useState<EnrolledCourse[]>([]);
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      try {
        const [coursesRes, catRes, statsRes, enrollRes] = await Promise.all([
          fetchApi('/courses'),
          fetchApi('/categories'),
          fetchApi('/stats/public').catch(() => null),
          user?.role === 'STUDENT' ? fetchApi('/enrollments/my-courses').catch(() => null) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        if (coursesRes.success) setCourses(coursesRes.data.courses);
        if (catRes.success) setCategories(catRes.data.categories);
        if (statsRes?.success) setStats(statsRes.data);
        setMyCourses(enrollRes?.success ? enrollRes.data.enrollments : []);
      } catch (err) {
        console.error('Lỗi tải dữ liệu:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void loadData();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const needle = query.trim().toLowerCase();
  const filteredCourses = courses.filter(
    (c) => (selectedCategory === 'ALL' || c.category?.id === selectedCategory) && (!needle || c.title.toLowerCase().includes(needle)),
  );

  return (
    <div className="min-h-screen">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <h1 className="max-w-2xl text-3xl font-bold leading-tight text-slate-900 sm:text-4xl">Học theo lộ trình của riêng bạn</h1>
          <p className="mt-3 max-w-xl text-base text-slate-600">Khóa học, bài kiểm tra và AI Tutor trong một nơi.</p>
          <div className="mt-6 flex max-w-xl items-center gap-2">
            <label className="relative flex-1">
              <span className="sr-only">Tìm khóa học</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm khóa học"
                className="h-11 w-full rounded-control border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </label>
            {!user ? (
              <Link href="/register" className="inline-flex h-11 items-center rounded-control bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">
                Đăng ký
              </Link>
            ) : null}
          </div>
          {stats ? (
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
              <StatChip icon={BookOpen} value={stats.courses} label="Khóa học đang mở" tone="primary" className="text-sm" />
              <StatChip icon={GraduationCap} value={stats.students} label="Sinh viên" tone="primary" className="text-sm" />
              <StatChip icon={Users} value={stats.instructors} label="Giảng viên" tone="primary" className="text-sm" />
            </div>
          ) : null}
        </div>
      </section>

      {myCourses.length > 0 ? (
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <h2 className="mb-4 text-xl font-bold text-slate-900">Đang học</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {myCourses.map((item) => (
              <Link key={item.id} href={`/courses/${item.course.id}/learn`} className="group flex flex-col gap-3 rounded-card border border-slate-200 bg-white p-5 transition-colors hover:border-brand-300">
                <h3 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-brand-700">{item.course.title}</h3>
                <div className="flex items-center gap-3">
                  <ProgressBar value={item.progress_percentage} label={`Tiến độ ${Math.round(item.progress_percentage)}%`} className="flex-1" />
                  <span className="text-xs font-semibold text-slate-600">{Math.round(item.progress_percentage)}%</span>
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
                  Học tiếp <ChevronRight className="h-4 w-4" aria-hidden />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section id="courses-catalog" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold text-slate-900">Khóa học</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc theo danh mục">
            {[{ id: 'ALL', name: 'Tất cả' }, ...categories].map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={selectedCategory === cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                  selectedCategory === cat.id ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                )}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Đang tải">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="overflow-hidden rounded-card border border-slate-200 bg-white">
                <Skeleton className="h-40 w-full rounded-none" />
                <div className="space-y-2 p-5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredCourses.length === 0 ? (
          <EmptyState icon={BookOpen} title="Không có khóa học phù hợp" body="Thử danh mục hoặc từ khóa khác." />
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredCourses.map((course) => (
              <article key={course.id} className="group flex flex-col overflow-hidden rounded-card border border-slate-200 bg-white transition-colors hover:border-brand-300">
                <Link href={`/courses/${course.id}`} className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={course.thumbnail_url || FALLBACK_COVER} alt="" className="h-40 w-full object-cover" />
                </Link>
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {course.category?.name ? <span>{course.category.name}</span> : null}
                    {courseLevelLabel(course.level) ? <span>· {courseLevelLabel(course.level)}</span> : null}
                  </div>
                  <h3 className="line-clamp-2 text-base font-semibold text-slate-900 group-hover:text-brand-700">
                    <Link href={`/courses/${course.id}`}>{course.title}</Link>
                  </h3>
                  {course.description ? <p className="line-clamp-2 text-sm text-slate-600">{course.description}</p> : null}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                    {course.instructor?.id ? (
                      <Link href={`/profile/${course.instructor.id}`} className="min-w-0">
                        <UserChip name={course.instructor.full_name} avatarUrl={course.instructor.avatar_url} size={24} />
                      </Link>
                    ) : (
                      <span />
                    )}
                    <StatChip icon={PlayCircle} value={course._count?.lessons || 0} label="Bài học" />
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
