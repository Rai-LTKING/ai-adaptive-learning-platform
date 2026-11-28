'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Award, CalendarClock, CheckCircle2, Clock3, HelpCircle, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { ApiError, fetchApi } from '../../../../../lib/api';
import { useAuth } from '../../../../../lib/auth-context';
import { getCourseQuizDisplay, quizTakeHref, type CourseQuizAvailability } from '../../../../../lib/course-quiz-status';
import { integrityRuleText } from '../../../../../lib/quiz-integrity';
import { dueLabel, dueUrgency } from '@khoaluanlms/ui-semantics';
import { PageSkeleton } from '../../../../../components/ui/Skeletons';

interface QuizOverview {
  id: string;
  title: string;
  course_id?: string | null;
  course?: { title: string } | null;
  lesson?: { course_id: string; title: string } | null;
  quiz_type: string;
  time_limit: number;
  pass_percentage: number;
  question_count: number;
  allow_retake: boolean;
  max_attempts: number;
  max_tab_switches?: number;
  start_date?: string | null;
  due_date?: string | null;
  shuffle_options: boolean;
  shuffle_questions: boolean;
  availability: CourseQuizAvailability | null;
  my_attempts?: Array<{ id: string; status: string; score?: number | null; is_passed?: boolean | null }>;
}

const quizTypeName: Record<string, string> = {
  PRACTICE: 'Luyện tập',
  REGULAR: 'Kiểm tra thường xuyên',
  MIDTERM: 'Kiểm tra giữa kỳ',
  FINAL: 'Kiểm tra cuối kỳ',
};

/** Màu đầu thẻ theo loại bài. */
const TYPE_THEME: Record<string, { gradient: string }> = {
  PRACTICE: { gradient: 'from-emerald-600 via-teal-600 to-cyan-700' },
  REGULAR: { gradient: 'from-brand-600 via-indigo-600 to-violet-700' },
  MIDTERM: { gradient: 'from-violet-600 via-purple-600 to-fuchsia-700' },
  FINAL: { gradient: 'from-rose-600 via-orange-600 to-amber-600' },
};

function formatDate(value?: string | null) {
  return value ? new Date(value).toLocaleString('vi-VN') : 'Không giới hạn';
}

