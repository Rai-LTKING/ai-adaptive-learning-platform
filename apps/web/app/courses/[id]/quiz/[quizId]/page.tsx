'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../../lib/auth-context';
import { ApiError, fetchApi } from '../../../../../lib/api';
import { useModal } from '../../../../../lib/modal-context';
import { HelpCircle, Clock, CheckCircle2, XCircle, ArrowLeft, RotateCcw, Award, CheckCheck, AlertTriangle, Shuffle, AlertCircle, Eye, Shield, Play } from 'lucide-react';
import QuizStartConfirmModal from '../../../../../components/QuizStartConfirmModal';
import QuestionResponseInput from '../../../../../components/QuestionResponseInput';
import QuestionContentRenderer from '../../../../../components/QuestionContentRenderer';
import { getQuizQuestionReviewState, type QuestionContentBlock } from '../../../../../lib/quiz-types';
import { deterministicNonIdentityShuffle, deterministicShuffle, prepareQuizOptions, type PreparedQuizOption } from '../../../../../lib/quiz-options';
import { codeGradingResultUpdate, shouldPollCodeGrading } from '../../../../../lib/code-grading-status';

type PreparedOption = PreparedQuizOption;

interface PreparedQuestion {
  id: string;
  content: string;
  type: string;
  options: PreparedOption[];
  explanation?: string;
  correctAnswer?: string;
  contentBlocks?: QuestionContentBlock[];
  interactionConfig?: Record<string, any>;
  answerKey?: Record<string, any>;
  points?: number;
}

