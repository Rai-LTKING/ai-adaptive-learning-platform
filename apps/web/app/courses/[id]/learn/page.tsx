'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sanitizeLessonHtml } from '../../../../lib/safe-html';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../lib/auth-context';
import { useLearningPresence } from '../../../../lib/learning-tracker';
import CourseSearchBox from '../../../../components/ai/CourseSearchBox';
import AIAssistantPanel, { openAssistant } from '../../../../components/ai/AIAssistantPanel';
import AiMarkdown from '../../../../components/ai/AiMarkdown';
import PracticeDialog from '../../../../components/ai/PracticeDialog';
import FlashcardReviewDialog from '../../../../components/ai/FlashcardReviewDialog';
import LearningPathWidget from '../../../../components/ai/LearningPathWidget';
import { useModal } from '../../../../lib/modal-context';
import { fetchApi } from '../../../../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { courseQuery, enrollStatusQuery, lessonQuery, qk } from '../../../../lib/queries';
import { notify } from '../../../../lib/notify';
import { getCourseQuizDisplay, quizOverviewHref, type CourseQuizAvailability } from '../../../../lib/course-quiz-status';
import { watchedPercent, youtubeVideoId, type VideoProgressSummary } from '../../../../lib/lesson-video';
import {
  formatDateTime,
  groupCourseContent,
  lessonNeighbors,
  mergeCourseQuizzes,
  nextLessonId as findNextLessonId,
} from '../../../../lib/course-structure';
import LessonVideoPlayer from '../../../../components/LessonVideoPlayer';
import AssignmentSubmitModal from '../../../../components/course/AssignmentSubmitModal';
import { AssignmentRow, MaterialRow, QuizRow, type AssignmentItem, type MaterialItem, type QuizItem } from '../../../../components/course/CourseItemRows';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCheck,
  FileText,
  FolderOpen,
  HelpCircle,
  ListChecks,
  Lock,
  Menu,
  Shield,
  Sparkles,
  Video,
  X, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useEscapeClose } from '../../../../components/ui/Overlay';
import { LearnSkeleton } from '../../../../components/ui/Skeletons';
import { Skeleton } from '../../../../components/ui/Feedback';

interface ChecklistStep {
  key: string;
  label: string;
  detail?: string;
  done: boolean;
  href?: string;
  onClick?: () => void;
  actionLabel?: string;
}

function StatusDot({ done }: { done: boolean }) {
  return done ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <Circle className="w-4 h-4 text-slate-300 shrink-0" />;
}

