'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../lib/auth-context';
import { fetchApi } from '../../../lib/api';
import { BookOpen, Users, Clock, CheckCircle2, PlayCircle, HelpCircle, Shield, ArrowRight, Sparkles } from 'lucide-react';

export default function CourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const courseId = params?.id as string;

  const [course, setCourse] = useState<any>(null);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);

  useEffect(() => {
    async function fetchCourse() {
      try {
        const res = await fetchApi(`/courses/${courseId}`);
        if (res.success) {
          setCourse(res.data.course);
        }

        if (user) {
          try {
            const enrollCheck = await fetchApi(`/enrollments/${courseId}/status`);
            if (enrollCheck.success) {
              setIsEnrolled(enrollCheck.data.isEnrolled);
            }
          } catch (e) {}
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    if (courseId) fetchCourse();
  }, [courseId, user]);

  const handleEnroll = async () => {
    if (!user) {
      router.push('/login');
      return;
    }

    setEnrolling(true);
    try {
      const res = await fetchApi(`/enrollments/${courseId}`, { method: 'POST' });
      if (res.success) {
        setIsEnrolled(true);
        router.push(`/courses/${courseId}/learn`);
      }
    } catch (err: any) {
      alert(err.message || 'Ghi danh thất bại');
    } finally {
      setEnrolling(false);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">Đang tải thông tin khóa học...</div>;
  }

  if (!course) {
    return <div className="text-center py-20 text-slate-500 font-bold">Không tìm thấy khóa học này.</div>;
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Top Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        {/* Left: Main Course Info */}
        <div className="lg:col-span-2 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-brand-50 text-brand-700 text-xs font-bold">
            {course.category?.name}
          </div>

          <h1 className="text-3xl sm:text-4xl font-black text-slate-900 leading-tight">
            {course.title}
          </h1>

          <p className="text-slate-600 text-base leading-relaxed">
            {course.description}
          </p>

          {/* Instructor Card */}
          <div className="flex items-center gap-4 p-4 rounded-2xl bg-white border border-slate-200">
            <img
              src={course.instructor?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(course.instructor?.full_name || 'GV')}`}
              alt={course.instructor?.full_name}
              className="w-12 h-12 rounded-full object-cover ring-2 ring-brand-500/20"
            />
            <div>
              <p className="text-sm font-bold text-slate-900">{course.instructor?.full_name}</p>
              <p className="text-xs text-slate-500">Giảng viên bộ môn • {course.instructor?.email}</p>
            </div>
          </div>

          {/* Curriculum / Lessons Outline */}
          <div className="pt-6">
            <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-brand-600" />
              Nội dung chương trình ({course.lessons?.length || 0} bài học)
            </h2>

            <div className="space-y-3">
              {course.lessons?.map((lesson: any, index: number) => (
                <div
                  key={lesson.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between hover:border-brand-500/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold">
                      {index + 1}
                    </span>
                    <div>
                      <h4 className="text-sm font-semibold text-slate-800">{lesson.title}</h4>
                      {lesson.summary && (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{lesson.summary}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {lesson.quizzes?.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                        <HelpCircle className="w-3 h-3" /> Quiz
                      </span>
                    )}
                    {lesson.is_preview && (
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                        Học thử
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Enrollment Card */}
        <div className="lg:col-span-1">
          <div className="sticky top-24 bg-white border border-slate-200 rounded-3xl p-6 shadow-lg space-y-6">
            <div className="relative h-48 rounded-2xl overflow-hidden bg-slate-100">
              <img
                src={course.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80'}
                alt={course.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-3 text-sm text-slate-600">
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <span>Cấp độ:</span>
                <span className="font-bold text-slate-900">{course.level}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <span>Tổng bài học:</span>
                <span className="font-bold text-slate-900">{course.lessons?.length || 0} bài</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <span>Số học viên:</span>
                <span className="font-bold text-slate-900">{course._count?.enrollments || 0} học viên</span>
              </div>
              <div className="flex justify-between items-center py-2">
                <span>Truy cập:</span>
                <span className="font-bold text-emerald-600">Trọn đời</span>
              </div>
            </div>

            {isEnrolled ? (
              <Link
                href={`/courses/${courseId}/learn`}
                className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-md shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 text-sm"
              >
                Tiếp Tục Học Bài <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <button
                onClick={handleEnroll}
                disabled={enrolling}
                className="w-full py-3.5 px-4 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-2xl shadow-md shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {enrolling ? 'Đang ghi danh...' : 'Đăng Ký Khóa Học Ngay'}
              </button>
            )}

            <p className="text-center text-[11px] text-slate-400">
              Cam kết chất lượng • Học tập linh hoạt mọi lúc mọi nơi
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
