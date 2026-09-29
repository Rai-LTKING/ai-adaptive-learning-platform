'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Award, CalendarClock, CheckCircle2, Clock3, HelpCircle, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { ApiError, fetchApi } from '../../../../../lib/api';
import { useAuth } from '../../../../../lib/auth-context';
import { getCourseQuizDisplay, quizTakeHref, type CourseQuizAvailability } from '../../../../../lib/course-quiz-status';
import { integrityRuleText } from '../../../../../lib/quiz-integrity';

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
  my_attempts?: Array<{ id: string; status: string }>;
}

const quizTypeName: Record<string, string> = {
  PRACTICE: 'Luyện tập',
  REGULAR: 'Kiểm tra thường xuyên',
  MIDTERM: 'Kiểm tra giữa kỳ',
  FINAL: 'Kiểm tra cuối kỳ',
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

  if (loading || authLoading) return <div className="mx-auto max-w-3xl px-5 py-20 text-center text-slate-500">Đang tải thông tin bài kiểm tra...</div>;
  if (error || !quiz) return <div className="mx-auto max-w-3xl px-5 py-20 text-center space-y-4"><ShieldAlert className="mx-auto h-10 w-10 text-rose-500" /><h1 className="text-xl font-bold">Không thể mở bài kiểm tra</h1><p className="text-sm text-slate-600">{error}</p><Link className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white" href={`/courses/${courseId}?tab=quizzes`}>Quay lại khóa học</Link></div>;

  const isTeacher = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN';
  const availability = quiz.availability;
  const display = getCourseQuizDisplay(availability || undefined);
  const latestSubmitted = quiz.my_attempts?.find((attempt) => attempt.status !== 'IN_PROGRESS');
  const attemptsUsed = availability?.attemptsUsed ?? 0;
  const maxAttempts = quiz.allow_retake ? quiz.max_attempts : 1;
  const takeHref = quizTakeHref(courseId, quizId);

  return <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 space-y-6">
    <Link href={`/courses/${courseId}?tab=quizzes`} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-indigo-700"><ArrowLeft className="h-4 w-4" /> Quay lại khóa học</Link>
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-indigo-50 p-3 text-indigo-600"><HelpCircle className="h-7 w-7" /></div>
        <div className="min-w-0 space-y-2">
          <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">{quizTypeName[quiz.quiz_type] || 'Bài kiểm tra'}</span>
          <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">{quiz.title}</h1>
          <p className="text-sm text-slate-600">{quiz.course?.title ? <>Khóa học: <strong>{quiz.course.title}</strong></> : quiz.lesson?.title ? <>Bài học: <strong>{quiz.lesson.title}</strong></> : 'Bài kiểm tra thuộc khóa học này'}</p>
        </div>
      </div>
      <div className="mt-7 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 p-4"><Clock3 className="mb-2 h-5 w-5 text-amber-500" /><p className="text-xs text-slate-500">Thời gian làm bài</p><p className="font-bold">{quiz.time_limit} phút</p></div>
        <div className="rounded-2xl border border-slate-200 p-4"><HelpCircle className="mb-2 h-5 w-5 text-indigo-500" /><p className="text-xs text-slate-500">Số câu hỏi</p><p className="font-bold">{quiz.question_count} câu</p></div>
        <div className="rounded-2xl border border-slate-200 p-4"><Award className="mb-2 h-5 w-5 text-emerald-500" /><p className="text-xs text-slate-500">Điểm đạt</p><p className="font-bold">{quiz.pass_percentage}%</p></div>
      </div>
      <div className="mt-5 grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
        <p><CalendarClock className="mr-2 inline h-4 w-4 text-slate-500" /> Mở: <strong>{formatDate(quiz.start_date)}</strong></p>
        <p><CalendarClock className="mr-2 inline h-4 w-4 text-slate-500" /> Hạn nộp: <strong>{formatDate(quiz.due_date)}</strong></p>
        <p><RotateCcw className="mr-2 inline h-4 w-4 text-slate-500" /> Đã làm: <strong>{attemptsUsed}{maxAttempts > 0 ? `/${maxAttempts}` : ' lượt (không giới hạn)'}</strong></p>
        <p><CheckCircle2 className="mr-2 inline h-4 w-4 text-slate-500" /> {quiz.shuffle_questions ? 'Câu hỏi được đảo thứ tự' : 'Giữ thứ tự câu hỏi'}{quiz.shuffle_options ? ', đáp án được đảo' : ''}</p>
      </div>
      {!isTeacher && availability && <div className={`mt-5 rounded-2xl border p-4 text-sm ${availability.canStart ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}><strong>{availability.canResume ? 'Có bài đang làm' : availability.canStart ? attemptsUsed > 0 ? 'Có thể làm lại' : 'Sẵn sàng làm bài' : 'Chưa thể bắt đầu'}</strong><p className="mt-1">{availability.message}</p>{availability.attemptsRemaining !== null && <p className="mt-1">Còn {availability.attemptsRemaining} lượt làm mới.</p>}</div>}
      <p className="mt-5 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" /><span>{integrityRuleText(quiz.max_tab_switches || 0)}{isTeacher && ' (Sinh viên sẽ thấy thông báo này trước khi làm bài.)'}</span></p>
      <p className="mt-5 text-xs leading-relaxed text-slate-500">Thời gian bắt đầu tính khi bạn nhấn nút bên dưới. Sau khi bắt đầu, hãy giữ kết nối Internet ổn định và nộp bài trước hạn.</p>
      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-6">
        {isTeacher ? <Link href={takeHref} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white"><Play className="h-4 w-4" /> Xem trước đề</Link> : availability?.canStart ? <Link href={takeHref} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white"><Play className="h-4 w-4" /> {display.kind === 'resume' ? 'Tiếp tục làm bài' : display.kind === 'retake' ? 'Bắt đầu lượt làm lại' : 'Bắt đầu làm bài'}</Link> : <span className="rounded-xl bg-slate-100 px-5 py-3 text-sm font-bold text-slate-500">{display.action}</span>}
        {latestSubmitted && !availability?.canResume && <Link href={`/courses/${courseId}/quiz/${quizId}/take`} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Xem lần làm gần nhất</Link>}
      </div>
    </section>
  </main>;
}