/** Trình phát gốc cho giảng viên xem trước (được tua để kiểm tra nội dung). */
function ManagerVideoPreview({ url, title }: { url: string; title: string }) {
  const ytId = youtubeVideoId(url);
  return (
    <div className="aspect-video w-full bg-slate-950 rounded-3xl overflow-hidden shadow-2xl border border-slate-800">
      {ytId ? (
        <iframe
          className="w-full h-full"
          src={`https://www.youtube.com/embed/${ytId}?autoplay=0&rel=0`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <video controls controlsList="nodownload" className="w-full h-full object-contain" src={url} key={url} />
      )}
    </div>
  );
}

export default function CourseLearnPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
    const { user, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  // Tăng để tải lại dữ liệu khóa (sau khi ghi danh) mà không phải tải lại cả trang.
  const [reloadKey, setReloadKey] = useState(0);
  const { showAlert } = useModal();
  const courseId = params?.id as string;
  const requestedLessonId = useRef(searchParams.get('lessonId'));
  const mainRef = useRef<HTMLElement>(null);

  const [course, setCourse] = useState<any>(null);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [activeLesson, setActiveLesson] = useState<any>(null);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<number>(0);
  const [quizAvailability, setQuizAvailability] = useState<Record<string, CourseQuizAvailability>>({});
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [videoProgress, setVideoProgress] = useState<VideoProgressSummary | null>(null);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [previewAlertMsg, setPreviewAlertMsg] = useState<string | null>(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);
  // Màn rộng: thu gọn cột mục lục để đọc bài rộng hơn (nhớ lựa chọn trên máy).
  const [navCollapsed, setNavCollapsed] = useState(false);
  useEffect(() => {
    try {
      setNavCollapsed(window.localStorage.getItem('lms:learn-nav-collapsed') === '1');
    } catch {
      /* bộ nhớ trình duyệt bị chặn: mặc định mở */
    }
  }, []);
  const toggleNav = () =>
    setNavCollapsed((value) => {
      try {
        window.localStorage.setItem('lms:learn-nav-collapsed', value ? '0' : '1');
      } catch {
        /* bỏ qua */
      }
      return !value;
    });
  useEscapeClose(sidebarOpen, () => setSidebarOpen(false));
  const [submitTarget, setSubmitTarget] = useState<AssignmentItem | null>(null);
  // Luyện tập mở từ gợi ý PRACTICE (widget Lộ trình hoặc link ?practiceTopic= / ?practiceLesson=)
  const [practice, setPractice] = useState<{ topicId: string | null; lessonId: string | null; title: string } | null>(() => {
    const topicId = searchParams.get('practiceTopic');
    const lessonId = searchParams.get('practiceLesson');
    return topicId || lessonId ? { topicId, lessonId, title: '' } : null;
  });
  const [reviewOpen, setReviewOpen] = useState(() => searchParams.get('reviewCards') === '1');

  const hasFullAccess = isEnrolled || canManage;

  const loadAssignments = async () => {
    try {
      const res = await fetchApi(`/courses/${courseId}/assignments`);
      setAssignments(res.data?.assignments || []);
    } catch {
      setAssignments([]);
    }
  };

  // 1. Khóa học, trạng thái ghi danh và bài học mở đầu tiên
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.push('/login');
      return;
    }

    async function loadData() {
      try {
                // Lấy từ cache dùng chung với trang khóa học (còn mới thì không gọi mạng).
        const [courseRes, enrollRes] = await Promise.all([queryClient.fetchQuery(courseQuery(courseId)), queryClient.fetchQuery(enrollStatusQuery(courseId))]);
        if (!courseRes.success) return;
        const loadedCourse = courseRes.data.course;
        setCourse(loadedCourse);

        const enrolled = Boolean(enrollRes.success && enrollRes.data?.isEnrolled);
        const manage = Boolean(enrollRes.success && enrollRes.data?.canManage);
        setIsEnrolled(enrolled);
        setCanManage(manage);
        setProgress(enrollRes.data?.enrollment?.progress_percentage || 0);
        setQuizAvailability(enrollRes.data?.quizAvailability || {});
        const completed = new Set<string>(enrollRes.data?.completedLessonIds || []);
        setCompletedLessonIds(completed);

        const lessons = loadedCourse.lessons || [];
        const requested = lessons.find((lesson: any) => lesson.id === requestedLessonId.current);

        if (enrolled || manage) {
          void loadAssignments();
          const firstUnfinished = findNextLessonId(lessons, completed);
          setActiveLessonId(requested?.id || firstUnfinished || lessons[0]?.id || '');
          return;
        }

        // Chưa ghi danh: chỉ xem được bài học thử
        const previewLessons = lessons.filter((lesson: any) => lesson.is_preview);
        if (previewLessons.length === 0) {
          await showAlert('Khóa học này không có bài học học thử. Vui lòng đăng ký khóa học để bắt đầu học tập.', 'warning');
          router.replace(`/courses/${courseId}`);
          return;
        }
        if (requested && !requested.is_preview) {
          setPreviewAlertMsg(`Bài học "${requested.title}" yêu cầu đăng ký khóa học. Bạn đang ở chế độ học thử miễn phí.`);
        }
        setActiveLessonId(requested?.is_preview ? requested.id : previewLessons[0].id);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

        if (courseId) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, user, authLoading, reloadKey]);

  // 2. Chi tiết bài học đang mở
  useEffect(() => {
    if (!activeLessonId) return;
        let cancelled = false;
    const apply = (res: any) => {
      if (cancelled || !res?.success) return;
      setActiveLesson(res.data.lesson);
      setVideoProgress(res.data.lesson.video_progress || null);
      if (res.data.lesson.isCompleted) setCompletedLessonIds((prev) => new Set(prev).add(activeLessonId));
    };
    // Bài đã mở (hoặc đã tải trước) hiện ngay từ cache, rồi làm mới ở nền (tiến độ video có thể đã đổi).
    const cached = queryClient.getQueryData(qk.lesson(activeLessonId));
    if (cached) apply(cached);
    else {
      setActiveLesson(null);
      setVideoProgress(null);
    }
    queryClient
      .fetchQuery({ ...lessonQuery(activeLessonId), staleTime: 0 })
      .then(apply)
      .catch((err: any) => {
        if (!cancelled) setPreviewAlertMsg(err.message || 'Không thể tải nội dung bài học này.');
      });
    return () => {
      cancelled = true;
    };
  }, [activeLessonId]);

  const lessons = useMemo(() => course?.lessons || [], [course]);
  const quizzes = useMemo(() => mergeCourseQuizzes<QuizItem>(course?.quizzes, lessons), [course, lessons]);
  const grouped = useMemo(
    () => groupCourseContent<MaterialItem, QuizItem, AssignmentItem>({ lessons, materials: course?.materials, quizzes, assignments }),
    [lessons, course, quizzes, assignments],
  );

  const selectLesson = (lesson: any) => {
    if (!hasFullAccess && !lesson.is_preview) {
      setPreviewAlertMsg(`Bài học "${lesson.title}" không hỗ trợ học thử. Vui lòng đăng ký khóa học để mở khóa bài học này.`);
      return;
    }
    setPreviewAlertMsg(null);
    setSidebarOpen(false);
    setActiveLessonId(lesson.id);
    if (typeof window !== 'undefined') window.history.replaceState(null, '', `${window.location.pathname}?lessonId=${lesson.id}`);
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMarkComplete = async () => {
    if (!activeLessonId) return;
    setCompleting(true);
    try {
            const res = await fetchApi(`/lessons/${activeLessonId}/complete`, { method: 'POST' });
      if (res.success) {
        setCompletedLessonIds((prev) => new Set(prev).add(activeLessonId));
        setProgress(res.data.progress_percentage);
        // Thông báo nhỏ, không chặn màn hình: bấm "Bài tiếp theo" được ngay.
        notify.success('Đã hoàn thành bài học');
        void queryClient.invalidateQueries({ queryKey: qk.enrollStatus(courseId) });
        void queryClient.invalidateQueries({ queryKey: qk.lesson(activeLessonId) });
        void queryClient.invalidateQueries({ queryKey: ['my-courses'] });
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi hoàn thành bài học', 'error');
    } finally {
      setCompleting(false);
    }
  };

  const handleEnroll = async () => {
    if (enrolling) return;
    if (course?.is_private) {
      showAlert('Đây là khóa học riêng tư. Chỉ học viên được giảng viên thêm vào lớp mới có thể tham gia.', 'info');
      return;
    }
    setEnrolling(true);
    try {
      const res = await fetchApi(`/enrollments/${courseId}`, { method: 'POST' });
      if (res.success) {
                notify.success('Đã ghi danh — toàn bộ bài học đã mở');
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: qk.enrollStatus(courseId) }),
          queryClient.invalidateQueries({ queryKey: qk.course(courseId) }),
          queryClient.invalidateQueries({ queryKey: ['my-courses'] }),
        ]);
        setReloadKey((key) => key + 1);
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi ghi danh khóa học.', 'error');
    } finally {
      setEnrolling(false);
    }
  };

    // Hook phải gọi trước các lệnh return sớm bên dưới.
  useLearningPresence(courseId, activeLessonId, isEnrolled && !canManage && user?.role === 'STUDENT');

  // Tải trước bài kế tiếp khi bài hiện tại đã mở: bấm "Bài tiếp theo" là hiện ngay.
  const nextLessonId = lessonNeighbors(lessons, activeLessonId).next?.id;
  useEffect(() => {
    if (!activeLesson || !nextLessonId || !(isEnrolled || canManage)) return;
    const timer = window.setTimeout(() => void queryClient.prefetchQuery(lessonQuery(nextLessonId)), 400);
    return () => window.clearTimeout(timer);
  }, [activeLesson, nextLessonId, isEnrolled, canManage, queryClient]);

  if (loading) {
        return <LearnSkeleton />;
  }
  if (!course) {
    return <div className="text-center py-20 text-slate-500 font-bold">Không tìm thấy khóa học.</div>;
  }

  const section = grouped.sections.find((item) => item.lesson.id === activeLessonId) || null;
  const neighbors = lessonNeighbors(lessons, activeLessonId);
  const isCurrentCompleted = completedLessonIds.has(activeLessonId);
  const isStudent = isEnrolled && !canManage;
  const lessonHasVideo = Boolean(activeLesson?.video_url?.trim());
  // Sinh viên phải xem đủ thời lượng video yêu cầu mới được bấm hoàn thành (server cũng kiểm tra lại).
  const videoLocksCompletion = lessonHasVideo && isStudent && !isCurrentCompleted && !videoProgress?.requirement_met;
  const requiredPercent = Math.round((videoProgress?.required_ratio ?? 0.5) * 100);
  const doneLessons = lessons.filter((lesson: any) => completedLessonIds.has(lesson.id)).length;
  const lessonTaskCount = section ? section.quizzes.length + section.assignments.length : 0;

  const steps: ChecklistStep[] = [];
  if (isStudent && section) {
    if (lessonHasVideo) {
      steps.push({
        key: 'video',
        label: `Xem tối thiểu ${requiredPercent}% video bài giảng`,
        detail: `Đã xem ${watchedPercent(videoProgress)}%`,
        done: Boolean(videoProgress?.requirement_met) || isCurrentCompleted,
      });
    }
    section.quizzes.forEach((quiz) => {
      const availability = quizAvailability[quiz.id];
      const display = getCourseQuizDisplay(availability);
      steps.push({
        key: `quiz-${quiz.id}`,
        label: `Làm bài kiểm tra: ${quiz.title}`,
        detail: display.badge || (display.canStart ? `${quiz.time_limit || 15} phút` : display.action),
        done: (availability?.attemptsUsed ?? 0) > 0,
        href: quizOverviewHref(courseId, quiz.id),
        actionLabel: display.canStart ? display.action : 'Xem',
      });
    });
    section.assignments.forEach((assignment) => {
      const submitted = Boolean(assignment.my_submission && (assignment.my_submission.content || assignment.my_submission.file_url));
      steps.push({
        key: `assignment-${assignment.id}`,
        label: `Nộp bài tập: ${assignment.title}`,
        detail: submitted ? 'Đã nộp' : `Hạn ${formatDateTime(assignment.due_date)}`,
        done: submitted,
        onClick: () => setSubmitTarget(assignment),
        actionLabel: submitted ? 'Xem / sửa' : 'Nộp bài',
      });
    });
    steps.push({ key: 'complete', label: 'Đánh dấu hoàn thành bài học', done: isCurrentCompleted });
  }
  const doneSteps = steps.filter((step) => step.done).length;

  const sidebar = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-100 flex items-center justify-between">
        <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
          <ListChecks className="w-4 h-4" /> Mục lục ({lessons.length} bài)
        </p>
        <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Đóng mục lục">
          <X className="w-4 h-4" />
        </button>
      </div>
      {hasFullAccess && (
        <div className="p-3 border-b border-slate-100">
          <CourseSearchBox courseId={courseId} lessonId={activeLessonId} compact placeholder="Tìm trong tài liệu khóa học..." />
        </div>
      )}
      {isStudent && (
                <div className="p-3 border-b border-slate-100">
          <LearningPathWidget
            courseId={courseId}
            limit={2}
            compact
            collapsible
            onShowAll={() => openAssistant('path')}
            onOpenLesson={(lessonId) => {
              const target = lessons.find((lesson: any) => lesson.id === lessonId);
              if (target) selectLesson(target);
            }}
            onOpenAssignment={(assignmentId) => {
              const target = assignments.find((assignment) => assignment.id === assignmentId);
              if (target) setSubmitTarget(target);
            }}
            onOpenPractice={setPractice}
            onOpenFlashcards={() => setReviewOpen(true)}
          />
        </div>
      )}

      <nav className="flex-1 overflow-y-auto p-2 space-y-1" aria-label="Danh sách bài học">
        {grouped.sections.map(({ lesson, position, quizzes: lessonQuizzes, assignments: lessonAssignments, materials }) => {
          const isActive = lesson.id === activeLessonId;
          const isDone = completedLessonIds.has(lesson.id);
          const isLocked = !hasFullAccess && !lesson.is_preview;
          return (
            <div key={lesson.id} className={`rounded-2xl ${isActive ? 'bg-brand-50 ring-1 ring-brand-200' : ''}`}>
              <button
                type="button"
                onClick={() => selectLesson(lesson)}
                className={`w-full text-left p-3 flex items-start gap-3 rounded-2xl transition-colors ${isActive ? '' : isLocked ? 'opacity-60 hover:bg-slate-50' : 'hover:bg-slate-50'}`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span
                  className={`mt-0.5 w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                    isDone ? 'bg-emerald-100 text-emerald-700' : isLocked ? 'bg-slate-100 text-slate-500' : isActive ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {isDone ? <CheckCheck className="w-4 h-4" /> : isLocked ? <Lock className="w-3.5 h-3.5" /> : position}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-xs font-bold leading-snug line-clamp-2 ${isActive ? 'text-brand-800' : 'text-slate-800'}`}>{lesson.title}</span>
                  <span className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
                    {lesson.video_url && <span className="inline-flex items-center gap-0.5"><Video className="w-3 h-3" /> Video</span>}
                    {materials.length > 0 && <span className="inline-flex items-center gap-0.5"><FolderOpen className="w-3 h-3" /> {materials.length}</span>}
                    {lessonQuizzes.length > 0 && <span className="inline-flex items-center gap-0.5 text-amber-700"><HelpCircle className="w-3 h-3" /> {lessonQuizzes.length}</span>}
                    {lessonAssignments.length > 0 && <span className="inline-flex items-center gap-0.5 text-blue-700"><FileText className="w-3 h-3" /> {lessonAssignments.length}</span>}
                    {lesson.is_preview && !hasFullAccess && <span className="px-1.5 rounded bg-emerald-100 text-emerald-700 font-bold">Học thử</span>}
                  </span>
                </span>
              </button>

              {isActive && hasFullAccess && lessonQuizzes.length + lessonAssignments.length > 0 && (
                <div className="pl-12 pr-3 pb-3 space-y-1">
                  {lessonQuizzes.map((quiz) => (
                    <Link key={quiz.id} href={quizOverviewHref(courseId, quiz.id)} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white text-xs text-slate-700">
                      {isStudent ? <StatusDot done={(quizAvailability[quiz.id]?.attemptsUsed ?? 0) > 0} /> : <HelpCircle className="w-3.5 h-3.5 text-amber-600" />}
                      <span className="truncate">{quiz.title}</span>
                    </Link>
                  ))}
                  {lessonAssignments.map((assignment) => (
                    <button key={assignment.id} type="button" onClick={() => (isStudent ? setSubmitTarget(assignment) : router.push(`/courses/${courseId}?tab=tasks&action=grade&assignmentId=${assignment.id}`))} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white text-xs text-slate-700 text-left">
                      {isStudent ? <StatusDot done={Boolean(assignment.my_submission?.content || assignment.my_submission?.file_url)} /> : <FileText className="w-3.5 h-3.5 text-blue-600" />}
                      <span className="truncate">{assignment.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {hasFullAccess && grouped.general.quizzes.length + grouped.general.assignments.length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-100 px-1 space-y-1">
            <p className="px-2 pb-1 text-xs font-bold text-slate-500">Kiểm tra & bài tập chung</p>
            {grouped.general.quizzes.map((quiz) => (
              <Link key={quiz.id} href={quizOverviewHref(courseId, quiz.id)} className="flex items-center gap-2 px-2 py-2 rounded-xl hover:bg-slate-50 text-xs text-slate-700">
                {isStudent ? <StatusDot done={(quizAvailability[quiz.id]?.attemptsUsed ?? 0) > 0} /> : <HelpCircle className="w-4 h-4 text-amber-600" />}
                <span className="truncate font-semibold">{quiz.title}</span>
              </Link>
            ))}
            {grouped.general.assignments.map((assignment) => (
              <button key={assignment.id} type="button" onClick={() => (isStudent ? setSubmitTarget(assignment) : router.push(`/courses/${courseId}?tab=tasks&action=grade&assignmentId=${assignment.id}`))} className="w-full flex items-center gap-2 px-2 py-2 rounded-xl hover:bg-slate-50 text-xs text-slate-700 text-left">
                {isStudent ? <StatusDot done={Boolean(assignment.my_submission?.content || assignment.my_submission?.file_url)} /> : <FileText className="w-4 h-4 text-blue-600" />}
                <span className="truncate font-semibold">{assignment.title}</span>
              </button>
            ))}
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <div className="flex flex-col h-[calc(100dvh-65px)] overflow-hidden bg-slate-100">
      {/* Học thử / khóa riêng tư */}
      {!hasFullAccess && (
        <div className={`text-white px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 ${course.is_private ? 'bg-gradient-to-r from-amber-700 to-orange-700' : 'bg-gradient-to-r from-emerald-600 to-teal-600'}`}>
          <p className="text-xs sm:text-sm font-semibold flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-bold">{course.is_private ? 'Khóa học riêng tư' : 'Học thử miễn phí'}</span>
            {course.is_private
              ? 'Bạn chỉ xem được toàn bộ nội dung khi được giảng viên thêm vào lớp.'
              : `Đăng ký để mở khóa toàn bộ ${lessons.length} bài học, bài tập và bài kiểm tra.`}
          </p>
          {!course.is_private && (
            <button onClick={handleEnroll} disabled={enrolling} className="px-4 py-1.5 bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-bold rounded-xl flex items-center gap-1.5 disabled:opacity-50">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" /> {enrolling ? 'Đang ghi danh...' : 'Đăng ký khóa học'}
            </button>
          )}
        </div>
      )}

      {/* Thanh trên cùng */}
            <header className="relative bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center gap-3 shrink-0 shadow-xs">
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-100">
          <div className="h-full bg-gradient-to-r from-brand-500 via-violet-500 to-emerald-500 transition-bar duration-[400ms]" style={{ width: `${Math.min(100, hasFullAccess ? progress : 0)}%` }} />
        </div>
        <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50" aria-label="Mở mục lục">
          <Menu className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={toggleNav}
          aria-label={navCollapsed ? 'Hiện mục lục' : 'Thu gọn mục lục'}
          aria-expanded={!navCollapsed}
          title={navCollapsed ? 'Hiện mục lục' : 'Thu gọn mục lục'}
          className="hidden lg:inline-flex p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-brand-600 transition-colors"
        >
          {navCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
        <Link href={`/courses/${courseId}?tab=content`} className="p-2 rounded-xl text-slate-500 hover:text-brand-600 hover:bg-slate-50" title="Quay lại trang khóa học">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-slate-500 truncate">{course.title}</p>
          <p className="text-sm font-bold text-slate-900 truncate">
            {neighbors.position > 0 ? `Bài ${neighbors.position}/${neighbors.total}` : 'Bài học'}
            {section && <span className="font-semibold text-slate-600"> · {section.lesson.title}</span>}
          </p>
        </div>
        {hasFullAccess && !canManage && (
          <div className="hidden sm:block w-48">
            <div className="flex justify-between text-xs font-bold text-slate-600 mb-1">
              <span>{doneLessons}/{lessons.length} bài học</span>
              <span className="text-emerald-600">Tiến độ {progress}%</span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full transition-bar" style={{ width: `${Math.min(100, progress)}%` }} />
            </div>
          </div>
        )}
        {canManage && (
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
            <Shield className="w-3.5 h-3.5" /> Xem trước (giảng viên)
          </span>
        )}
      </header>

      <div className="flex flex-1 overflow-hidden relative">
        {/* Mục lục */}
        <aside aria-hidden={navCollapsed} className={`hidden lg:block bg-white shrink-0 overflow-hidden transition-[width] duration-200 ease-out ${navCollapsed ? 'w-0' : 'w-80 border-r border-slate-200'}`}>
          <div className={`h-full w-80 ${navCollapsed ? 'invisible' : ''}`}>{sidebar}</div>
        </aside>
        {sidebarOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex">
            <div className="w-80 max-w-[85vw] bg-white shadow-2xl">{sidebar}</div>
            <button type="button" className="flex-1 bg-slate-950/40" aria-label="Đóng mục lục" onClick={() => setSidebarOpen(false)} />
          </div>
        )}

        {/* Nội dung bài học */}
        <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-4xl mx-auto w-full p-4 sm:p-8 space-y-6">
            {previewAlertMsg && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-xs sm:text-sm font-semibold"><AlertCircle className="w-5 h-5 shrink-0" /> {previewAlertMsg}</span>
                {!course.is_private && !hasFullAccess && (
                  <button onClick={handleEnroll} disabled={enrolling} className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0">
                    Đăng ký khóa học
                  </button>
                )}
              </div>
            )}

            {!activeLesson || !section ? (
                            activeLessonId ? (
                <div role="status" aria-label="Đang tải bài học" className="space-y-4">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-3/4" />
                  <Skeleton className="aspect-video w-full rounded-3xl" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                </div>
              ) : (
                <div className="py-24 text-center text-slate-500 text-sm">{lessons.length ? 'Chọn một bài học trong mục lục để bắt đầu.' : 'Khóa học chưa có bài học nào.'}</div>
              )
            ) : (
              <>
                                {/* Tiêu đề bài học (hiện dần mỗi khi đổi bài) */}
                <div key={activeLesson.id} className="space-y-2 animate-fade-up">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="whitespace-nowrap rounded-full bg-gradient-to-r from-brand-600 to-violet-600 px-2.5 py-0.5 text-xs font-bold text-white shadow-sm tabular-nums">
                      Bài {section.position}{lessons.length ? `/${lessons.length}` : ''}
                    </span>
                    {isCurrentCompleted && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1"><CheckCheck className="w-3 h-3" /> Đã hoàn thành</span>}
                    {activeLesson.is_preview && !hasFullAccess && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Học thử miễn phí</span>}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">{activeLesson.title}</h1>
                </div>

                {/* Việc cần làm trong bài */}
                {steps.length > 0 && (
                                    <section className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-5 space-y-3 shadow-card">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-50 text-brand-600"><ClipboardCheck className="w-4 h-4" /></span>
                        Việc cần làm trong bài
                      </h2>
                      <span className="flex items-center gap-2">
                        <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 sm:block">
                          <span className={`block h-full rounded-full transition-bar duration-[400ms] ${doneSteps === steps.length ? 'bg-emerald-500' : 'bg-brand-500'}`} style={{ width: `${steps.length ? (doneSteps / steps.length) * 100 : 0}%` }} />
                        </span>
                        <span className={`text-xs font-bold tabular-nums ${doneSteps === steps.length ? 'text-emerald-600' : 'text-slate-500'}`}>{doneSteps}/{steps.length}</span>
                      </span>
                    </div>
                    <ol className="space-y-1.5">
                      {steps.map((step) => (
                                                <li key={step.key} className={`flex items-center gap-3 p-2.5 rounded-xl transition-colors ${step.done ? 'bg-emerald-50/60' : 'bg-slate-50 hover:bg-slate-100/70'}`}>
                          <StatusDot done={step.done} />
                          <span className="min-w-0 flex-1">
                            <span className={`block text-xs font-bold ${step.done ? 'text-emerald-800' : 'text-slate-800'}`}>{step.label}</span>
                            {step.detail && <span className="block text-xs text-slate-500">{step.detail}</span>}
                          </span>
                          {step.href && (
                            <Link href={step.href} className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:border-brand-300 hover:text-brand-700 shrink-0">
                              {step.actionLabel}
                            </Link>
                          )}
                          {step.onClick && (
                            <button type="button" onClick={step.onClick} className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:border-brand-300 hover:text-brand-700 shrink-0">
                              {step.actionLabel}
                            </button>
                          )}
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                {/* Video */}
                {lessonHasVideo && !canManage && (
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
                {lessonHasVideo && canManage && <ManagerVideoPreview url={activeLesson.video_url.trim()} title={activeLesson.title} />}

                {/* Nội dung */}
                                <section className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-8 shadow-card">
                  <h2 className="text-xs font-bold text-slate-500 mb-4">Nội dung bài học</h2>
                  {activeLesson.content ? (
                    <div className="lesson-rich-body leading-relaxed text-slate-800 text-sm sm:text-base space-y-3" dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(activeLesson.content) }} />
                  ) : (
                    <p className="text-sm text-slate-500 italic">Nội dung chi tiết của bài học đang được giảng viên hoàn thiện.</p>
                  )}
                  {activeLesson.summary && (
                    <div className="mt-5 p-4 rounded-2xl bg-brand-50 border border-brand-100 text-brand-900 text-sm">
                      <p className="font-bold flex items-center gap-1.5 mb-1">
                        <FileText className="w-4 h-4 text-brand-600" /> Tóm tắt cốt lõi
                        {activeLesson.summary_source === 'AI' && (
                          <span className="ml-1 px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 text-xs font-bold" title="Tóm tắt do AI tạo, giảng viên đã kiểm tra và duyệt">
                            AI tạo · GV đã duyệt
                          </span>
                        )}
                      </p>
                      <AiMarkdown text={activeLesson.summary} />
                    </div>
                  )}
                </section>

                {/* Công cụ AI cho bài đang học: mở đúng tab của Trợ lý AI */}
                {hasFullAccess && course?.ai_enabled !== false && (
                  <section className="rounded-3xl border border-violet-200 bg-violet-50/50 p-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-violet-900 mr-1">Học cùng AI:</span>
                    <button type="button" onClick={() => openAssistant('notes')} className="px-3 py-1.5 rounded-xl bg-white border border-violet-200 text-xs font-bold text-violet-800 hover:bg-violet-100">Ghi chú bài học</button>
                    <button type="button" onClick={() => openAssistant('review')} className="px-3 py-1.5 rounded-xl bg-white border border-violet-200 text-xs font-bold text-violet-800 hover:bg-violet-100">Thẻ ghi nhớ</button>
                    <button type="button" onClick={() => setPractice({ topicId: null, lessonId: activeLesson.id, title: activeLesson.title })} className="px-3 py-1.5 rounded-xl bg-white border border-violet-200 text-xs font-bold text-violet-800 hover:bg-violet-100">Kiểm tra nhanh 5 câu</button>
                    <button type="button" onClick={() => openAssistant('chat')} className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700">Hỏi AI về bài này</button>
                  </section>
                )}

                {/* Tài liệu của bài */}
                {section.materials.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><FolderOpen className="w-4 h-4 text-slate-500" /> Tài liệu của bài ({section.materials.length})</h2>
                    <div className="space-y-2">
                      {section.materials.map((material) => <MaterialRow key={material.id} material={material} courseId={courseId} />)}
                    </div>
                  </section>
                )}

                {/* Bài tập & kiểm tra của bài */}
                {lessonTaskCount > 0 && (
                  <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-brand-600" /> Bài tập & kiểm tra của bài ({lessonTaskCount})</h2>
                    <div className="space-y-2">
                      {section.quizzes.map((quiz) => (
                        <QuizRow
                          key={quiz.id}
                          quiz={quiz}
                          courseId={courseId}
                          canManage={canManage}
                          availability={quizAvailability[quiz.id]}
                          locked={!hasFullAccess}
                          onLocked={handleEnroll}
                        />
                      ))}
                      {section.assignments.map((assignment) => (
                        <AssignmentRow
                          key={assignment.id}
                          assignment={assignment}
                          canManage={canManage}
                          locked={!hasFullAccess}
                          onLocked={handleEnroll}
                          onSubmit={() => setSubmitTarget(assignment)}
                          onGrade={canManage ? () => router.push(`/courses/${courseId}?tab=tasks&action=grade&assignmentId=${assignment.id}`) : undefined}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* Điều hướng bài học */}
                <nav className="bg-white border border-slate-200/80 rounded-3xl p-3 sm:p-4 shadow-card flex flex-col sm:flex-row items-stretch sm:items-center gap-3" aria-label="Điều hướng bài học">
                  <button
                    type="button"
                    disabled={!neighbors.previous}
                    onClick={() => neighbors.previous && selectLesson(neighbors.previous)}
                    className="group whitespace-nowrap px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-ui disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5"
                  >
                    <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5 group-disabled:translate-x-0" /> Bài trước
                  </button>

                  <div className="flex-1 flex flex-col items-center gap-1">
                    {canManage ? (
                      <span className="text-xs font-semibold text-slate-500">Giảng viên xem trước — tiến độ không được ghi nhận.</span>
                    ) : hasFullAccess ? (
                      <>
                        <button
                          onClick={handleMarkComplete}
                          disabled={completing || isCurrentCompleted || videoLocksCompletion}
                          className={`w-full sm:w-auto whitespace-nowrap px-5 py-2.5 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-2 transition-ui ${
                            isCurrentCompleted
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default animate-pop'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-500/25 hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-600 disabled:hover:translate-y-0'
                          }`}
                        >
                          {isCurrentCompleted ? <><CheckCheck className="w-4 h-4" /> Đã hoàn thành bài học</> : <><CheckCircle2 className="w-4 h-4" /> {completing ? 'Đang lưu...' : 'Hoàn thành bài học'}</>}
                        </button>
                        {videoLocksCompletion && (
                          <span className="text-xs font-semibold text-amber-700 text-center">
                            Xem tối thiểu {requiredPercent}% video để mở khóa (đã xem {watchedPercent(videoProgress)}%).
                          </span>
                        )}
                      </>
                    ) : !course.is_private ? (
                      <button type="button" onClick={handleEnroll} disabled={enrolling} className="px-5 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-2 disabled:opacity-50">
                        <Sparkles className="w-4 h-4" /> {enrolling ? 'Đang ghi danh...' : 'Đăng ký để lưu tiến độ'}
                      </button>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    disabled={!neighbors.next}
                    onClick={() => neighbors.next && selectLesson(neighbors.next)}
                    className={`group whitespace-nowrap px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-ui disabled:opacity-40 disabled:cursor-not-allowed ${
                      isCurrentCompleted && neighbors.next ? 'bg-gradient-to-r from-brand-600 to-violet-600 text-white shadow-glow-brand hover:-translate-y-0.5' : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {neighbors.next ? 'Bài tiếp theo' : 'Bài cuối cùng'} <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-disabled:translate-x-0" />
                  </button>
                </nav>

                {isCurrentCompleted && !neighbors.next && isStudent && (
                  <div className="relative isolate overflow-hidden p-5 rounded-3xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg shadow-emerald-600/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-pop">
                    <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 -z-10 h-40 w-40 rounded-full bg-amber-300/30 blur-2xl" />
                    <div>
                      <p className="text-sm font-bold">Bạn đã học đến bài cuối cùng 🎉</p>
                      <p className="text-xs text-emerald-100">Hoàn tất bài tập và bài kiểm tra chung để xong khóa học.</p>
                    </div>
                    <Link href={`/courses/${courseId}?tab=tasks`} className="px-4 py-2 rounded-xl bg-white text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5">
                      Bài tập & kiểm tra <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        </main>

        {hasFullAccess && (
          <AIAssistantPanel
            courseId={courseId}
            lessonId={activeLessonId || null}
            lessonTitle={activeLesson?.title ?? null}
            canManage={canManage}
            onOpenLesson={(id) => {
              const lesson = lessons.find((item: any) => item.id === id);
              if (lesson) selectLesson(lesson);
            }}
            onOpenAssignment={(assignmentId) => {
              const target = assignments.find((assignment) => assignment.id === assignmentId);
              if (target) setSubmitTarget(target);
            }}
            onOpenPractice={setPractice}
            onOpenFlashcards={() => setReviewOpen(true)}
          />
        )}
      </div>

      {reviewOpen && hasFullAccess && (
        <FlashcardReviewDialog
          courseId={courseId}
          onClose={() => {
            setReviewOpen(false);
            if (typeof window !== 'undefined' && window.location.search.includes('reviewCards=')) {
              window.history.replaceState(null, '', `${window.location.pathname}${activeLessonId ? `?lessonId=${activeLessonId}` : ''}`);
            }
          }}
        />
      )}

      {practice && hasFullAccess && (
        <PracticeDialog
          courseId={courseId}
          topicId={practice.topicId}
          lessonId={practice.lessonId}
          title={practice.title}
          onClose={() => {
            setPractice(null);
            if (typeof window !== 'undefined' && /practice(Topic|Lesson)=/.test(window.location.search)) {
              window.history.replaceState(null, '', `${window.location.pathname}${activeLessonId ? `?lessonId=${activeLessonId}` : ''}`);
            }
          }}
        />
      )}

      {submitTarget && (
        <AssignmentSubmitModal
          assignment={submitTarget}
          onClose={() => setSubmitTarget(null)}
          onSubmitted={(data) => {
            void loadAssignments();
            if (typeof data?.progress_percentage === 'number') setProgress(data.progress_percentage);
          }}
        />
      )}
    </div>
  );
}
