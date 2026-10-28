'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../lib/auth-context';
import { fetchApi } from '../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { prefetchCourse } from '../lib/queries';
import { BookOpen, Users, PlayCircle, Award, Sparkles, CheckCircle2, Clock, ChevronRight, BarChart2, GraduationCap } from 'lucide-react';
import { courseLevelLabel } from '@khoaluanlms/ui-semantics';
import { CourseCover, CourseProgress, CoverChip, HeroBackdrop, SkeletonCards, StatCard, cardSurface } from '../components/ui';

interface Course {
  id: string;
  title: string;
  description: string;
  thumbnail_url: string;
  level: string;
  status: string;
  instructor: {
    id: string;
    full_name: string;
    avatar_url: string;
  };
  category: {
    id: string;
    name: string;
  };
  _count: {
    lessons: number;
    enrollments: number;
  };
}

interface PublicStats {
  courses: number;
  students: number;
  instructors: number;
}

interface EnrolledCourse {
  id: string;
  progress_percentage: number;
  status: string;
  course: Course;
}

export default function HomePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [courses, setCourses] = useState<Course[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [myCourses, setMyCourses] = useState<EnrolledCourse[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const [coursesRes, catRes, statsRes] = await Promise.all([
          fetchApi('/courses'),
          fetchApi('/categories'),
          fetchApi('/stats/public').catch(() => null),
        ]);

        if (coursesRes.success) setCourses(coursesRes.data.courses);
        if (statsRes?.success) setStats(statsRes.data);
        if (catRes.success) setCategories(catRes.data.categories);

        if (user) {
          try {
            const enrollRes = await fetchApi('/enrollments/my-courses');
            if (enrollRes.success) setMyCourses(enrollRes.data.enrollments);
          } catch (e) {
            // Not enrolled or not student
          }
        }
      } catch (err) {
        console.error('Lỗi tải dữ liệu:', err);
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, [user]);

  const filteredCourses = selectedCategory === 'ALL'
    ? courses
    : courses.filter((c) => c.category?.id === selectedCategory);

  return (
    <div className="min-h-screen">
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-indigo-950 via-brand-900 to-slate-900 text-white pt-16 pb-20 px-4 sm:px-6 lg:px-8">
        <HeroBackdrop />
        <div className="relative max-w-5xl mx-auto text-center space-y-6">
          <div className="inline-flex max-w-full items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-indigo-100 text-xs font-semibold shadow-inner animate-fade-up">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Nền Tảng Giáo Dục Số Thế Hệ Mới • Ứng Dụng AI Cá Nhân Hóa
          </div>

          <h1 className="mx-auto max-w-4xl text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-tight text-white animate-fade-up [animation-delay:60ms]">
            Nâng Tầm Tri Thức Với{' '}
            <span className="bg-gradient-to-r from-amber-300 via-indigo-200 to-white bg-clip-text text-transparent">
              Lộ Trình Học Cá Nhân Hóa
            </span>
          </h1>
          <p className="text-base sm:text-lg text-indigo-200/90 max-w-3xl mx-auto font-light leading-relaxed">
            Học theo lộ trình riêng, có <span className="text-white font-medium">AI Tutor</span> hỗ trợ.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="#courses-catalog"
              className="whitespace-nowrap px-6 py-3 rounded-xl bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 text-white font-bold text-sm shadow-glow-brand transition-ui hover:-translate-y-0.5"
            >
              Khám Phá Khóa Học
            </a>
            <Link
              href="/register"
              className="whitespace-nowrap px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm backdrop-blur-sm border border-white/20 transition-ui hover:-translate-y-0.5"
            >
              Bắt Đầu Học Miễn Phí
            </Link>
          </div>

          {/* Số liệu thật từ /api/stats/public */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 max-w-4xl mx-auto pt-6 text-left animate-fade-up [animation-delay:120ms]">
            <StatCard dark icon={BookOpen} label="Chương trình" value={stats ? stats.courses : '—'} unit={stats ? 'khóa học' : undefined} hint="Đang mở ghi danh" />
            <StatCard dark icon={GraduationCap} label="Người học" value={stats ? stats.students : '—'} unit={stats ? 'sinh viên' : undefined} hint="Đang theo học" />
            <StatCard dark icon={Sparkles} label="Trợ lý AI" value="AI Tutor" hint="Hỏi đáp theo tài liệu khóa" />
            <StatCard dark icon={Users} label="Đội ngũ" value={stats ? stats.instructors : '—'} unit={stats ? 'giảng viên' : undefined} hint="Phụ trách khóa học" />
          </div>
        </div>
      </section>

      {/* 2. My Learning Section (If enrolled courses exist) */}
      {myCourses.length > 0 && (
        <section id="my-learning" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-6 h-6 text-brand-600" />
                Khóa học của tôi
              </h2>
              <p className="text-sm text-slate-500 mt-1">Tiếp tục tiến độ học tập và làm bài kiểm tra</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {myCourses.map((item) => (
              <div
                key={item.id}
                onMouseEnter={() => prefetchCourse(queryClient, item.course.id)}
                onFocus={() => prefetchCourse(queryClient, item.course.id)}
                onTouchStart={() => prefetchCourse(queryClient, item.course.id)}
                className={`${cardSurface} p-5 flex flex-col justify-between`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="min-w-0 truncate font-semibold text-brand-600 bg-brand-50 px-2.5 py-1 rounded-md">
                      {item.course.category?.name || 'Khóa học'}
                    </span>
                    <span
                      className={`shrink-0 whitespace-nowrap font-semibold px-2 py-0.5 rounded ${
                        item.progress_percentage >= 100
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-amber-50 text-amber-600'
                      }`}
                    >
                      {item.progress_percentage >= 100 ? 'Đã hoàn thành' : 'Đang học'}
                    </span>
                  </div>

                  <h3 className="font-bold text-base text-slate-800 line-clamp-2 mb-2">
                    {item.course.title}
                  </h3>

                  {/* Progress Bar */}
                  <div className="mt-4">
                    <CourseProgress value={item.progress_percentage} label="Tiến độ" />
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                  {item.course.instructor?.id ? (
                    <Link
                      href={`/profile/${item.course.instructor.id}`}
                      className="text-xs text-slate-500 hover:text-brand-600 transition-colors flex items-center gap-1 font-semibold group/inst truncate max-w-[55%]"
                      title={`Xem hồ sơ giảng viên ${item.course.instructor.full_name}`}
                    >
                      <span className="truncate">GV: {item.course.instructor.full_name}</span>
                      <ChevronRight className="w-3 h-3 text-slate-500 group-hover/inst:text-brand-600 group-hover/inst:translate-x-0.5 transition-ui shrink-0" />
                    </Link>
                  ) : (
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <PlayCircle className="w-4 h-4 text-slate-500" />
                      {item.course._count?.lessons || 0} bài học
                    </span>
                  )}
                  <Link
                    href={`/courses/${item.course.id}/learn`}
                    className="group/go inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-brand-600 hover:text-brand-700 shrink-0"
                  >
                    Vào học ngay <ChevronRight className="w-4 h-4 transition-transform group-hover/go:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Catalog Section */}
      <section id="courses-catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
              Khám Phá Khóa Học
            </h2>
          </div>

          {/* Category Filter Pills */}
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:justify-end sm:overflow-visible sm:px-0 sm:pb-0 [scrollbar-width:none]">
            <button
              onClick={() => setSelectedCategory('ALL')}
              className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-semibold transition-ui ${
                selectedCategory === 'ALL'
                  ? 'bg-brand-600 text-white shadow-glow-brand'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-brand-200 hover:text-brand-700'
              }`}
            >
              Tất cả ({courses.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 whitespace-nowrap px-4 py-2 rounded-xl text-xs font-semibold transition-ui ${
                  selectedCategory === cat.id
                    ? 'bg-brand-600 text-white shadow-glow-brand'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-brand-200 hover:text-brand-700'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <SkeletonCards count={6} label="Đang tải khóa học" />
        ) : filteredCourses.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
            <p className="text-slate-500 font-medium">Chưa có khóa học nào trong danh mục này.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredCourses.map((course, index) => (
              <div
                key={course.id}
                onMouseEnter={() => prefetchCourse(queryClient, course.id)}
                onFocus={() => prefetchCourse(queryClient, course.id)}
                onTouchStart={() => prefetchCourse(queryClient, course.id)}
                style={index < 6 ? { animationDelay: `${index * 40}ms` } : undefined}
                className={`group ${cardSurface} overflow-hidden flex flex-col justify-between animate-fade-up`}
              >
                <div>
                  {/* Thumbnail */}
                  <CourseCover
                    src={course.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80'}
                    alt={course.title}
                    className="h-48"
                    topLeft={course.category?.name ? <CoverChip>{course.category.name}</CoverChip> : null}
                    badge={<CoverChip dark>{courseLevelLabel(course.level) || course.level}</CoverChip>}
                  />

                  {/* Body */}
                  <div className="p-6">
                    <h3 className="font-bold text-lg text-slate-900 line-clamp-2 hover:text-brand-600 transition-colors">
                      <Link href={`/courses/${course.id}`}>{course.title}</Link>
                    </h3>
                    <p className="text-slate-600 text-sm mt-2 line-clamp-3 leading-relaxed">
                      {course.description}
                    </p>

                    {/* Instructor */}
                    {course.instructor?.id ? (
                      <Link
                        href={`/profile/${course.instructor.id}`}
                        className="flex items-center gap-3 mt-5 pt-4 border-t border-slate-100 hover:bg-slate-50 p-2 -mx-2 rounded-xl transition-ui group/inst"
                        title={`Xem hồ sơ giảng viên ${course.instructor.full_name}`}
                      >
                        <img
                          src={
                            course.instructor.avatar_url ||
                            `https://ui-avatars.com/api/?name=${encodeURIComponent(
                              course.instructor.full_name || 'GV'
                            )}&background=random`
                          }
                          alt={course.instructor.full_name}
                          className="w-8 h-8 rounded-full ring-2 ring-slate-100 group-hover/inst:ring-brand-500 object-cover transition-ui"
                        />
                        <div className="text-xs min-w-0">
                          <p className="font-bold text-slate-800 group-hover/inst:text-brand-600 transition-colors flex items-center gap-1 truncate">
                            {course.instructor.full_name}
                            <ChevronRight className="w-3 h-3 text-slate-500 group-hover/inst:text-brand-600 group-hover/inst:translate-x-0.5 transition-ui shrink-0" />
                          </p>
                          <p className="text-slate-500 text-xs">Giảng viên phụ trách</p>
                        </div>
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3 mt-5 pt-4 border-t border-slate-100">
                        <img
                          src={
                            course.instructor?.avatar_url ||
                            `https://ui-avatars.com/api/?name=${encodeURIComponent(
                              course.instructor?.full_name || 'GV'
                            )}&background=random`
                          }
                          alt={course.instructor?.full_name}
                          className="w-8 h-8 rounded-full ring-2 ring-slate-100 object-cover"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-slate-800">{course.instructor?.full_name || 'Chưa cập nhật'}</p>
                          <p className="text-slate-500 text-xs">Giảng viên phụ trách</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer action */}
                <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 flex items-center gap-1.5 font-medium whitespace-nowrap">
                    <BookOpen className="w-4 h-4 text-brand-500" />
                    {course._count?.lessons || 0} bài học
                  </span>
                  <Link
                    href={`/courses/${course.id}`}
                    className="whitespace-nowrap px-4 py-2 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg shadow-glow-brand transition-ui hover:-translate-y-0.5"
                  >
                    Xem chi tiết
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
