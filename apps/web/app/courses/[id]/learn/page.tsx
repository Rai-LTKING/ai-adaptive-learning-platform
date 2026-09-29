'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../lib/auth-context';
import { useModal } from '../../../../lib/modal-context';
import { fetchApi } from '../../../../lib/api';
import { getCourseQuizDisplay, type CourseQuizAvailability } from '../../../../lib/course-quiz-status';
import { watchedPercent, type VideoProgressSummary } from '../../../../lib/lesson-video';
import LessonVideoPlayer from '../../../../components/LessonVideoPlayer';
import {
  BookOpen,
  CheckCircle,
  Circle,
  PlayCircle,
  HelpCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  FileText,
  CheckCheck,
  Lock,
  Sparkles,
  AlertCircle,
  ExternalLink,
  Shield,
  Eye,
} from 'lucide-react';

interface CourseQuizSummary {
  id: string;
  title: string;
  time_limit?: number;
}

export default function CourseLearnPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading: authLoading } = useAuth();
  const { showAlert } = useModal();
  const courseId = params?.id as string;

  const [course, setCourse] = useState<any>(null);
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [activeLesson, setActiveLesson] = useState<any>(null);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<number>(0);
  const [quizAvailability, setQuizAvailability] = useState<Record<string, CourseQuizAvailability>>({});
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [videoProgress, setVideoProgress] = useState<VideoProgressSummary | null>(null);
  const [isEnrolled, setIsEnrolled] = useState<boolean>(false);
  const [canManage, setCanManage] = useState<boolean>(false);
  const [enrolling, setEnrolling] = useState<boolean>(false);
  const [previewAlertMsg, setPreviewAlertMsg] = useState<string | null>(null);
  const allQuizzes = React.useMemo(() => {
    const byId = new Map<string, CourseQuizSummary>();
    for (const quiz of course?.quizzes || []) byId.set(quiz.id, quiz);
    for (const lesson of course?.lessons || []) {
      for (const quiz of lesson.quizzes || []) if (!byId.has(quiz.id)) byId.set(quiz.id, quiz);
    }
    return Array.from(byId.values());
  }, [course]);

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
          fetchApi(`/enrollments/${courseId}/status`),
        ]);

        if (courseRes.success) {
          const c = courseRes.data.course;
          setCourse(c);

          const enrolled = !!(enrollRes.success && enrollRes.data?.isEnrolled);
          const manage = !!(enrollRes.success && enrollRes.data?.canManage);
          const hasFullAccess = enrolled || manage;

          setIsEnrolled(enrolled);
          setCanManage(manage);

          if (enrollRes.success && enrollRes.data?.enrollment) {
            setProgress(enrollRes.data.enrollment.progress_percentage || 0);
          }
          setQuizAvailability(enrollRes.data?.quizAvailability || {});

          const lessons = c.lessons || [];
          const previewLessons = lessons.filter((l: any) => l.is_preview);

          // If user is not enrolled and cannot manage course
          if (!hasFullAccess) {
            // Case A: Course does NOT have any preview lesson at all
            if (previewLessons.length === 0) {
              await showAlert('Khóa học này không có bài học học thử. Vui lòng đăng ký khóa học để bắt đầu học tập.', 'warning');
              router.replace(`/courses/${courseId}`);
              return;
            }

            // Case B: Course HAS preview lessons -> student can preview those lessons!
            const requestedLessonId = searchParams.get('lessonId');
            if (requestedLessonId) {
              const matchedLesson = lessons.find((l: any) => l.id === requestedLessonId);
              if (matchedLesson && matchedLesson.is_preview) {
                setActiveLessonId(matchedLesson.id);
              } else {
                setPreviewAlertMsg(
                  `Bài học "${matchedLesson?.title || 'đã chọn'}" yêu cầu đăng ký khóa học. Bạn đang ở chế độ học thử miễn phí.`
                );
                setActiveLessonId(previewLessons[0].id);
              }
            } else {
              setActiveLessonId(previewLessons[0].id);
            }
          } else {
            // Full access: user is enrolled or course owner/admin
            const requestedLessonId = searchParams.get('lessonId');
            if (requestedLessonId && lessons.some((l: any) => l.id === requestedLessonId)) {
              setActiveLessonId(requestedLessonId);
            } else if (lessons.length > 0) {
              setActiveLessonId(lessons[0].id);
            }
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    if (courseId) loadData();
  }, [courseId, user, authLoading, router, searchParams]);

  // 2. Fetch specific active lesson detail
  useEffect(() => {
    async function loadLesson() {
      if (!activeLessonId) return;

      try {
        const res = await fetchApi(`/lessons/${activeLessonId}`);
        if (res.success) {
          setActiveLesson(res.data.lesson);
          setVideoProgress(res.data.lesson.video_progress || null);
          if (res.data.lesson.isCompleted) {
            setCompletedLessonIds((prev) => new Set(prev).add(activeLessonId));
          }
        }
      } catch (err: any) {
        console.error(err);
        setPreviewAlertMsg(err.message || 'Không thể tải nội dung bài học này.');
      }
    }

    loadLesson();
  }, [activeLessonId]);

  // 3. Mark Lesson Completed (for enrolled students)
  const handleMarkComplete = async () => {
    if (!activeLessonId) return;
    setCompleting(true);

    try {
      const res = await fetchApi(`/lessons/${activeLessonId}/complete`, { method: 'POST' });
      if (res.success) {
        setCompletedLessonIds((prev) => new Set(prev).add(activeLessonId));
        setProgress(res.data.progress_percentage);
        showAlert(res.message || 'Chúc mừng bạn đã hoàn thành bài học!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi hoàn thành bài học', 'error');
    } finally {
      setCompleting(false);
    }
  };

  // 4. Enroll Handler (for preview students wishing to register)
  const handleEnroll = async () => {
    if (enrolling) return;
    setEnrolling(true);
    try {
      const res = await fetchApi(`/enrollments/${courseId}`, { method: 'POST' });
      if (res.success) {
        setIsEnrolled(true);
        setPreviewAlertMsg(null);
        await showAlert('Chúc mừng bạn đã ghi danh khóa học thành công! Bạn đã mở khóa toàn bộ bài học.', 'success');
        // Refresh page data
        window.location.reload();
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi ghi danh khóa học.', 'error');
    } finally {
      setEnrolling(false);
    }
  };

  // 5. Select lesson from sidebar with access control
  const handleSelectLesson = (lesson: any) => {
    const hasFullAccess = isEnrolled || canManage;
    if (!hasFullAccess && !lesson.is_preview) {
      setPreviewAlertMsg(
        `Bài học "${lesson.title}" không hỗ trợ học thử. Vui lòng đăng ký khóa học để mở khóa bài học này.`
      );
      return;
    }
    setPreviewAlertMsg(null);
    setActiveLessonId(lesson.id);
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">Đang khởi tạo không gian học tập...</div>;
  }

  if (!course) {
    return <div className="text-center py-20 text-slate-500 font-bold">Không tìm thấy khóa học.</div>;
  }

  const hasFullAccess = isEnrolled || canManage;
  const isCurrentCompleted = completedLessonIds.has(activeLessonId);
  // Sinh viên phải xem đủ thời lượng video yêu cầu mới được bấm hoàn thành (server cũng kiểm tra lại).
  const videoLocksCompletion = Boolean(activeLesson?.video_url?.trim()) && !canManage && isEnrolled && !isCurrentCompleted && !videoProgress?.requirement_met;
  const currentQuiz = activeLesson?.quizzes && activeLesson.quizzes.length > 0 ? activeLesson.quizzes[0] : null;

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] overflow-hidden bg-slate-100">
      {/* Top Banner for Free Preview Mode */}
      {!hasFullAccess && (
        <div
          className={`text-white px-4 sm:px-6 py-2.5 shadow-md flex flex-wrap items-center justify-between gap-3 shrink-0 z-10 border-b ${
            course.is_private
              ? 'bg-gradient-to-r from-amber-700 via-orange-700 to-amber-800 border-amber-600'
              : 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 border-emerald-500'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-black uppercase tracking-wider backdrop-blur-xs flex items-center gap-1">
              {course.is_private ? <Lock className="w-3 h-3" /> : null}
              {course.is_private ? 'Khóa Học Riêng Tư' : 'Học Thử Miễn Phí'}
            </span>
            <p className="text-xs sm:text-sm font-semibold">
              {course.is_private
                ? 'Đây là khóa học riêng tư. Bạn chỉ có thể truy cập toàn bộ nội dung khi được giảng viên thêm vào danh sách lớp.'
                : `Bạn đang học thử các bài học miễn phí. Hãy đăng ký khóa học để mở khóa toàn bộ ${course.lessons?.length || 0} bài học, bài tập & thi trắc nghiệm!`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!course.is_private && (
              <button
                onClick={handleEnroll}
                disabled={enrolling}
                className="px-4 py-1.5 bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-black rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                {enrolling ? 'Đang ghi danh...' : 'Đăng Ký Khóa Học Ngay'}
              </button>
            )}
            <Link
              href={`/courses/${courseId}`}
              className="px-3 py-1.5 bg-black/20 hover:bg-black/30 text-white text-xs font-bold rounded-xl transition-all"
            >
              Xem thông tin khóa học
            </Link>
          </div>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* 1. Lessons Sidebar */}
        <aside className="w-80 sm:w-96 bg-white border-r border-slate-200 flex flex-col justify-between flex-shrink-0">
          <div className="flex flex-col h-full overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-slate-100 shrink-0">
              <Link
                href={`/courses/${courseId}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-brand-600 mb-2 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Quay lại trang khóa học
              </Link>
              <h2 className="font-bold text-sm text-slate-900 line-clamp-1">{course.title}</h2>

              {/* Progress Bar or Preview Badge */}
              {hasFullAccess ? (
                <div className="mt-3">
                  <div className="flex justify-between text-xs font-bold text-slate-600 mb-1">
                    <span>Tiến độ học tập</span>
                    <span className="text-brand-600">{progress}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="mt-2.5 p-2 bg-emerald-50/80 rounded-xl border border-emerald-200/80 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                    <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />
                    Chế độ học thử
                  </span>
                  <button
                    onClick={handleEnroll}
                    disabled={enrolling}
                    className="text-[11px] font-black text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                  >
                    Đăng ký ngay
                  </button>
                </div>
              )}
            </div>

            {/* Lessons List */}
            <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
              {course.lessons?.map((lesson: any, index: number) => {
                const isActive = lesson.id === activeLessonId;
                const isDone = completedLessonIds.has(lesson.id);
                const isLocked = !hasFullAccess && !lesson.is_preview;

                return (
                  <button
                    key={lesson.id}
                    onClick={() => handleSelectLesson(lesson)}
                    className={`w-full text-left p-3.5 sm:p-4 flex items-start gap-3 transition-colors ${
                      isActive
                        ? 'bg-brand-50/80 border-l-4 border-brand-600'
                        : isLocked
                        ? 'bg-slate-50/40 hover:bg-slate-100/70 text-slate-400 opacity-80'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {isDone ? (
                        <CheckCircle className="w-5 h-5 text-emerald-500" />
                      ) : isLocked ? (
                        <Lock className="w-4 h-4 text-slate-400" />
                      ) : (
                        <Circle className={`w-5 h-5 ${isActive ? 'text-brand-600' : 'text-slate-300'}`} />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p
                          className={`text-xs font-bold truncate ${
                            isActive
                              ? 'text-brand-700'
                              : isLocked
                              ? 'text-slate-500'
                              : 'text-slate-800'
                          }`}
                        >
                          Bài {index + 1}: {lesson.title}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        {lesson.is_preview && (
                          <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Học thử
                          </span>
                        )}
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                            <Lock className="w-2.5 h-2.5" /> Khóa
                          </span>
                        )}
                        {lesson.quizzes?.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                            <HelpCircle className="w-2.5 h-2.5" /> Có kiểm tra
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Quizzes Section on Sidebar */}
            {allQuizzes.length > 0 && (
              <div className="p-3 border-t border-slate-200 bg-amber-50/30 shrink-0">
                <div className="px-2 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-800 flex items-center justify-between">
                  <span>Bài kiểm tra trắc nghiệm ({allQuizzes.length})</span>
                  <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                </div>
                <div className="space-y-1.5 mt-1.5 max-h-36 overflow-y-auto">
                  {allQuizzes.map((qz) => {
                    const display = getCourseQuizDisplay(quizAvailability[qz.id]);
                    return hasFullAccess && display.canStart ? (
                      <Link
                        key={qz.id}
                        href={`/courses/${courseId}/quiz/${qz.id}`}
                        className={`flex items-center justify-between p-2 rounded-xl text-xs font-bold text-slate-800 border shadow-2xs transition-all group ${display.kind === 'retake' ? 'bg-blue-50 hover:bg-blue-100 border-blue-200' : 'bg-white hover:bg-amber-100/60 border-amber-200/80'}`}
                      >
                        <div className="flex items-center gap-2 truncate pr-2">
                          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                          <span className="truncate">{qz.title}</span>
                        </div>
                        <span className="text-[10px] text-amber-700 font-bold px-2 py-0.5 rounded-lg bg-amber-100 shrink-0 group-hover:bg-amber-600 group-hover:text-white transition-colors">{display.kind === 'resume' ? 'Tiếp tục' : display.kind === 'retake' ? 'Làm lại' : 'Vào thi'}</span>
                      </Link>
                    ) : hasFullAccess ? (
                      <div key={qz.id} className="flex items-center justify-between gap-2 p-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 border border-slate-200" title={display.explanation || undefined}>
                        <span className="truncate">{qz.title}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-lg bg-slate-200 shrink-0">{display.badge ? `${display.badge} · ${display.action}` : display.action}</span>
                      </div>
                    ) : (
                      <button
                        key={qz.id}
                        type="button"
                        onClick={handleEnroll}
                        className="w-full flex items-center justify-between p-2 rounded-xl text-xs font-bold text-slate-500 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-all text-left cursor-pointer"
                        title="Đăng ký khóa học để làm bài thi này"
                      >
                        <div className="flex items-center gap-2 truncate pr-2">
                          <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{qz.title}</span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-bold px-2 py-0.5 rounded-lg bg-slate-200 shrink-0">
                          Cần đăng ký
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Footer info */}
            <div className="p-3 border-t border-slate-100 bg-slate-50 text-[11px] text-slate-500 text-center shrink-0">
              Smart LMS • Không gian học tập cá nhân hóa
            </div>
          </div>
        </aside>

        {/* 2. Main Lesson Content Area */}
        <main className="flex-1 overflow-y-auto p-6 sm:p-10 flex flex-col justify-between">
          {previewAlertMsg && (
            <div className="max-w-4xl mx-auto w-full mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>{previewAlertMsg}</span>
              </div>
              {!course.is_private && (
                <button
                  onClick={handleEnroll}
                  disabled={enrolling}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer"
                >
                  {enrolling ? 'Đang đăng ký...' : 'Đăng Ký Khóa Học'}
                </button>
              )}
            </div>
          )}

          {activeLesson ? (
            <div className="max-w-4xl mx-auto w-full space-y-8">
              {/* Title Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
                      Đang học bài
                    </span>
                    {activeLesson.is_preview && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                        Bài học thử miễn phí
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
                    {activeLesson.title}
                  </h1>
                </div>

                {!hasFullAccess && !course.is_private && (
                  <button
                    onClick={handleEnroll}
                    disabled={enrolling}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {enrolling ? 'Đang đăng ký...' : 'Đăng Ký Khóa Học Toàn Bộ'}
                  </button>
                )}
              </div>

              {/* Dynamic Video Player: Cloudinary Video, Direct MP4, or YouTube */}
              {activeLesson.video_url?.trim() && !canManage && (
                <LessonVideoPlayer
                  key={`${activeLesson.id}:${activeLesson.video_url}`}
                  lessonId={activeLesson.id}
                  url={activeLesson.video_url.trim()}
                  title={activeLesson.title}
                  trackProgress={isEnrolled}
                  initialProgress={activeLesson.video_progress || null}
                  onProgressChange={setVideoProgress}
                />
              )}
              {activeLesson.video_url && canManage && (() => {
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
                <div className="prose prose-slate max-w-none text-slate-800 leading-relaxed space-y-4">
                  {activeLesson.content ? (
                    <div
                      className="lesson-rich-body leading-relaxed text-slate-800 text-sm sm:text-base space-y-3"
                      dangerouslySetInnerHTML={{ __html: activeLesson.content }}
                    />
                  ) : (
                    <p className="text-base text-slate-500 font-normal italic">
                      Nội dung chi tiết của bài học đang được giảng viên hoàn thiện.
                    </p>
                  )}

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
                  {canManage ? (
                    <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                      <Shield className="w-4 h-4 text-amber-600" />
                      <span>Chế độ xem trước bài giảng (Giảng viên)</span>
                    </div>
                  ) : hasFullAccess ? (
                    <div className="flex flex-col gap-1.5">
                    <button
                      onClick={handleMarkComplete}
                      disabled={completing || isCurrentCompleted || videoLocksCompletion}
                      className={`px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all ${
                        isCurrentCompleted
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                          : 'bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-brand-600'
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
                    {videoLocksCompletion && (
                      <span className="text-[11px] font-semibold text-amber-700">
                        Xem tối thiểu {Math.round((videoProgress?.required_ratio ?? 0.5) * 100)}% video để mở khóa (đã xem {watchedPercent(videoProgress)}%).
                      </span>
                    )}
                    </div>
                  ) : !course.is_private ? (
                    <button
                      type="button"
                      onClick={handleEnroll}
                      disabled={enrolling}
                      className="px-5 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-500/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" />
                      {enrolling ? 'Đang ghi danh...' : 'Đăng ký khóa học để lưu tiến độ hoàn thành'}
                    </button>
                  ) : null}
                </div>

                {/* Show current lesson quiz OR first available course quiz */}
                {(() => {
                  const targetQuiz =
                    currentQuiz || allQuizzes[0] || null;
                  if (!targetQuiz) return null;
                  const display = getCourseQuizDisplay(quizAvailability[targetQuiz.id]);

                  return canManage ? (
                    <Link
                      href={`/courses/${courseId}/quiz/${targetQuiz.id}`}
                      className="px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-900 text-white shadow-md transition-all flex items-center gap-2"
                    >
                      <Eye className="w-4 h-4 text-slate-300" />
                      Xem trước đề thi: {targetQuiz.title} ({targetQuiz.time_limit || 15} phút)
                    </Link>
                  ) : hasFullAccess && display.canStart ? (
                    <Link
                      href={`/courses/${courseId}/quiz/${targetQuiz.id}`}
                      className="px-5 py-2.5 rounded-xl font-bold text-xs bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/20 flex items-center gap-2 transition-all"
                    >
                      <HelpCircle className="w-4 h-4" />
                      {display.kind === 'resume' ? 'Tiếp tục' : display.kind === 'retake' ? 'Làm lại' : 'Làm bài kiểm tra'}: {targetQuiz.title} ({targetQuiz.time_limit || 15} phút)
                    </Link>
                  ) : hasFullAccess ? (
                    <span className="px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-2" title={display.explanation || undefined}>
                      <Lock className="w-4 h-4" /> {targetQuiz.title}: {display.badge ? `${display.badge} · ${display.action}` : display.action}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleEnroll}
                      className="px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 flex items-center gap-2 transition-all cursor-pointer"
                      title="Đăng ký khóa học để làm bài kiểm tra"
                    >
                      <Lock className="w-4 h-4 text-slate-400" />
                      Đăng ký để thi trắc nghiệm ({targetQuiz.title})
                    </button>
                  );
                })()}
              </div>
            </div>
          ) : (
            <div className="text-center py-20 text-slate-400">Vui lòng chọn bài học ở danh sách bên trái.</div>
          )}
        </main>
      </div>
    </div>
  );
}
