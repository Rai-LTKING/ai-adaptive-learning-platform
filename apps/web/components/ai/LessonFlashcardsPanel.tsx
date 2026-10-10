'use client';

import React, { useEffect, useState } from 'react';
import { EyeOff, Layers, Loader2, Plus, Sparkles } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';
import { isJobActive, jobStatusText, type AiJob } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';
import type { FlashcardStats } from './FlashcardReviewDialog';

interface CardSet {
  cards: Array<{ key: string; front: string; back: string; source?: string | null }>;
}

/**
 * Bộ thẻ ghi nhớ AI của bài (sinh 1 lần, dùng chung cả khóa). Sinh viên bấm "Thêm vào bộ ôn" để copy thẻ vào bộ ôn
 * của mình rồi ôn theo SM-2; giảng viên có thể ẩn bộ thẻ.
 */
export default function LessonFlashcardsPanel({ lessonId, canManage = false, onAdded, onReview }: {
  lessonId: string;
  canManage?: boolean;
  onAdded?: (stats: FlashcardStats) => void;
  onReview?: () => void;
}) {
  const { job, setJob, start, starting, error, setError } = useAiJob<CardSet>();
  const [loaded, setLoaded] = useState(false);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setLoaded(false);
    setJob(null);
    setMessage(null);
    setError(null);
    fetchAi<{ items: AiJob<CardSet>[] }>(`/contents?lesson_id=${lessonId}&kind=FLASHCARD_SET&limit=1`)
      .then((data) => setJob(data.items[0] ?? null))
      .catch(() => setJob(null))
      .finally(() => setLoaded(true));
  }, [lessonId, setJob, setError]);

  const cards = job && (job.status === 'READY' || job.status === 'APPROVED') ? job.content?.cards ?? [] : [];

  const addAll = async () => {
    if (!job) return;
    setAdding(true);
    setMessage(null);
    try {
      const data = await fetchAi<{ added: number; stats: FlashcardStats }>('/flashcards/from-set', { method: 'POST', body: JSON.stringify({ job_id: job.id }) });
      setMessage(data.added ? `Đã thêm ${data.added} thẻ vào bộ ôn. Bạn có ${data.stats.due} thẻ đến hạn.` : 'Các thẻ này đã có trong bộ ôn của bạn.');
      onAdded?.(data.stats);
    } catch (err: any) {
      setError(err.message || 'Không thêm được thẻ.');
    } finally {
      setAdding(false);
    }
  };

  const hide = async () => {
    if (!job) return;
    try {
      const data = await fetchAi<{ job: AiJob<CardSet> }>(`/jobs/${job.id}/reject`, { method: 'POST' });
      setJob(data.job);
    } catch (err: any) {
      setError(err.message || 'Không ẩn được bộ thẻ.');
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <Layers className="w-4 h-4 text-emerald-600" /> Thẻ ghi nhớ
          <span className="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 text-[10px] font-bold">AI tạo</span>
        </h2>
        <div className="flex items-center gap-2">
          {canManage && cards.length > 0 && (
            <button type="button" onClick={() => void hide()} className="text-[11px] font-bold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"><EyeOff className="w-3.5 h-3.5" /> Ẩn bộ thẻ</button>
          )}
          {onReview && <button type="button" onClick={onReview} className="text-[11px] font-bold text-emerald-700 hover:underline">Ôn thẻ đến hạn</button>}
        </div>
      </div>

      {!loaded ? (
        <p className="text-xs text-slate-400"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Đang tải...</p>
      ) : cards.length > 0 ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {cards.slice(0, 9).map((card) => {
              const open = flipped.includes(card.key);
              return (
                <button key={card.key} type="button" onClick={() => setFlipped((keys) => (open ? keys.filter((k) => k !== card.key) : keys.concat(card.key)))}
                  className={`min-h-[84px] rounded-2xl border p-3 text-left text-xs transition-colors ${open ? 'bg-emerald-50 border-emerald-200 text-slate-700' : 'bg-slate-50 border-slate-100 font-bold text-slate-900 hover:border-emerald-200'}`}>
                  {open ? card.back : card.front}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">{cards.length} thẻ{cards.length > 9 ? ' (hiển thị 9)' : ''}. Bấm vào thẻ để lật.</p>
            <button type="button" onClick={() => void addAll()} disabled={adding} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50">
              {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Thêm vào bộ ôn
            </button>
          </div>
        </>
      ) : job?.status === 'REJECTED' ? (
        <p className="text-xs text-slate-500">Giảng viên đã ẩn bộ thẻ AI của bài này.</p>
      ) : isJobActive(job) ? (
        <div className="space-y-1">
          <div className="h-1.5 bg-emerald-100 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.max(5, job!.progress)}%` }} /></div>
          <p className="text-[11px] text-emerald-700 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {jobStatusText(job!)}</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{job?.status === 'FAILED' ? job.error : 'Chưa có bộ thẻ cho bài này. AI sẽ tạo các thẻ hỏi–đáp ngắn từ nội dung bài để bạn ôn theo phương pháp lặp lại ngắt quãng.'}</p>
          <button type="button" onClick={() => void start({ kind: 'FLASHCARD_SET', lesson_id: lessonId })} disabled={starting}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50">
            {starting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} Tạo bộ thẻ
          </button>
        </div>
      )}
      {message && <p className="text-[11px] text-emerald-700 font-semibold">{message}</p>}
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </section>
  );
}