export default function QuizTakePage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading: authLoading } = useAuth();
  const { showAlert } = useModal();
  const courseId = params?.id as string;
  const quizId = params?.quizId as string;

  const isPreConfirmed = searchParams?.get('confirmed') === 'true' ||
    (typeof window !== 'undefined' && sessionStorage.getItem('pre_confirmed_quiz') === quizId);

  const [quiz, setQuiz] = useState<any>(null);
  const [questionsList, setQuestionsList] = useState<PreparedQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, any>>({});
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(600); // 10 minutes default
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code: string; message: string } | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const startAttemptPromise = useRef<Promise<any> | null>(null);

  const isTeacherMode = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN';
  const sessionKey = user && !isTeacherMode ? `lms_quiz_session_${user.id}_${quizId}` : null;
  const activeQuizKey = user && !isTeacherMode ? `lms_active_quiz_${user.id}` : null;

  // Helper to build prepared questions with optional shuffle
  const prepareQuestions = (rawQuestions: any[], shouldShuffle: boolean, shuffleSeed = quizId, shuffleOrdering = false): PreparedQuestion[] => {
    const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
    return (rawQuestions || []).map((q: any) => {
      let rawOpts: any[] = [];
      if (Array.isArray(q.options)) {
        rawOpts = q.options;
      } else if (typeof q.options === 'string') {
        try {
          rawOpts = JSON.parse(q.options);
        } catch {
          rawOpts = [];
        }
      }

      const baseOptions = prepareQuizOptions(rawOpts, q.interaction_config?.optionImages);

      const orderedOptions = shouldShuffle ? deterministicShuffle(baseOptions, `${shuffleSeed}:${q.id || q.questionId}`) : baseOptions;

      const finalOptions: PreparedOption[] = orderedOptions.map((item, displayIdx) => ({
        ...item,
        displayLetter: LETTERS[displayIdx] || String(displayIdx),
      }));

      const interactionConfig = q.interaction_config || {};
      const orderingItems = Array.isArray(interactionConfig.items) ? interactionConfig.items : [];
      const preparedInteractionConfig = q.type === 'ORDERING' && shuffleOrdering
        ? { ...interactionConfig, items: deterministicNonIdentityShuffle(orderingItems, `${shuffleSeed}:${q.id || q.questionId}:ordering`) }
        : interactionConfig;

      return {
        id: q.id || q.questionId,
        content: q.content,
        type: q.type,
        options: finalOptions,
        explanation: q.explanation,
        correctAnswer: q.correct_answer || q.correctAnswer,
        contentBlocks: Array.isArray(q.content_blocks) ? q.content_blocks : undefined,
        interactionConfig: preparedInteractionConfig,
        answerKey: q.answer_key,
        points: q.points || 1,
      };
    });
  };

  // 1. Fetch Quiz & Restore/Start Session
  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.push('/login');
      return;
    }

    async function loadQuiz() {
      try {
        setLoadError(null);
        const res = await fetchApi(`/quizzes/${quizId}`);
        if (res.success && res.data?.quiz) {
          const qz = res.data.quiz;
          setQuiz(qz);

          const teacher = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN';
          const defaultDuration = (qz.time_limit || 10) * 60;

          if (teacher) {
            setTimeLeft(defaultDuration);
            setQuestionsList(prepareQuestions(qz.questions, false));
            setHasStarted(true);
            setShowConfirmModal(false);
          } else {
            // Student: Restore or init quiz session from localStorage
            const activeAttempt = qz.my_attempts?.find((attempt: any) => attempt.status === 'IN_PROGRESS');
            setQuestionsList(prepareQuestions(qz.questions, Boolean(qz.shuffle_options), activeAttempt?.id || `${quizId}:${user?.id || 'student'}`, true));
            const pendingCodeAttempt = qz.my_attempts?.find((attempt: any) => attempt.status === 'AUTO_GRADING');
            if (pendingCodeAttempt && !activeAttempt) {
              setAttemptId(pendingCodeAttempt.id);
              setResult({ ...pendingCodeAttempt, score: pendingCodeAttempt.provisional_score, totalCorrect: pendingCodeAttempt.total_correct, totalQuestions: qz.question_count || 0, status: 'AUTO_GRADING', reviewDetails: [], resultAccess: qz.result_access });
              setHasStarted(true);
              setShowConfirmModal(false);
              return;
            }
            const latestSubmitted = qz.my_attempts?.find((attempt: any) => attempt.status !== 'IN_PROGRESS');
            if (latestSubmitted && !activeAttempt && !isPreConfirmed) {
              const statusResponse = await fetchApi(`/quizzes/attempts/${latestSubmitted.id}/grading-status`);
              const statusData = statusResponse.data;
              setAttemptId(latestSubmitted.id);
              setResult({ ...latestSubmitted, ...codeGradingResultUpdate(statusData), totalQuestions: latestSubmitted.selected_question_ids?.length || qz.question_count || 0 });
              if (statusData.resultAccess?.showReview && statusData.questions?.length) {
                setQuestionsList(prepareQuestions(statusData.questions, Boolean(qz.shuffle_options), latestSubmitted.id, true));
              }
              const savedSessionKey = user ? `lms_quiz_session_${user.id}_${quizId}` : `lms_quiz_session_${quizId}`;
              localStorage.removeItem(savedSessionKey);
              setHasStarted(true);
              setShowConfirmModal(false);
              return;
            }
            const sKey = user ? `lms_quiz_session_${user.id}_${quizId}` : `lms_quiz_session_${quizId}`;
            const actKey = user ? `lms_active_quiz_${user.id}` : null;
            const savedRaw = typeof window !== 'undefined' ? localStorage.getItem(sKey) : null;

            if (savedRaw) {
              try {
                const session = JSON.parse(savedRaw);
                const elapsed = Math.floor((Date.now() - session.startTime) / 1000);
                const remaining = session.durationSeconds - elapsed;

                if (remaining <= 0) {
                  setTimeLeft(0);
                  setHasStarted(true);
                  if (session.answers) setSelectedAnswers(session.answers);
                  if (actKey && typeof window !== 'undefined') {
                    localStorage.removeItem(actKey);
                    window.dispatchEvent(new Event('activeQuizUpdated'));
                  }
                  // Auto-submit expired session
                  setTimeout(() => {
                    handleSubmit(session.answers || {});
                  }, 300);
                } else {
                  setTimeLeft(remaining);
                  setHasStarted(true);
                  setShowConfirmModal(false);
                  if (session.answers) setSelectedAnswers(session.answers);
                  if (actKey && typeof window !== 'undefined') {
                    localStorage.setItem(actKey, JSON.stringify({
                      quizId,
                      courseId,
                      quizTitle: qz.title,
                      startTime: session.startTime,
                      durationSeconds: session.durationSeconds,
                      answers: session.answers || {},
                      totalQuestions: qz.question_count || qz.questions?.length || 0,
                    }));
                    window.dispatchEvent(new Event('activeQuizUpdated'));
                  }
                }
              } catch {
                setTimeLeft(defaultDuration);
                setHasStarted(false);
                setShowConfirmModal(true);
              }
            } else if (isPreConfirmed) {
              // User already confirmed on previous page (Course page or Calendar)
              const now = Date.now();
              setTimeLeft(defaultDuration);
              setHasStarted(true);
              setShowConfirmModal(false);

              if (typeof window !== 'undefined') {
                try {
                  sessionStorage.removeItem('pre_confirmed_quiz');
                } catch {
                  // ignore
                }
                localStorage.setItem(sKey, JSON.stringify({
                  quizId,
                  startTime: now,
                  durationSeconds: defaultDuration,
                  answers: {}
                }));
                if (actKey) {
                  localStorage.setItem(actKey, JSON.stringify({
                    quizId,
                    courseId,
                    quizTitle: qz.title,
                    startTime: now,
                    durationSeconds: defaultDuration,
                    answers: {},
                    totalQuestions: qz.question_count || qz.questions?.length || 0,
                  }));
                  window.dispatchEvent(new Event('activeQuizUpdated'));
                }
                try {
                  window.history.replaceState({}, '', window.location.pathname);
                } catch {
                  // ignore
                }
              }
            } else {
              // NO active ongoing session and NOT pre-confirmed -> Require confirmation before starting timer
              setTimeLeft(defaultDuration);
              setHasStarted(false);
              setShowConfirmModal(true);
            }
          }
        }
      } catch (err) {
        console.error(err);
        setLoadError({
          code: err instanceof ApiError ? err.code : 'QUIZ_LOAD_FAILED',
          message: err instanceof Error ? err.message : 'Không thể tải bài kiểm tra.',
        });
      } finally {
        setLoading(false);
      }
    }

    if (quizId) loadQuiz();
  }, [quizId, user, authLoading, router, courseId]);

  const handleStartConfirmed = () => {
    if (!quiz) return;
    const defaultDuration = (quiz.time_limit || 10) * 60;
    const sKey = user ? `lms_quiz_session_${user.id}_${quizId}` : `lms_quiz_session_${quizId}`;
    const actKey = user ? `lms_active_quiz_${user.id}` : null;
    const now = Date.now();

    setTimeLeft(defaultDuration);
    setHasStarted(true);
    setShowConfirmModal(false);

    if (typeof window !== 'undefined') {
      localStorage.setItem(sKey, JSON.stringify({
        quizId,
        startTime: now,
        durationSeconds: defaultDuration,
        answers: {}
      }));
      if (actKey) {
        localStorage.setItem(actKey, JSON.stringify({
          quizId,
          courseId,
          quizTitle: quiz.title,
          startTime: now,
          durationSeconds: defaultDuration,
          answers: {},
          totalQuestions: quiz.question_count || quiz.questions?.length || 0,
        }));
        window.dispatchEvent(new Event('activeQuizUpdated'));
      }
    }
  };

  const handleCancelQuizStart = () => {
    setShowConfirmModal(false);
    router.push(`/courses/${courseId}`);
  };

  // 2. Real-time Countdown Timer with Session Sync
  useEffect(() => {
    if (isTeacherMode || !quiz || result || timeLeft <= 0 || !hasStarted) return;
    if (!sessionKey) return;

    const timer = setInterval(() => {
      try {
        const raw = typeof window !== 'undefined' ? localStorage.getItem(sessionKey) : null;
        if (raw) {
          const session = JSON.parse(raw);
          const elapsed = Math.floor((Date.now() - session.startTime) / 1000);
          const remaining = session.durationSeconds - elapsed;

          if (remaining <= 0) {
            clearInterval(timer);
            setTimeLeft(0);
            handleSubmit();
          } else {
            setTimeLeft(remaining);
          }
        } else {
          setTimeLeft((prev) => {
            if (prev <= 1) {
              clearInterval(timer);
              handleSubmit();
              return 0;
            }
            return prev - 1;
          });
        }
      } catch {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            handleSubmit();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [quiz, result, timeLeft, isTeacherMode, sessionKey]);

  // Format time MM:SS
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSelectOption = (questionId: string, answer: any) => {
    if (result || isTeacherMode) return; // Prevent change after submit or in teacher mode
    setSelectedAnswers((prev) => {
      const next = {
        ...prev,
        [questionId]: answer
      };

      // Persist to session storage
      if (sessionKey && typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem(sessionKey);
          if (raw) {
            const session = JSON.parse(raw);
            session.answers = next;
            localStorage.setItem(sessionKey, JSON.stringify(session));
          }
        } catch {}
      }

      if (activeQuizKey && typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem(activeQuizKey);
          if (raw) {
            const act = JSON.parse(raw);
            act.answers = next;
            localStorage.setItem(activeQuizKey, JSON.stringify(act));
            window.dispatchEvent(new Event('activeQuizUpdated'));
          }
        } catch {}
      }

      return next;
    });
  };

  // 3. Submit Quiz
  const ensureStudentAttempt = async () => {
    if (attemptId) return { id: attemptId };
    if (startAttemptPromise.current) return startAttemptPromise.current;
    startAttemptPromise.current = fetchApi(`/quizzes/${quizId}/attempts/start`, { method: 'POST' })
      .then((response) => {
        const attempt = response.data.attempt;
        setAttemptId(attempt.id);
        if (response.data.questions) setQuestionsList(prepareQuestions(response.data.questions, Boolean(quiz?.shuffle_options), attempt.id, true));
        if (Array.isArray(attempt.answers) && attempt.answers.length > 0) {
          const serverAnswers = Object.fromEntries(attempt.answers.map((answer: any) => [answer.question_id, answer.answer_payload]));
          setSelectedAnswers((current) => Object.keys(current).length ? current : serverAnswers);
        }
        return attempt;
      })
      .finally(() => { startAttemptPromise.current = null; });
    return startAttemptPromise.current;
  };

  useEffect(() => {
    if (!hasStarted || isTeacherMode || attemptId || result) return;
    void ensureStudentAttempt().catch((error) => {
      if (sessionKey && typeof window !== 'undefined') localStorage.removeItem(sessionKey);
      if (activeQuizKey && typeof window !== 'undefined') localStorage.removeItem(activeQuizKey);
      setHasStarted(false);
      setShowConfirmModal(false);
      if (error instanceof ApiError && error.details && typeof error.details === 'object' && 'availability' in error.details) {
        setQuiz((current: any) => current ? { ...current, availability: (error.details as any).availability } : current);
      }
      showAlert(error.message || 'Không thể bắt đầu lượt làm bài.', 'error');
    });
  }, [hasStarted, isTeacherMode, attemptId, result, quizId, showAlert, quiz]);

  useEffect(() => {
    if (!attemptId || !hasStarted || result || isTeacherMode || Object.keys(selectedAnswers).length === 0) return;
    const timer = window.setTimeout(() => {
      fetchApi(`/quizzes/attempts/${attemptId}/answers`, {
        method: 'PUT',
        body: JSON.stringify({ answers: Object.entries(selectedAnswers).map(([questionId, answer]) => ({ questionId, answer })) }),
      }).catch(() => undefined);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [attemptId, selectedAnswers, hasStarted, result, isTeacherMode]);

  // 3. Submit Quiz
  const handleSubmit = async (overrideAnswers?: Record<string, any>) => {
    if (!quiz || isSubmitting || isTeacherMode) return;

    setIsSubmitting(true);
    try {
      const activeAnswers = overrideAnswers || selectedAnswers;
      let activeAttemptId = attemptId;
      if (!activeAttemptId) {
        const started = await ensureStudentAttempt();
        activeAttemptId = started.id;
        setAttemptId(activeAttemptId);
      }
      const payload = { answers: Object.entries(activeAnswers).map(([questionId, answer]) => ({ questionId, answer })) };

      const res = await fetchApi(`/quizzes/attempts/${activeAttemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (res.success) {
        if (sessionKey && typeof window !== 'undefined') {
          localStorage.removeItem(sessionKey);
        }
        if (activeQuizKey && typeof window !== 'undefined') {
          localStorage.removeItem(activeQuizKey);
          window.dispatchEvent(new Event('activeQuizUpdated'));
        }
        const attempt = res.data.attempt;
        setResult({
          ...attempt,
          score: attempt.status === 'COMPLETED' ? attempt.score : attempt.provisional_score,
          totalCorrect: attempt.total_correct,
          totalQuestions: questionsList.length,
          isPassed: attempt.is_passed,
          status: attempt.status,
          reviewDetails: res.data.reviewDetails || [],
          resultAccess: res.data.resultAccess,
        });
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi nộp bài', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!shouldPollCodeGrading(result?.status) || !attemptId) return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetchApi(`/quizzes/attempts/${attemptId}/grading-status`);
        if (!active || !response.success || !response.data?.attempt) return;
        setResult((current: any) => current?.status === 'AUTO_GRADING' ? {
          ...current,
          ...codeGradingResultUpdate(response.data),
        } : current);
      } catch {
        // Transient network errors leave the saved attempt queued; poll again.
      }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [attemptId, result?.status]);

  const handleRetake = () => {
    setResult(null);
    setSelectedAnswers({});
    setAttemptId(null);
    if (quiz) {
      const duration = (quiz.time_limit || 10) * 60;
      const now = Date.now();
      setTimeLeft(duration);
      if (sessionKey && typeof window !== 'undefined') {
        localStorage.setItem(sessionKey, JSON.stringify({
          quizId,
          startTime: now,
          durationSeconds: duration,
          answers: {}
        }));
      }
      if (activeQuizKey && typeof window !== 'undefined') {
        localStorage.setItem(activeQuizKey, JSON.stringify({
          quizId,
          courseId,
          quizTitle: quiz.title,
          startTime: now,
          durationSeconds: duration,
          answers: {},
          totalQuestions: quiz.question_count || quiz.questions?.length || 0,
        }));
        window.dispatchEvent(new Event('activeQuizUpdated'));
      }
      setQuestionsList([]); // The next attempt receives its own subset from the server.
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">Đang chuẩn bị đề thi...</div>;
  }

  if (!quiz) {
    return <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
      <div className="w-16 h-16 mx-auto rounded-3xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center"><AlertCircle className="w-8 h-8" /></div>
      <h2 className="text-xl font-black text-slate-900">{loadError?.code === 'QUIZ_NOT_FOUND' ? 'Không tìm thấy bài kiểm tra' : 'Không thể mở bài kiểm tra'}</h2>
      <p className="text-sm text-slate-600">{loadError?.message || 'Bài kiểm tra không tồn tại hoặc đã bị xóa.'}</p>
      {loadError?.code && <p className="text-[11px] font-mono text-slate-400">Mã lỗi: {loadError.code}</p>}
      <Link href={`/courses/${courseId}`} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold"><ArrowLeft className="w-4 h-4" /> Quay lại khóa học</Link>
    </div>;
  }

  const availability = quiz.availability as { canStart: boolean; canResume?: boolean; code: string; message: string; attemptsUsed?: number; attemptsRemaining?: number | null; opensAt?: string | null; closesAt?: string | null } | null;
  if (!isTeacherMode && availability && !availability.canStart && !result) {
    const lockedTitle: Record<string, string> = {
      QUIZ_DRAFT: 'Bài kiểm tra chưa được phát hành',
      QUIZ_NOT_OPEN: 'Bài kiểm tra chưa mở',
      QUIZ_CLOSED: 'Bài kiểm tra đã đóng',
      RETAKE_DISABLED: 'Không thể làm lại bài kiểm tra',
      MAX_ATTEMPTS_REACHED: 'Đã hết lượt làm bài',
    };
    return <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
      <div className="w-16 h-16 mx-auto rounded-3xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center"><Shield className="w-8 h-8" /></div>
      <h2 className="text-xl font-black text-slate-900">{lockedTitle[availability.code] || 'Bài kiểm tra chưa sẵn sàng'}</h2>
      <p className="text-sm text-slate-600">{availability.message}</p>
      {availability.opensAt && availability.code === 'QUIZ_NOT_OPEN' && <p className="font-mono text-sm font-bold">Mở lúc {new Date(availability.opensAt).toLocaleString('vi-VN')}</p>}
      {availability.closesAt && availability.code === 'QUIZ_CLOSED' && <p className="font-mono text-sm font-bold">Đóng lúc {new Date(availability.closesAt).toLocaleString('vi-VN')}</p>}
      {typeof availability.attemptsUsed === 'number' && <p className="text-xs text-slate-500">Đã dùng {availability.attemptsUsed} lượt{availability.attemptsRemaining === null ? '' : ` · Còn ${availability.attemptsRemaining} lượt`}</p>}
      <Link href={`/courses/${courseId}`} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold"><ArrowLeft className="w-4 h-4" /> Quay lại khóa học</Link>
    </div>;
  }

  const now = new Date();
  const isBeforeStart = quiz.start_date && now < new Date(quiz.start_date);
  const isPastDue = quiz.due_date && now > new Date(quiz.due_date);
  const myAttemptsCount = quiz.my_attempts_count || 0;
  const allowRetake = quiz.allow_retake !== undefined ? Boolean(quiz.allow_retake) : true;
  const maxAttempts = quiz.max_attempts || 0;
  const isMaxAttemptsReached = !allowRetake ? myAttemptsCount >= 1 : (maxAttempts > 0 && myAttemptsCount >= maxAttempts);

  // Locked: Before start date (Student only)
  if (!isTeacherMode && isBeforeStart && !result) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5 animate-in fade-in zoom-in-95">
        <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-600 border border-amber-200 mx-auto flex items-center justify-center">
          <Clock className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-black text-slate-900">Bài Kiểm Tra Chưa Mở</h2>
          <p className="text-xs text-slate-600">
            Giảng viên đã lên lịch mở bài kiểm tra này vào lúc:
          </p>
          <div className="p-3 bg-slate-100 rounded-2xl font-mono text-sm font-bold text-slate-800">
            {new Date(quiz.start_date).toLocaleString('vi-VN')}
          </div>
          <p className="text-[11px] text-slate-400">
            Vui lòng quay lại sau khi đề thi chính thức mở.
          </p>
        </div>
        <div>
          <Link
            href={`/courses/${courseId}/learn`}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-md shadow-brand-500/20"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại bài học
          </Link>
        </div>
      </div>
    );
  }

  // Locked: Past due date and no current session (Student only)
  if (!isTeacherMode && isPastDue && !result) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5 animate-in fade-in zoom-in-95">
        <div className="w-16 h-16 rounded-3xl bg-rose-50 text-rose-600 border border-rose-200 mx-auto flex items-center justify-center">
          <AlertCircle className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-black text-slate-900">Hạn Làm Bài Đã Kết Thúc</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Bài kiểm tra đã kết thúc vào lúc: <strong className="text-slate-800 font-bold">{new Date(quiz.due_date).toLocaleString('vi-VN')}</strong>.
            Hệ thống không còn tiếp nhận bài làm của quiz này.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3">
          <Link
            href={`/courses/${courseId}?tab=grades`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-sm"
          >
            <Award className="w-4 h-4" /> Xem sổ điểm
          </Link>
          <Link
            href={`/courses/${courseId}/learn`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại bài học
          </Link>
        </div>
      </div>
    );
  }

  // Locked: Max attempts reached and user hasn't just submitted in this session (Student only)
  if (!isTeacherMode && isMaxAttemptsReached && !result && myAttemptsCount > 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5 animate-in fade-in zoom-in-95">
        <div className="w-16 h-16 rounded-3xl bg-indigo-50 text-indigo-600 border border-indigo-200 mx-auto flex items-center justify-center">
          <RotateCcw className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-black text-slate-900">Đã Đạt Giới Hạn Số Lần Làm Bài</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {!allowRetake
              ? 'Bài kiểm tra này được thiết lập chỉ cho phép làm bài đúng 1 lần duy nhất và bạn đã hoàn thành bài thi.'
              : `Bạn đã hoàn thành tối đa ${myAttemptsCount}/${maxAttempts} lần làm bài được phép.`}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3">
          <Link
            href={`/courses/${courseId}?tab=grades`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-sm"
          >
            <Award className="w-4 h-4" /> Xem kết quả trong sổ điểm
          </Link>
          <Link
            href={`/courses/${courseId}/learn`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại bài học
          </Link>
        </div>
      </div>
    );
  }

  const isPendingManual = result?.status === 'PENDING_MANUAL';
  const isFailedAutoGrading = result?.status === 'FAILED';
  const isAutoGrading = result?.status === 'AUTO_GRADING';
  const isAwaitingGrade = isPendingManual || isFailedAutoGrading || isAutoGrading;
  const showScore = result?.resultAccess?.showScore ?? quiz?.result_access?.showScore ?? true;
  const showReview = result?.resultAccess?.showReview ?? quiz?.result_access?.showReview ?? true;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      {/* Start Confirmation Modal Gate */}
      <QuizStartConfirmModal
        isOpen={showConfirmModal}
        onClose={handleCancelQuizStart}
        onConfirm={handleStartConfirmed}
        quiz={quiz}
      />

      {/* Instructor Mode Banner */}
      {isTeacherMode && (
        <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 border border-indigo-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Eye className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-indigo-950">Chế Độ Xem Trước Đề Thi (Giảng Viên / Quản Trị Viên)</h2>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                  Preview Mode
                </span>
              </div>
              <p className="text-xs text-indigo-700 mt-0.5">
                Bạn đang xem trước bộ câu hỏi, đáp án chính xác và phần giải thích bài thi. Chế độ này không tính giờ và không chấm nộp bài.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={`/courses/${courseId}?tab=quizzes`}
              className="px-3.5 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 font-bold text-xs hover:bg-indigo-50 shadow-2xs transition-colors"
            >
              Quản lý Quiz
            </Link>
          </div>
        </div>
      )}

      {!hasStarted && !isTeacherMode ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 text-center max-w-xl mx-auto my-8 shadow-sm space-y-4 animate-in fade-in">
          <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200 shadow-xs">
            <Clock className="w-8 h-8 animate-pulse" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900">{quiz.title}</h2>
            <p className="text-xs text-slate-500 mt-1">
              Thời gian làm bài: <strong>{quiz.time_limit || 10} phút</strong> • Điểm đạt: <strong>{quiz.pass_percentage}%</strong> • {questionsList.length || quiz.question_count || 0} câu hỏi
            </p>
          </div>
          <p className="text-xs text-slate-600 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 leading-relaxed max-w-md mx-auto">
            Hệ thống đã chuẩn bị xong đề thi. Vui lòng bấm <strong>"Bắt Đầu Làm Bài Ngay"</strong> để mở đề thi và bắt đầu tính giờ làm bài.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <Link
              href={`/courses/${courseId}`}
              className="px-5 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs transition-colors"
            >
              Quay lại khóa học
            </Link>
            <button
              type="button"
              onClick={() => setShowConfirmModal(true)}
              className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Bắt Đầu Làm Bài Ngay</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Top Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
            <div>
              <Link
                href={`/courses/${courseId}/learn`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-brand-600 mb-1"
              >
                <ArrowLeft className="w-4 h-4" /> Quay lại bài học
              </Link>
              <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900">{quiz.title}</h1>
            {quiz.shuffle_options && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 inline-flex items-center gap-1">
                <Shuffle className="w-3 h-3 text-indigo-600" /> Tráo đáp án
              </span>
            )}
            {!isTeacherMode && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                <RotateCcw className="w-3 h-3 text-emerald-600" />
                Lần làm: {result ? myAttemptsCount : myAttemptsCount + 1} / {allowRetake ? (maxAttempts > 0 ? maxAttempts : 'Không giới hạn') : '1 lần'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Điểm đạt yêu cầu: {quiz.pass_percentage}% • Tổng số câu: {questionsList.length || quiz.question_count || quiz.questions?.length || 0}
            {quiz.due_date && ` • Hạn nộp: ${new Date(quiz.due_date).toLocaleString('vi-VN')}`}
          </p>
        </div>

        {/* Countdown Timer or Teacher Indicator */}
        {isTeacherMode ? (
          <div className="flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold shadow-2xs">
            <Eye className="w-4 h-4 text-indigo-600" />
            <span>Thời lượng thi: {quiz.time_limit || 10} phút</span>
          </div>
        ) : !result ? (
          <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl font-mono text-sm font-bold shadow-sm">
            <Clock className="w-4 h-4 text-amber-600 animate-pulse" />
            <span>Thời gian còn lại: {formatTime(timeLeft)}</span>
          </div>
        ) : null}
      </div>

      {/* 4. Results Card (If Submitted by Student) */}
      {result && (
        <div className="mt-6 space-y-4">
          <div
            className={`p-6 rounded-3xl border shadow-lg ${
              !showScore
                ? 'bg-slate-50 border-slate-200 text-slate-900'
                : isAwaitingGrade
                ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                : result.isPassed
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                : 'bg-rose-50/80 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white ${
                    !showScore ? 'bg-slate-600' : isAwaitingGrade ? 'bg-amber-600' : result.isPassed ? 'bg-emerald-600' : 'bg-rose-600'
                  }`}
                >
                  <Award className="w-8 h-8" />
                </div>
                <div>
                  <h2 className="text-lg font-black">
                    {isAutoGrading ? 'Đang xử lý kết quả' : isFailedAutoGrading ? 'Kết quả cần được kiểm tra lại' : isPendingManual ? 'Bài làm đang chờ giảng viên chấm' : !showScore ? 'Đã nộp bài thành công' : result.isPassed ? '🎉 Chúc Mừng Bạn Đã Vượt Qua!' : 'Rất Tiếc, Bạn Chưa Đạt Yêu Cầu'}
                  </h2>
                  <p className="text-xs opacity-80 mt-0.5">
                    {isAutoGrading ? 'Bài làm đã được lưu. Kết quả sẽ tự cập nhật khi xử lý xong.' : isFailedAutoGrading ? 'Bài làm đã được lưu. Giảng viên sẽ kiểm tra kết quả.' : !showScore ? 'Điểm hiện chưa được công bố.' : !showReview ? 'Điểm đã được ghi nhận.' : `Đúng ${result.totalCorrect} / ${result.totalQuestions} câu hỏi (Yêu cầu đạt: ${result.passPercentage || quiz.pass_percentage}%)`}
                  </p>
                </div>
              </div>

              <div className="text-right">
                <span className="text-3xl font-black font-mono">{showScore && !isAwaitingGrade ? result.score : '??'}</span>
                <span className="text-sm font-semibold opacity-70"> / 10 điểm</span>
              </div>
            </div>

            {/* Course Progress & Gradebook info banner */}
            <div className="mt-5 pt-4 border-t border-slate-200/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                  {isAwaitingGrade ? <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" /> : <CheckCheck className="w-4 h-4 text-emerald-600 shrink-0" />}
                  <span>
                    {isAwaitingGrade ? 'Bài làm đã được lưu. Kết quả đang được xử lý; bạn không cần nộp lại.' : !showScore ? 'Điểm chưa được công bố. Bảng điểm sẽ hiển thị ?? cho đến khi được phép xem.' : <><strong className="font-bold">Điểm số {result.score}/10</strong> đã được ghi nhận vào <strong className="font-bold">Sổ Điểm</strong> khóa học.</>}
                </span>
              </div>

              {typeof result.progressPercentage === 'number' && (
                <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end bg-white/70 px-3.5 py-1.5 rounded-xl border border-slate-200/50">
                  <span className="font-bold text-slate-700">Tiến độ khóa học:</span>
                  <div className="w-24 bg-slate-200 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-700"
                      style={{ width: `${result.progressPercentage}%` }}
                    />
                  </div>
                  <span className="font-mono font-bold text-emerald-700">{result.progressPercentage}%</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-2">
            <Link
              href={`/courses/${courseId}?tab=grades`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline"
            >
              <Award className="w-3.5 h-3.5" /> Xem sổ điểm môn học
            </Link>

            <Link
              href={`/courses/${courseId}/learn`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Tiếp tục không gian bài học
            </Link>
          </div>
        </div>
      )}

      {/* Questions List */}
      {(!result || isTeacherMode || showReview) && <div className="mt-8 space-y-6">
        {questionsList.map((q, qIndex) => {
          const rev = result?.reviewDetails?.find((r: any) => r.questionId === q.id);
          const selected = rev ? rev.selectedAnswer : selectedAnswers[q.id];
          const selectedChoice = typeof selected === 'string' ? selected : selected?.optionId;
          const isCorrect = rev ? rev.isCorrect : null;
          const reviewState = getQuizQuestionReviewState(isCorrect);

          return (
            <div
              key={q.id}
              className={`bg-white border rounded-3xl p-6 sm:p-7 transition-all shadow-sm ${
                result
                  ? reviewState === 'correct'
                    ? 'border-emerald-300 ring-2 ring-emerald-200/60'
                    : reviewState === 'incorrect'
                      ? 'border-rose-300 ring-2 ring-rose-200/60'
                      : 'border-amber-300 ring-2 ring-amber-200/60'
                  : isTeacherMode
                  ? 'border-indigo-200/80 ring-1 ring-indigo-100'
                  : 'border-slate-200/90'
              }`}
            >
              {/* Question content */}
              <div className="flex items-start justify-between gap-4 mb-5">
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-brand-600 font-black text-xs sm:text-sm uppercase tracking-wider">
                      Câu hỏi {qIndex + 1}
                    </span>
                    {quiz.shuffle_options && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1">
                        <Shuffle className="w-2.5 h-2.5" /> Đã xáo trộn
                      </span>
                    )}
                    {isTeacherMode && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                        <Shield className="w-2.5 h-2.5 text-amber-600" /> Xem trước
                      </span>
                    )}
                  </div>
                  <QuestionContentRenderer content={q.content} blocks={q.contentBlocks} />
                </div>

                {result && (
                  <div className="shrink-0">
                    {reviewState === 'correct' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Đúng
                      </span>
                    ) : reviewState === 'incorrect' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200">
                        <XCircle className="w-4 h-4 text-rose-600" /> Sai
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200">
                        <Clock className="w-4 h-4 text-amber-600" /> {isFailedAutoGrading ? 'Chờ bộ chấm Code' : 'Chờ chấm'}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Options */}
              {['MCQ', 'SINGLE_CHOICE'].includes(q.type) ? <div className="space-y-3">
                {q.options.map((opt) => {
                  const isChecked = selectedChoice === opt.id;
                  const teacherAnswerId = String(q.answerKey?.optionId || q.correctAnswer || '');
                  const resultAnswerId = String(rev?.answerKey?.optionId || rev?.correctAnswer || '');

                  // Teacher mode correct option detection
                  const isCorrectTeacherOption = Boolean(
                    isTeacherMode && teacherAnswerId && (
                      teacherAnswerId === opt.id ||
                      teacherAnswerId.toLowerCase() === opt.rawText.toLowerCase() ||
                      opt.rawText.toLowerCase().startsWith(teacherAnswerId.toLowerCase() + '.') ||
                      opt.rawText.toLowerCase().startsWith(teacherAnswerId.toLowerCase() + ':') ||
                      opt.rawText.toLowerCase().startsWith(teacherAnswerId.toLowerCase() + ' ')
                    )
                  );

                  // Student submit result correct option detection
                  const isCorrectResultOption = Boolean(
                    result && (
                      resultAnswerId === opt.id ||
                      resultAnswerId.toLowerCase() === opt.rawText.toLowerCase() ||
                      opt.rawText.toLowerCase().startsWith(resultAnswerId.toLowerCase() + '.') ||
                      opt.rawText.toLowerCase().startsWith(resultAnswerId.toLowerCase() + ':') ||
                      opt.rawText.toLowerCase().startsWith(resultAnswerId.toLowerCase() + ' ')
                    )
                  );

                  let optionStyle = 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-700 shadow-2xs';

                  if (isTeacherMode) {
                    if (isCorrectTeacherOption) {
                      optionStyle = 'bg-emerald-50/90 border-emerald-500 text-emerald-950 font-bold ring-2 ring-emerald-500/20 shadow-xs';
                    } else {
                      optionStyle = 'border-slate-200 bg-white text-slate-700';
                    }
                  } else if (result) {
                    if (isCorrectResultOption) {
                      optionStyle = 'bg-emerald-50/90 border-emerald-500 text-emerald-950 font-bold ring-2 ring-emerald-500/20 shadow-xs';
                    } else if (isChecked && !isCorrect) {
                      optionStyle = 'bg-rose-50/90 border-rose-500 text-rose-950 font-bold line-through ring-2 ring-rose-500/20 shadow-xs';
                    } else {
                      optionStyle = 'border-slate-200 text-slate-400 opacity-50 bg-slate-50/40';
                    }
                  } else if (isChecked) {
                    optionStyle = 'bg-brand-50/80 border-brand-600 text-brand-950 font-bold ring-2 ring-brand-600/20 shadow-xs';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!!result || isTeacherMode}
                      onClick={() => handleSelectOption(q.id, { optionId: opt.id })}
                      className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 group ${optionStyle} ${isTeacherMode ? 'cursor-default' : ''}`}
                    >
                      <div className="flex items-center gap-3.5 flex-1">
                        <span
                          className={`w-7 h-7 rounded-xl font-black text-xs flex items-center justify-center shrink-0 transition-all ${
                            isTeacherMode
                              ? isCorrectTeacherOption
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-700'
                              : result
                              ? isCorrectResultOption
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : isChecked && !isCorrect
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-100 text-slate-500'
                              : isChecked
                              ? 'bg-brand-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-700 group-hover:bg-slate-200'
                          }`}
                        >
                          {opt.displayLetter}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold leading-relaxed">
                          {opt.cleanedText}
                        </span>
                      </div>

                      <div className="shrink-0 flex items-center">
                        {isTeacherMode ? (
                          isCorrectTeacherOption ? (
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-100/90 text-emerald-800 text-[11px] font-black flex items-center gap-1 shadow-2xs">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Đáp án đúng
                            </span>
                          ) : null
                        ) : result ? (
                          isCorrectResultOption ? (
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-100/90 text-emerald-800 text-[11px] font-black flex items-center gap-1 shadow-2xs">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Đáp án đúng
                            </span>
                          ) : isChecked && !isCorrect ? (
                            <span className="px-2.5 py-1 rounded-lg bg-rose-100/90 text-rose-800 text-[11px] font-black flex items-center gap-1 shadow-2xs">
                              <XCircle className="w-3.5 h-3.5" /> Bạn đã chọn
                            </span>
                          ) : null
                        ) : (
                          <div
                            className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
                              isChecked
                                ? 'border-brand-600 bg-brand-600 text-white shadow-2xs'
                                : 'border-slate-300 bg-white group-hover:border-slate-400'
                            }`}
                          >
                            {isChecked && <div className="w-2 h-2 rounded-full bg-white" />}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div> : <QuestionResponseInput question={q} value={selectedAnswers[q.id]} onChange={(answer) => handleSelectOption(q.id, answer)} disabled={!!result || isTeacherMode} />}

              {/* Explanation (For Teacher Mode or After Student submission) */}
              {isTeacherMode && q.explanation ? (
                <div className="mt-4 p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 text-xs text-indigo-950 space-y-1">
                  <span className="font-black text-indigo-900 flex items-center gap-1.5">
                    💡 Hướng dẫn & Giải thích đáp án (Dành cho Giảng viên):
                  </span>
                  <p className="leading-relaxed text-indigo-800">{q.explanation}</p>
                </div>
              ) : result && (q.explanation || rev?.explanation) ? (
                <div className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 space-y-1">
                  <span className="font-black text-slate-900 flex items-center gap-1.5">
                    💡 Giải thích chi tiết:
                  </span>
                  <p className="leading-relaxed text-slate-600">{q.explanation || rev?.explanation}</p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>}

      {/* Bottom Submit / Action Bar */}
      <div className="mt-8 pt-6 border-t border-slate-200 flex items-center justify-between">
        <Link
          href={`/courses/${courseId}/learn`}
          className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> Quay lại bài học
        </Link>

        {isTeacherMode ? (
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 italic hidden sm:inline">
              * Chế độ xem trước đề thi dành cho giảng viên
            </span>
            <Link
              href={`/courses/${courseId}?tab=quizzes`}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-indigo-500/20 transition-all flex items-center gap-2"
            >
              <Eye className="w-4 h-4" /> Danh sách Quiz môn học
            </Link>
          </div>
        ) : !result ? (
          <button
            onClick={() => handleSubmit()}
            disabled={isSubmitting || Object.keys(selectedAnswers).length === 0}
            className="px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-brand-500/20 transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            {isSubmitting ? 'Đang nộp bài...' : `Nộp bài kiểm tra (${Object.keys(selectedAnswers).length}/${questionsList.length})`}
          </button>
        ) : (
          <div className="flex items-center gap-3">
            {allowRetake && (maxAttempts === 0 || (myAttemptsCount + 1) < maxAttempts) ? (
              <button
                onClick={handleRetake}
                className="px-5 py-2.5 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Làm lại bài Quiz
                {maxAttempts > 0 && (
                  <span className="text-[11px] text-amber-300 font-mono">
                    (Còn lại {maxAttempts - (myAttemptsCount + 1)} lượt)
                  </span>
                )}
              </button>
            ) : (
              <div className="px-4 py-2.5 bg-slate-100 text-slate-600 font-bold text-xs rounded-xl border border-slate-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-slate-400" />
                Đã đạt số lần làm bài tối đa (Không thể làm lại)
              </div>
            )}
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
