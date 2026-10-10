'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Dumbbell, Flag, Loader2, RotateCcw, X, XCircle } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';
import { isJobActive, jobStatusText, type AiJob } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';
import QuestionResponseInput from '../QuestionResponseInput';

interface PracticeQuestion {
  id: string;
  origin: 'BANK' | 'AI';
  type: string;
  content: string;
  options: Array<{ id: string; displayLetter: string; cleanedText: string; rawText: string }>;
  interactionConfig: Record<string, any>;
  correct?: boolean;
  correct_answer?: string;
  explanation?: string;
  source?: { title?: string; page?: number | null } | null;
}

interface PracticeSession {
  id: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  source: 'BANK' | 'AI' | 'MIXED';
  topic_name: string | null;
  score: number | null;
  correct_count: number | null;
  reported: string[];
  questions: PracticeQuestion[];
}

type StartResult = { status: 'READY'; session: PracticeSession } | { status: 'GENERATING'; job: AiJob; topic_name?: string };

/**
 * Bài luyện tập cá nhân (từ gợi ý PRACTICE): câu ngân hàng đề trước, thiếu thì câu AI soạn. Không vào sổ điểm,
 * không tính tiến độ khóa; kết quả cập nhật mức thành thạo (trọng số 0.5) và lộ trình gợi ý.
 */
export default function PracticeDialog({ courseId, topicId, lessonId, title, onClose }: {
  courseId: string;
  topicId?: string | null;
  lessonId?: string | null;
  title?: string;
  onClose: () => void;
}) {
  const { job, setJob } = useAiJob();
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<{ id: string; reason: string } | null>(null);

  const start = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAi<StartResult>('/practice', {
        method: 'POST',
        body: JSON.stringify({ course_id: courseId, topic_id: topicId || null, lesson_id: topicId ? null : lessonId || null }),
      });
      if (data.status === 'READY') {
        setSession(data.session);
        setAnswers({});
        setJob(null);
      } else {
        setSession(null);
        setJob(data.job);
      }
    } catch (err: any) {
      setError(err.message || 'Không mở được bài luyện tập.');
    } finally {
      setLoading(false);
    }
  }, [courseId, topicId, lessonId, setJob]);

  useEffect(() => {
    void start();
  }, [start]);

  // AI soạn xong kho câu luyện tập -> tạo bài luyện tập
  useEffect(() => {
    if (job && !session && (job.status === 'READY' || job.status === 'APPROVED')) void start();
    if (job?.status === 'FAILED') setError(job.error || 'AI chưa soạn được câu luyện tập.');
  }, [job?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!session) return;
    setSubmitting(true);
    try {
      const data = await fetchAi<{ session: PracticeSession }>(`/practice/${session.id}/submit`, { method: 'POST', body: JSON.stringify({ answers }) });
      setSession(data.session);
    } catch (err: any) {
      setError(err.message || 'Không nộp được bài.');
    } finally {
      setSubmitting(false);
    }
  };

  const sendReport = async () => {
    if (!session || !reporting || reporting.reason.trim().length < 3) return;
    try {
      const data = await fetchAi<{ reported: string[] }>(`/practice/${session.id}/report`, {
        method: 'POST',
        body: JSON.stringify({ question_id: reporting.id, reason: reporting.reason.trim() }),
      });
      setSession({ ...session, reported: data.reported });
      setReporting(null);
    } catch (err: any) {
      setError(err.message || 'Không gửi được báo cáo.');
    }
  };

  const completed = session?.status === 'COMPLETED';
  const answeredCount = session ? session.questions.filter((q) => answers[q.id] !== undefined).length : 0;
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-label="Luyện tập">
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><Dumbbell className="w-4 h-4 text-violet-600" /> Luyện tập{session?.topic_name || title ? `: ${session?.topic_name || title}` : ''}</h2>
            <p className="text-[11px] text-slate-500">Không tính điểm, không ảnh hưởng tiến độ khóa. Kết quả giúp cập nhật lộ trình gợi ý của bạn.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && <p className="text-xs text-rose-600">{error}</p>}
          {loading && !session && !job && <p className="text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Đang chuẩn bị câu hỏi...</p>}
          {!session && job && isJobActive(job) && (
            <div className="space-y-2">
              <p className="text-xs text-slate-600">Ngân hàng đề chưa đủ câu cho nội dung này, AI đang soạn câu luyện tập từ tài liệu của khóa (chỉ soạn một lần, dùng chung cho cả lớp).</p>
              <div className="h-1.5 bg-violet-100 rounded-full overflow-hidden"><div className="h-full bg-violet-500 transition-all" style={{ width: `${Math.max(5, job.progress)}%` }} /></div>
              <p className="text-[11px] text-violet-700 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {jobStatusText(job)} {job.progress}%</p>
            </div>
          )}

          {session && (
            <>
              {completed && (
                <div className="rounded-2xl bg-slate-900 text-white p-4 flex items-center justify-between">
                  <span className="text-sm font-black">Kết quả: {session.correct_count}/{session.questions.length} câu đúng</span>
                  <span className="text-2xl font-black">{session.score}<span className="text-sm font-bold text-slate-300">/10</span></span>
                </div>
              )}
              <ol className="space-y-4">
                {session.questions.map((question, index) => (
                  <li key={question.id} className={`rounded-2xl border p-4 space-y-3 ${completed ? (question.correct ? 'border-emerald-200 bg-emerald-50/30' : 'border-rose-200 bg-rose-50/30') : 'border-slate-200'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 whitespace-pre-line">{index + 1}. {question.content}</p>
                      {completed && (question.correct ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <XCircle className="w-5 h-5 text-rose-600 shrink-0" />)}
                    </div>
                    <QuestionResponseInput
                      question={question}
                      value={completed ? (question as any).answer : answers[question.id]}
                      onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
                      disabled={completed}
                    />
                    <p className="text-[10px] text-slate-400">{question.origin === 'AI' ? 'Câu hỏi do AI tạo để luyện tập' : 'Câu hỏi từ ngân hàng đề của giảng viên'}</p>
                    {completed && (
                      <div className="text-xs space-y-1">
                        {!question.correct && <p className="text-emerald-700 font-bold">Đáp án đúng: {question.correct_answer}</p>}
                        {question.explanation && <p className="text-slate-600">{question.explanation}</p>}
                        {question.source?.title && <p className="text-[10px] text-slate-400">Nguồn: {question.source.title}{question.source.page ? `, trang ${question.source.page}` : ''}</p>}
                        {session.reported.includes(question.id) ? (
                          <p className="text-[11px] text-amber-700">Đã báo câu này cho giảng viên.</p>
                        ) : reporting?.id === question.id ? (
                          <div className="flex gap-2 pt-1">
                            <input value={reporting.reason} onChange={(event) => setReporting({ id: question.id, reason: event.target.value })} placeholder="Câu này sai ở đâu? (đáp án, nội dung...)" className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs" />
                            <button type="button" onClick={() => void sendReport()} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold">Gửi</button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setReporting({ id: question.id, reason: '' })} className="text-[11px] font-bold text-slate-500 hover:text-amber-700 inline-flex items-center gap-1"><Flag className="w-3 h-3" /> Báo câu sai</button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">{session && !completed ? `Đã trả lời ${answeredCount}/${session.questions.length}` : ''}</span>
          {session && !completed && (
            <button type="button" onClick={() => void submit()} disabled={submitting || answeredCount === 0} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Nộp và xem kết quả
            </button>
          )}
          {completed && (
            <button type="button" onClick={() => void start()} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4" /> Luyện lượt khác
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