export default function QuizOverviewPage() {
  const { id: courseId, quizId } = useParams() as { id: string; quizId: string };
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [quiz, setQuiz] = useState<QuizOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    let active = true;
    setLoading(true);
    fetchApi(`/quizzes/${quizId}`)
      .then((response) => {
        if (!active) return;
        const loaded = response.data?.quiz as QuizOverview | undefined;
        if (!loaded) throw new Error('Không tìm thấy thông tin bài kiểm tra.');
        if ((loaded.course_id || loaded.lesson?.course_id) !== courseId) {
          throw new Error('Bài kiểm tra không thuộc khóa học này.');
        }
        setQuiz(loaded);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof ApiError || cause instanceof Error ? cause.message : 'Không thể tải bài kiểm tra.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authLoading, user, quizId, courseId, router]);

  if (loading || authLoading) return <PageSkeleton />;
  if (error || !quiz) return <div className="mx-auto max-w-3xl px-5 py-20 text-center space-y-4"><ShieldAlert className="mx-auto h-10 w-10 text-rose-500" /><h1 className="text-xl font-bold">Không thể mở bài kiểm tra</h1><p className="text-sm text-slate-600">{error}</p><Link className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white" href={`/courses/${courseId}?tab=quizzes`}>Quay lại khóa học</Link></div>;

  const isTeacher = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN';
  const availability = quiz.availability;
  const display = getCourseQuizDisplay(availability || undefined);
  const latestSubmitted = quiz.my_attempts?.find((attempt) => attempt.status !== 'IN_PROGRESS');
  const attemptsUsed = availability?.attemptsUsed ?? 0;
  const maxAttempts = quiz.allow_retake ? quiz.max_attempts : 1;
  const takeHref = quizTakeHref(courseId, quizId);
  const theme = TYPE_THEME[quiz.quiz_type] ?? TYPE_THEME.REGULAR;
  const due = quiz.due_date ? new Date(quiz.due_date) : null;
  const urgency = dueUrgency(due);
  const stats = [
    { label: 'Thời gian', value: `${quiz.time_limit}`, unit: 'phút', icon: Clock3, tone: 'bg-amber-50 text-amber-600' },
    { label: 'Số câu', value: `${quiz.question_count}`, unit: 'câu', icon: HelpCircle, tone: 'bg-indigo-50 text-indigo-600' },
    { label: 'Điểm đạt', value: `${quiz.pass_percentage}`, unit: '%', icon: Award, tone: 'bg-emerald-50 text-emerald-600' },
    { label: 'Lượt làm', value: `${attemptsUsed}`, unit: maxAttempts > 0 ? `/ ${maxAttempts}` : '/ ∞', icon: RotateCcw, tone: 'bg-violet-50 text-violet-600' },
  ];
  const ready = !isTeacher && availability?.canStart;
  // Đã nộp và không còn lượt: báo "Đã hoàn thành" (kèm điểm nếu được xem) thay cho "Chưa thể bắt đầu".
  const finished = Boolean(latestSubmitted) && !availability?.canStart && !availability?.canResume;

  return <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 space-y-6">
    <Link href={`/courses/${courseId}?tab=quizzes`} className="group inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-indigo-700"><ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" /> Quay lại khóa học</Link>
    <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card animate-fade-up">
      {/* Đầu thẻ: màu theo loại bài (luyện tập / thường xuyên / giữa kỳ / cuối kỳ) */}
      <div className={`relative isolate overflow-hidden bg-gradient-to-br ${theme.gradient} px-6 py-7 text-white sm:px-9`}>
        <div aria-hidden className="absolute inset-0 -z-10 bg-dots bg-dot-grid opacity-10" />
        <div aria-hidden className="absolute -right-16 -top-16 -z-10 h-48 w-48 rounded-full bg-amber-300/25 blur-3xl" />
        <div className="flex items-start gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur-sm"><HelpCircle className="h-7 w-7" /></div>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">{quizTypeName[quiz.quiz_type] || 'Bài kiểm tra'}</span>
              {due ? <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${urgency === 'later' ? 'bg-white/15' : urgency === 'soon' ? 'bg-amber-300 text-amber-950' : 'bg-rose-500 text-white'}`}>{dueLabel(due)}</span> : null}
            </div>
            <h1 className="text-2xl font-bold sm:text-3xl">{quiz.title}</h1>
            <p className="truncate text-sm text-white/80">{quiz.course?.title ? <>Khóa học: <strong className="text-white">{quiz.course.title}</strong></> : quiz.lesson?.title ? <>Bài học: <strong className="text-white">{quiz.lesson.title}</strong></> : 'Bài kiểm tra thuộc khóa học này'}</p>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-6 sm:p-9">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(({ label, value, unit, icon: Icon, tone }) => (
            <div key={label} className="rounded-2xl border border-slate-200/80 p-4 transition-colors hover:border-slate-300">
              <span className={`mb-2 grid h-9 w-9 place-items-center rounded-xl ${tone}`}><Icon className="h-4 w-4" /></span>
              <p className="text-xs text-slate-500">{label}</p>
              <p className="whitespace-nowrap tabular-nums"><span className="text-xl font-bold text-slate-900">{value}</span> <span className="text-sm font-semibold text-slate-500">{unit}</span></p>
            </div>
          ))}
        </div>

        <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
          <p className="flex items-center gap-2"><CalendarClock className="h-4 w-4 shrink-0 text-slate-500" /> <span className="text-slate-500">Mở:</span> <strong className="truncate">{formatDate(quiz.start_date)}</strong></p>
          <p className="flex items-center gap-2"><CalendarClock className="h-4 w-4 shrink-0 text-slate-500" /> <span className="text-slate-500">Hạn nộp:</span> <strong className="truncate">{formatDate(quiz.due_date)}</strong></p>
          <p className="flex items-center gap-2 sm:col-span-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-slate-500" /> {quiz.shuffle_questions ? 'Câu hỏi được đảo thứ tự' : 'Giữ thứ tự câu hỏi'}{quiz.shuffle_options ? ', đáp án được đảo' : ''}</p>
        </div>

        {!isTeacher && availability && (
          <div className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${availability.canStart || finished ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            {availability.canStart || finished ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />}
            <div>
              <strong>
                {availability.canResume
                  ? 'Có bài đang làm'
                  : availability.canStart
                    ? attemptsUsed > 0 ? 'Có thể làm lại' : 'Sẵn sàng làm bài'
                    : finished
                      ? `Đã hoàn thành${typeof latestSubmitted?.score === 'number' ? ` · ${latestSubmitted.score}/10 điểm` : ''}`
                      : 'Chưa thể bắt đầu'}
              </strong>
              <p className="mt-0.5">{availability.message}</p>
              {availability.attemptsRemaining !== null && (availability.canStart || availability.canResume) && <p className="mt-0.5">Còn {availability.attemptsRemaining}&nbsp;lượt làm mới.</p>}
            </div>
          </div>
        )}
        {/* Quiz đã đóng / đã hoàn thành thì cảnh báo rời trang không còn ý nghĩa. */}
        {(isTeacher || availability?.canStart || availability?.canResume) && <p className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" /><span>{integrityRuleText(quiz.max_tab_switches || 0)}{isTeacher && ' (Sinh viên sẽ thấy thông báo này trước khi làm bài.)'}</span></p>}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-6">
          {isTeacher ? (
            <Link href={takeHref} className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white transition-ui hover:-translate-y-0.5 hover:bg-indigo-700"><Play className="h-4 w-4" /> Xem trước đề</Link>
          ) : ready ? (
            <Link href={takeHref} className="group inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-brand-600 to-violet-600 px-6 py-3.5 text-sm font-bold text-white shadow-glow-brand transition-ui hover:-translate-y-0.5"><Play className="h-4 w-4 transition-transform group-hover:scale-110" /> {display.kind === 'resume' ? 'Tiếp tục làm bài' : display.kind === 'retake' ? 'Bắt đầu lượt làm lại' : 'Bắt đầu làm bài'}</Link>
          ) : (
            <span className="rounded-xl bg-slate-100 px-5 py-3 text-sm font-bold text-slate-500">{display.action}</span>
          )}
          {latestSubmitted && !availability?.canResume && <Link href={`/courses/${courseId}/quiz/${quizId}/take`} className="whitespace-nowrap rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50">Xem lần làm gần nhất</Link>}
          <span className="ml-auto text-xs text-slate-500">Thời gian tính từ lúc bấm bắt đầu.</span>
        </div>
      </div>
    </section>
  </main>;
}
