'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../../lib/auth-context';
import { fetchApi } from '../../../../../lib/api';
import { useModal } from '../../../../../lib/modal-context';
import { HelpCircle, Clock, CheckCircle2, XCircle, ArrowLeft, RotateCcw, Award, CheckCheck, AlertTriangle, Shuffle, AlertCircle } from 'lucide-react';

interface PreparedOption {
  originalIndex: number;
  originalLetter: string;
  displayLetter: string;
  rawText: string;
  cleanedText: string;
}

interface PreparedQuestion {
  id: string;
  content: string;
  type: string;
  options: PreparedOption[];
  explanation?: string;
}

function cleanOptionText(text: string): string {
  if (!text) return '';
  return text.replace(/^[A-Da-d][.)\-:\s]\s*/, '').trim();
}

function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function QuizTakePage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { showAlert } = useModal();
  const courseId = params?.id as string;
  const quizId = params?.quizId as string;

  const [quiz, setQuiz] = useState<any>(null);
  const [questionsList, setQuestionsList] = useState<PreparedQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState<number>(600); // 10 minutes default
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Helper to build prepared questions with optional shuffle
  const prepareQuestions = (rawQuestions: any[], shouldShuffle: boolean): PreparedQuestion[] => {
    const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
    return (rawQuestions || []).map((q: any) => {
      let rawOpts: string[] = [];
      if (Array.isArray(q.options)) {
        rawOpts = q.options;
      } else if (typeof q.options === 'string') {
        try {
          rawOpts = JSON.parse(q.options);
        } catch {
          rawOpts = [];
        }
      }

      const baseOptions = rawOpts.map((optText: string, idx: number) => {
        const origLetter = LETTERS[idx] || String(idx);
        return {
          originalIndex: idx,
          originalLetter: origLetter,
          rawText: optText,
          cleanedText: cleanOptionText(optText) || optText,
        };
      });

      const orderedOptions = shouldShuffle ? shuffleArray(baseOptions) : baseOptions;

      const finalOptions: PreparedOption[] = orderedOptions.map((item, displayIdx) => ({
        ...item,
        displayLetter: LETTERS[displayIdx] || String(displayIdx),
      }));

      return {
        id: q.id || q.questionId,
        content: q.content,
        type: q.type,
        options: finalOptions,
        explanation: q.explanation,
      };
    });
  };

  // 1. Fetch Quiz
  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.push('/login');
      return;
    }

    async function loadQuiz() {
      try {
        const res = await fetchApi(`/quizzes/${quizId}`);
        if (res.success && res.data?.quiz) {
          const qz = res.data.quiz;
          setQuiz(qz);
          setTimeLeft((qz.time_limit || 10) * 60);
          setQuestionsList(prepareQuestions(qz.questions, Boolean(qz.shuffle_options)));
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    if (quizId) loadQuiz();
  }, [quizId, user, authLoading, router]);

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

  const handleSelectOption = (questionId: string, originalLetter: string) => {
    if (result) return; // Prevent change after submit
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: originalLetter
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
      showAlert(err.message || 'Lỗi khi nộp bài', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetake = () => {
    setResult(null);
    setSelectedAnswers({});
    if (quiz) {
      setTimeLeft((quiz.time_limit || 10) * 60);
      setQuestionsList(prepareQuestions(quiz.questions, Boolean(quiz.shuffle_options)));
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">Đang chuẩn bị đề thi...</div>;
  }

  if (!quiz) {
    return <div className="text-center py-20 text-slate-500 font-bold">Không tìm thấy bài kiểm tra.</div>;
  }

  const now = new Date();
  const isBeforeStart = quiz.start_date && now < new Date(quiz.start_date);
  const isPastDue = quiz.due_date && now > new Date(quiz.due_date);
  const myAttemptsCount = quiz.my_attempts_count || 0;
  const allowRetake = quiz.allow_retake !== undefined ? Boolean(quiz.allow_retake) : true;
  const maxAttempts = quiz.max_attempts || 0;
  const isMaxAttemptsReached = !allowRetake ? myAttemptsCount >= 1 : (maxAttempts > 0 && myAttemptsCount >= maxAttempts);

  // Locked: Before start date
  if (isBeforeStart && !result) {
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

  // Locked: Past due date and no current session
  if (isPastDue && !result) {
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

  // Locked: Max attempts reached and user hasn't just submitted in this session
  if (isMaxAttemptsReached && !result && myAttemptsCount > 0) {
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
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900">{quiz.title}</h1>
            {quiz.shuffle_options && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 inline-flex items-center gap-1">
                <Shuffle className="w-3 h-3 text-indigo-600" /> Tráo đáp án
              </span>
            )}
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
              <RotateCcw className="w-3 h-3 text-emerald-600" />
              Lần làm: {result ? myAttemptsCount : myAttemptsCount + 1} / {allowRetake ? (maxAttempts > 0 ? maxAttempts : 'Không giới hạn') : '1 lần'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Điểm đạt yêu cầu: {quiz.pass_percentage}% • Tổng số câu: {questionsList.length || quiz.questions?.length || 0}
            {quiz.due_date && ` • Hạn nộp: ${new Date(quiz.due_date).toLocaleString('vi-VN')}`}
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
      <div className="mt-8 space-y-6">
        {questionsList.map((q, qIndex) => {
          const rev = result?.reviewDetails?.find((r: any) => r.questionId === q.id);
          const selected = rev ? rev.selectedAnswer : selectedAnswers[q.id];
          const isCorrect = rev ? rev.isCorrect : null;

          return (
            <div
              key={q.id}
              className={`bg-white border rounded-3xl p-6 sm:p-7 transition-all shadow-sm ${
                result
                  ? isCorrect
                    ? 'border-emerald-300 ring-2 ring-emerald-200/60'
                    : 'border-rose-300 ring-2 ring-rose-200/60'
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
                  </div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-900 leading-snug">
                    {q.content}
                  </h3>
                </div>

                {result && (
                  <div className="shrink-0">
                    {isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Đúng
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200">
                        <XCircle className="w-4 h-4 text-rose-600" /> Sai
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Options */}
              <div className="space-y-3">
                {q.options.map((opt) => {
                  const isChecked = selected === opt.originalLetter;

                  const isCorrectOption = Boolean(
                    result && (
                      rev?.correctAnswer?.toUpperCase() === opt.originalLetter ||
                      rev?.correctAnswer?.toLowerCase() === opt.rawText.toLowerCase() ||
                      opt.rawText.toLowerCase().startsWith(rev?.correctAnswer?.toLowerCase() + '.') ||
                      opt.rawText.toLowerCase().startsWith(rev?.correctAnswer?.toLowerCase() + ':') ||
                      opt.rawText.toLowerCase().startsWith(rev?.correctAnswer?.toLowerCase() + ' ')
                    )
                  );

                  let optionStyle = 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-700 shadow-2xs';

                  if (result) {
                    if (isCorrectOption) {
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
                      key={opt.originalLetter}
                      type="button"
                      disabled={!!result}
                      onClick={() => handleSelectOption(q.id, opt.originalLetter)}
                      className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 group ${optionStyle}`}
                    >
                      <div className="flex items-center gap-3.5 flex-1">
                        <span
                          className={`w-7 h-7 rounded-xl font-black text-xs flex items-center justify-center shrink-0 transition-all ${
                            result
                              ? isCorrectOption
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
                        {result ? (
                          isCorrectOption ? (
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
              </div>

              {/* Explanation (After submission) */}
              {result && (q.explanation || rev?.explanation) && (
                <div className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 space-y-1">
                  <span className="font-black text-slate-900 flex items-center gap-1.5">
                    💡 Giải thích chi tiết:
                  </span>
                  <p className="leading-relaxed text-slate-600">{q.explanation || rev?.explanation}</p>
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
            {isSubmitting ? 'Đang chấm điểm...' : `Nộp bài kiểm tra (${Object.keys(selectedAnswers).length}/${questionsList.length})`}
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
    </div>
  );
}
