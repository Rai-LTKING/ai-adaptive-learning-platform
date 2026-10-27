'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Award, CalendarClock, Clock3, Eye, FileQuestion, HelpCircle, Play, RotateCcw, Send, ShieldAlert } from 'lucide-react';
import { ApiError, fetchApi } from '../../../../../lib/api';
import { useAuth } from '../../../../../lib/auth-context';
import { getCourseQuizDisplay, quizTakeHref, type CourseQuizAvailability } from '../../../../../lib/course-quiz-status';
import { Alert, Button, Card, Disclosure, DueChip, StatTile } from '../../../../../components/ui';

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
  return value ? new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : 'không giới hạn';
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

  if (loading || authLoading) return <div className="mx-auto max-w-3xl px-5 py-20 text-center text-slate-500"></div>;
  if (error || !quiz) return <div className="mx-auto max-w-3xl px-5 py-20 text-center space-y-4"><ShieldAlert className="mx-auto h-10 w-10 text-rose-500" /><h1 className="text-xl font-bold">Không thể mở bài kiểm tra</h1><p className="text-sm text-slate-600">{error}</p><Link className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white" href={`/courses/${courseId}?tab=quizzes`}>Quay lại khóa học</Link></div>;

  const isTeacher = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN';
  const availability = quiz.availability;
  const display = getCourseQuizDisplay(availability || undefined);
  const latestSubmitted = quiz.my_attempts?.find((attempt) => attempt.status !== 'IN_PROGRESS');
  const attemptsUsed = availability?.attemptsUsed ?? 0;
  const maxAttempts = quiz.allow_retake ? quiz.max_attempts : 1;
  const takeHref = quizTakeHref(courseId, quizId);

  const notStartable = !isTeacher && availability && !availability.canStart;
  const now = new Date();
  const opensLater = quiz.start_date ? new Date(quiz.start_date) > now : false;

  return <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12 space-y-5">
    <Link href={`/courses/${courseId}?tab=quizzes`} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-brand-700"><ArrowLeft className="h-4 w-4" aria-hidden /> Quay lại khóa học</Link>
    <Card className="space-y-6 sm:p-8">
      <header className="space-y-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700"><FileQuestion className="h-3.5 w-3.5" aria-hidden /> {quizTypeName[quiz.quiz_type] || 'Bài kiểm tra'}</span>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{quiz.title}</h1>
        {quiz.course?.title || quiz.lesson?.title ? <p className="text-sm text-slate-600">{quiz.course?.title || quiz.lesson?.title}</p> : null}
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile icon={Clock3} label="Thời gian" value={`${quiz.time_limit} phút`} />
        <StatTile icon={HelpCircle} label="Số câu" value={quiz.question_count} />
        <StatTile icon={Award} label="Điểm đạt" value={`${quiz.pass_percentage}%`} />
        <StatTile icon={RotateCcw} label="Lượt làm" value={maxAttempts > 0 ? `${attemptsUsed}/${maxAttempts}` : `${attemptsUsed}/∞`} />
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
        {quiz.start_date && opensLater ? <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-4 w-4 text-slate-500" aria-hidden /> Mở {formatDate(quiz.start_date)}</span> : null}
        <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-4 w-4 text-slate-500" aria-hidden /> Hạn {formatDate(quiz.due_date)}</span>
        <DueChip due={quiz.due_date ? new Date(quiz.due_date) : null} hideWhenLater />
      </div>

      {notStartable ? <Alert tone="warning">{availability.message}</Alert> : availability?.canResume ? <Alert tone="info">Bạn có một lượt đang làm dở.</Alert> : null}

      <Disclosure summary={<span className="inline-flex items-center gap-1.5"><ShieldAlert className="h-4 w-4 text-slate-500" aria-hidden /> Quy chế</span>}>
        <ul className="space-y-2 text-sm text-slate-700">
          <li className="flex items-start gap-2"><Eye className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden /> Rời tab hoặc cửa sổ đều được ghi lại.</li>
          {quiz.max_tab_switches ? <li className="flex items-start gap-2"><Send className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden /> Rời quá {quiz.max_tab_switches} lần: tự nộp bài.</li> : null}
          <li className="flex items-start gap-2"><Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden /> Giờ tính từ lúc bắt đầu.</li>
        </ul>
      </Disclosure>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
        {isTeacher
          ? <Button icon={Play} onClick={() => router.push(takeHref)}>Xem trước đề</Button>
          : availability?.canStart
            ? <Button icon={Play} onClick={() => router.push(takeHref)}>{display.kind === 'resume' ? 'Tiếp tục làm bài' : display.kind === 'retake' ? 'Làm lại' : 'Bắt đầu làm bài'}</Button>
            : <Button disabled>{display.action}</Button>}
        {latestSubmitted && !availability?.canResume ? <Button variant="secondary" onClick={() => router.push(`/courses/${courseId}/quiz/${quizId}/take`)}>Xem lần làm gần nhất</Button> : null}
      </div>
    </Card>
  </main>;
}
