'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../../lib/auth-context';
import { fetchApi } from '../../../../../lib/api';
import { HelpCircle, Clock, CheckCircle2, XCircle, ArrowLeft, RotateCcw, Award, CheckCheck, AlertTriangle } from 'lucide-react';

interface Question {
  id: string;
  content: string;
  type: string;
  options: string[];
}

export default function QuizTakePage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const courseId = params?.id as string;
  const quizId = params?.quizId as string;

  const [quiz, setQuiz] = useState<any>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState<number>(600); // 10 minutes default
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // 1. Fetch Quiz
  useEffect(() => {
    async function loadQuiz() {
      if (!user) {
        router.push('/login');
        return;
      }

      try {
        const res = await fetchApi(`/quizzes/${quizId}`);
        if (res.success) {
          setQuiz(res.data.quiz);
          setTimeLeft((res.data.quiz.time_limit || 10) * 60);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    if (quizId) loadQuiz();
  }, [quizId, user, router]);

  // 2. Countdown Timer
  useEffect(() => {
    if (!quiz || result || timeLeft <= 0) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [quiz, result, timeLeft]);

  // Format time MM:SS
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSelectOption = (questionId: string, option: string) => {
    if (result) return; // Prevent change after submit
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: option
    }));
  };

  // 3. Submit Quiz
  const handleSubmit = async () => {
    if (!quiz || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const payload = {
        answers: Object.entries(selectedAnswers).map(([questionId, selectedAnswer]) => ({
          questionId,
          selectedAnswer
        }))
      };

      const res = await fetchApi(`/quizzes/${quizId}/submit`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (res.success) {
        setResult(res.data);
      }
    } catch (err: any) {
      alert(err.message || 'Lỗi khi nộp bài');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">Đang chuẩn bị đề thi...</div>;
  }

  if (!quiz) {
    return <div className="text-center py-20 text-slate-500 font-bold">Không tìm thấy bài kiểm tra.</div>;
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <Link
            href={`/courses/${courseId}/learn`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-brand-600 mb-1"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại bài học
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">{quiz.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Điểm đạt yêu cầu: {quiz.pass_percentage}% • Tổng số câu: {quiz.questions?.length || 0}
          </p>
        </div>

        {/* Countdown Timer */}
        {!result && (
          <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl font-mono text-sm font-bold shadow-sm">
            <Clock className="w-4 h-4 text-amber-600 animate-pulse" />
            <span>Thời gian còn lại: {formatTime(timeLeft)}</span>
          </div>
        )}
      </div>

      {/* 4. Results Card (If Submitted) */}
      {result && (
        <div className="mt-6 space-y-4">
          <div
            className={`p-6 rounded-3xl border shadow-lg ${
              result.isPassed
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                : 'bg-rose-50/80 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white ${
                    result.isPassed ? 'bg-emerald-600' : 'bg-rose-600'
                  }`}
                >
                  <Award className="w-8 h-8" />
                </div>
                <div>
                  <h2 className="text-lg font-black">
                    {result.isPassed ? '🎉 Chúc Mừng Bạn Đã Vượt Qua!' : 'Rất Tiếc, Bạn Chưa Đạt Yêu Cầu'}
                  </h2>
                  <p className="text-xs opacity-80 mt-0.5">
                    Đúng {result.totalCorrect} / {result.totalQuestions} câu hỏi (Yêu cầu đạt: {result.passPercentage || quiz.pass_percentage}%)
                  </p>
                </div>
              </div>

              <div className="text-right">
                <span className="text-3xl font-black font-mono">{result.score}</span>
                <span className="text-sm font-semibold opacity-70"> / 10 điểm</span>
              </div>
            </div>

            {/* Course Progress & Gradebook info banner */}
            <div className="mt-5 pt-4 border-t border-slate-200/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <CheckCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong className="font-bold">Điểm số {result.score}/10</strong> đã được tự động ghi nhận vào <strong className="font-bold">Sổ Điểm</strong> khóa học.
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
              href={`/courses/${courseId}?tab=gradebook`}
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
      <div className="mt-8 space-y-6">
        {(result ? result.reviewDetails : quiz.questions)?.map((q: any, qIndex: number) => {
          const selected = result ? q.selectedAnswer : selectedAnswers[q.id];

          return (
            <div
              key={q.id || q.questionId}
              className={`bg-white border rounded-2xl p-6 transition-shadow shadow-sm ${
                result
                  ? q.isCorrect
                    ? 'border-emerald-300 ring-1 ring-emerald-200'
                    : 'border-rose-300 ring-1 ring-rose-200'
                  : 'border-slate-200'
              }`}
            >
              {/* Question content */}
              <div className="flex items-start justify-between gap-4 mb-4">
                <h3 className="font-bold text-sm sm:text-base text-slate-900 leading-snug">
                  <span className="text-brand-600 mr-2 font-black">Câu {qIndex + 1}:</span>
                  {q.content}
                </h3>

                {result && (
                  <div>
                    {q.isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md">
                        <CheckCircle2 className="w-4 h-4" /> Đúng
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 bg-rose-50 px-2 py-1 rounded-md">
                        <XCircle className="w-4 h-4" /> Sai
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Options */}
              <div className="space-y-2.5">
                {q.options?.map((opt: string, optIndex: number) => {
                  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
                  const letter = LETTERS[optIndex] || '';
                  const isChecked = selected === opt || selected === letter;

                  const isCorrectAnswer = Boolean(
                    result && (
                      q.correctAnswer?.toUpperCase() === letter ||
                      q.correctAnswer?.toLowerCase() === opt.toLowerCase() ||
                      opt.toLowerCase() === q.correctAnswer?.toLowerCase() ||
                      opt.startsWith(q.correctAnswer) ||
                      opt.toLowerCase().startsWith(q.correctAnswer?.toLowerCase() + '.') ||
                      opt.toLowerCase().startsWith(q.correctAnswer?.toLowerCase() + ':') ||
                      opt.toLowerCase().startsWith(q.correctAnswer?.toLowerCase() + ' ')
                    )
                  );

                  let optionStyle = 'border-slate-200 hover:bg-slate-50 text-slate-700';

                  if (result) {
                    if (isCorrectAnswer) {
                      optionStyle = 'bg-emerald-100/70 border-emerald-500 text-emerald-900 font-bold';
                    } else if (isChecked && !q.isCorrect) {
                      optionStyle = 'bg-rose-100/70 border-rose-500 text-rose-900 font-bold line-through';
                    } else {
                      optionStyle = 'border-slate-200 text-slate-400 opacity-60';
                    }
                  } else if (isChecked) {
                    optionStyle = 'bg-brand-50 border-brand-600 text-brand-900 font-semibold ring-1 ring-brand-600';
                  }

                  return (
                    <button
                      key={optIndex}
                      type="button"
                      disabled={!!result}
                      onClick={() => handleSelectOption(q.id, opt)}
                      className={`w-full text-left p-3.5 rounded-xl border text-xs sm:text-sm transition-all flex items-center justify-between ${optionStyle}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className={`w-6 h-6 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-brand-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}>
                          {letter}
                        </span>
                        <span>{opt}</span>
                      </div>
                      {isChecked && !result && (
                        <span className="w-2 h-2 rounded-full bg-brand-600"></span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Explanation (After submission) */}
              {result && q.explanation && (
                <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  <span className="font-bold text-slate-900">💡 Giải thích chi tiết: </span>
                  {q.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Submit / Action Bar */}
      <div className="mt-8 pt-6 border-t border-slate-200 flex items-center justify-between">
        <Link
          href={`/courses/${courseId}/learn`}
          className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors"
        >
          Quay lại bài học
        </Link>

        {!result ? (
          <button
            onClick={handleSubmit}
            disabled={isSubmitting || Object.keys(selectedAnswers).length === 0}
            className="px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-brand-500/20 transition-all disabled:opacity-50 flex items-center gap-2"
          >
            <CheckCheck className="w-4 h-4" />
            {isSubmitting ? 'Đang chấm điểm...' : `Nộp bài kiểm tra (${Object.keys(selectedAnswers).length}/${quiz.questions?.length})`}
          </button>
        ) : (
          <button
            onClick={() => {
              setResult(null);
              setSelectedAnswers({});
              setTimeLeft((quiz.time_limit || 10) * 60);
            }}
            className="px-5 py-2.5 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" /> Làm lại bài Quiz
          </button>
        )}
      </div>
    </div>
  );
}
