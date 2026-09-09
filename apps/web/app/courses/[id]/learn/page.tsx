'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../lib/auth-context';
import { fetchApi } from '../../../../lib/api';
import { BookOpen, CheckCircle, Circle, PlayCircle, HelpCircle, ArrowLeft, ArrowRight, Award, FileText, CheckCheck } from 'lucide-react';

export default function CourseLearnPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const courseId = params?.id as string;

  const [course, setCourse] = useState<any>(null);
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [activeLesson, setActiveLesson] = useState<any>(null);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);

  // 1. Fetch Course & Enrollments
  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.push('/login');
      return;
    }

    async function loadData() {

      try {
        const [courseRes, enrollRes] = await Promise.all([
          fetchApi(`/courses/${courseId}`),
          fetchApi(`/enrollments/${courseId}/status`)
        ]);

        if (courseRes.success) {
          const c = courseRes.data.course;
          setCourse(c);

          if (enrollRes.success && enrollRes.data.enrollment) {
            setProgress(enrollRes.data.enrollment.progress_percentage || 0);
          }

          if (c.lessons && c.lessons.length > 0) {
            setActiveLessonId(c.lessons[0].id);
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    if (courseId) loadData();
  }, [courseId, user, router]);

  // 2. Fetch specific active lesson detail
  useEffect(() => {
    async function loadLesson() {
      if (!activeLessonId) return;

      try {
        const res = await fetchApi(`/lessons/${activeLessonId}`);
        if (res.success) {
          setActiveLesson(res.data.lesson);
          if (res.data.lesson.isCompleted) {
            setCompletedLessonIds((prev) => new Set(prev).add(activeLessonId));
          }
        }
      } catch (err: any) {
        console.error(err);
      }
    }

    loadLesson();
  }, [activeLessonId]);

  // 3. Mark Lesson Completed
  const handleMarkComplete = async () => {
    if (!activeLessonId) return;
    setCompleting(true);

    try {
      const res = await fetchApi(`/lessons/${activeLessonId}/complete`, { method: 'POST' });
      if (res.success) {
        setCompletedLessonIds((prev) => new Set(prev).add(activeLessonId));
        setProgress(res.data.progress_percentage);
      }
    } catch (err: any) {
      alert(err.message || 'Lỗi khi hoàn thành bài học');
    } finally {
      setCompleting(false);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">Đang khởi tạo không gian học tập...</div>;
  }

  if (!course) {
    return <div className="text-center py-20 text-slate-500 font-bold">Không tìm thấy khóa học.</div>;
  }

  const isCurrentCompleted = completedLessonIds.has(activeLessonId);
  const currentQuiz = activeLesson?.quizzes && activeLesson.quizzes.length > 0 ? activeLesson.quizzes[0] : null;

  return (
    <div className="flex h-[calc(100vh-4rem)] overflow-hidden bg-slate-100">
      {/* 1. Lessons Sidebar */}
      <aside className="w-80 sm:w-96 bg-white border-r border-slate-200 flex flex-col justify-between flex-shrink-0">
        <div>
          {/* Header */}
          <div className="p-4 border-b border-slate-100">
            <Link
              href={`/courses/${courseId}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-brand-600 mb-2 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Quay lại trang khóa học
            </Link>
            <h2 className="font-bold text-sm text-slate-900 line-clamp-1">{course.title}</h2>

            {/* Progress Bar */}
            <div className="mt-3">
              <div className="flex justify-between text-xs font-bold text-slate-600 mb-1">
                <span>Tiến độ học tập</span>
                <span className="text-brand-600">{progress}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }}
                ></div>
              </div>
            </div>
          </div>

          {/* Lessons List */}
          <div className="overflow-y-auto max-h-[calc(100vh-22rem)] divide-y divide-slate-50">
            {course.lessons?.map((lesson: any, index: number) => {
              const isActive = lesson.id === activeLessonId;
              const isDone = completedLessonIds.has(lesson.id);

              return (
                <button
                  key={lesson.id}
                  onClick={() => setActiveLessonId(lesson.id)}
                  className={`w-full text-left p-4 flex items-start gap-3 transition-colors ${
                    isActive
                      ? 'bg-brand-50/70 border-l-4 border-brand-600'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="mt-0.5">
                    {isDone ? (
                      <CheckCircle className="w-5 h-5 text-emerald-500" />
                    ) : (
                      <Circle className={`w-5 h-5 ${isActive ? 'text-brand-600' : 'text-slate-300'}`} />
                    )}
                  </div>

                  <div className="flex-1">
                    <p className={`text-xs font-bold ${isActive ? 'text-brand-700' : 'text-slate-800'}`}>
                      Bài {index + 1}: {lesson.title}
                    </p>
                    {lesson.quizzes?.length > 0 && (
                      <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                        <HelpCircle className="w-2.5 h-2.5" /> Có bài kiểm tra
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Quizzes Section on Sidebar */}
          {course.quizzes && course.quizzes.length > 0 && (
            <div className="p-3 border-t border-slate-200 bg-amber-50/30">
              <div className="px-2 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-800 flex items-center justify-between">
                <span>Bài kiểm tra trắc nghiệm ({course.quizzes.length})</span>
                <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <div className="space-y-1.5 mt-1.5 max-h-36 overflow-y-auto">
                {course.quizzes.map((qz: any) => (
                  <Link
                    key={qz.id}
                    href={`/courses/${courseId}/quiz/${qz.id}`}
                    className="flex items-center justify-between p-2.5 rounded-xl text-xs font-bold text-slate-800 bg-white hover:bg-amber-100/60 border border-amber-200/80 shadow-xs transition-all group"
                  >
                    <div className="flex items-center gap-2 truncate pr-2">
                      <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                      <span className="truncate">{qz.title}</span>
                    </div>
                    <span className="text-[10px] text-amber-700 font-bold px-2 py-0.5 rounded-lg bg-amber-100 shrink-0 group-hover:bg-amber-600 group-hover:text-white transition-colors">
                      Vào thi
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 text-[11px] text-slate-500 text-center">
          Smart LMS • Không gian học tập cá nhân hóa
        </div>
      </aside>

      {/* 2. Main Lesson Content Area */}
      <main className="flex-1 overflow-y-auto p-6 sm:p-10 flex flex-col justify-between">
        {activeLesson ? (
          <div className="max-w-4xl mx-auto w-full space-y-8">
            {/* Title Header */}
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
                Đang học bài
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
                {activeLesson.title}
              </h1>
            </div>

            {/* Dynamic Video Player: Cloudinary Video, Direct MP4, or YouTube */}
            {activeLesson.video_url && (() => {
              const url = activeLesson.video_url.trim();
              const ytRegExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
              const ytMatch = url.match(ytRegExp);
              const ytId = ytMatch && ytMatch[2].length === 11 ? ytMatch[2] : null;

              return (
                <div className="aspect-video w-full bg-slate-950 rounded-3xl overflow-hidden shadow-2xl flex items-center justify-center text-white relative border border-slate-800">
                  {ytId ? (
                    <iframe
                      className="w-full h-full"
                      src={`https://www.youtube.com/embed/${ytId}?autoplay=0&rel=0`}
                      title={activeLesson.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      controls
                      controlsList="nodownload"
                      className="w-full h-full object-contain"
                      src={url}
                      key={url}
                    >
                      Trình duyệt của bạn không hỗ trợ thẻ video HTML5.
                    </video>
                  )}
                </div>
              );
            })()}

            {/* Lesson Body Content */}
            <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-sm">
              <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4">
                Nội dung bài học
              </h3>
              <div className="prose prose-slate max-w-none text-slate-700 leading-relaxed space-y-4">
                <p className="text-base font-normal">
                  {activeLesson.content || 'Nội dung chi tiết của bài học đang được giảng viên hoàn thiện.'}
                </p>

                {activeLesson.summary && (
                  <div className="p-4 rounded-2xl bg-brand-50 border border-brand-100 text-brand-900 text-sm">
                    <p className="font-bold flex items-center gap-1.5 mb-1">
                      <FileText className="w-4 h-4 text-brand-600" /> Tóm tắt cốt lõi:
                    </p>
                    {activeLesson.summary}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200">
              <div>
                <button
                  onClick={handleMarkComplete}
                  disabled={completing || isCurrentCompleted}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all ${
                    isCurrentCompleted
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                      : 'bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-500/20'
                  }`}
                >
                  {isCurrentCompleted ? (
                    <>
                      <CheckCheck className="w-4 h-4" /> Đã hoàn thành bài học
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" /> {completing ? 'Đang lưu...' : 'Hoàn thành bài này'}
                    </>
                  )}
                </button>
              </div>

                {/* Show current lesson quiz OR first available course quiz */}
                {(() => {
                  const targetQuiz = currentQuiz || (course?.quizzes && course.quizzes.length > 0 ? course.quizzes[0] : null);
                  if (!targetQuiz) return null;
                  return (
                    <Link
                      href={`/courses/${courseId}/quiz/${targetQuiz.id}`}
                      className="px-5 py-2.5 rounded-xl font-bold text-xs bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/20 flex items-center gap-2 transition-all"
                    >
                      <HelpCircle className="w-4 h-4" />
                      Làm bài kiểm tra: {targetQuiz.title} ({targetQuiz.time_limit || 15} phút)
                    </Link>
                  );
                })()}
            </div>
          </div>
        ) : (
          <div className="text-center py-20 text-slate-400">Vui lòng chọn bài học ở danh sách bên trái.</div>
        )}
      </main>
    </div>
  );
}
