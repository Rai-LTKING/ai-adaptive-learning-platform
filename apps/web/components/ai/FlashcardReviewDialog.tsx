'use client';

import React, { useEffect, useState } from 'react';
import { Layers, Loader2, RotateCw, X } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';

export interface FlashcardItem {
  id: string;
  course_id: string | null;
  lesson_title: string | null;
  front: string;
  back: string;
  is_ai_generated: boolean;
  repetitions: number;
  interval: number;
  next_review_at: string | null;
  preview: Record<Grade, number>;
}

export interface FlashcardStats {
  total: number;
  due: number;
  due_today: number;
  new: number;
  reviewed_today: number;
}

type Grade = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';
const GRADES: Array<{ grade: Grade; label: string; className: string }> = [
  { grade: 'AGAIN', label: 'Quên', className: 'bg-rose-600 hover:bg-rose-700' },
  { grade: 'HARD', label: 'Khó', className: 'bg-amber-500 hover:bg-amber-600' },
  { grade: 'GOOD', label: 'Nhớ', className: 'bg-emerald-600 hover:bg-emerald-700' },
  { grade: 'EASY', label: 'Dễ', className: 'bg-sky-600 hover:bg-sky-700' },
];

function days(value: number) {
  return value <= 1 ? '1 ngày' : value < 30 ? `${value} ngày` : `${Math.round(value / 30)} tháng`;
}

/** Ôn các thẻ đến hạn của một khóa: lật thẻ, tự đánh giá 4 mức, server tính lần ôn sau theo SM-2. */
export default function FlashcardReviewDialog({ courseId, onClose, onReviewed }: { courseId: string; onClose: () => void; onReviewed?: (stats: FlashcardStats) => void }) {
  const [queue, setQueue] = useState<FlashcardItem[]>([]);
  const [stats, setStats] = useState<FlashcardStats | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAi<{ items: FlashcardItem[]; stats: FlashcardStats }>(`/flashcards?course_id=${courseId}&due=true&limit=100`)
      .then((data) => {
        setQueue(data.items);
        setStats(data.stats);
      })
      .catch((err) => setError(err.message || 'Không tải được thẻ.'))
      .finally(() => setLoading(false));
  }, [courseId]);

  const current = queue[0];
  const rate = async (grade: Grade) => {
    if (!current) return;
    setSaving(true);
    try {
      await fetchAi(`/flashcards/${current.id}/review`, { method: 'POST', body: JSON.stringify({ grade }) });
      setQueue((items) => items.slice(1));
      setReviewed((count) => count + 1);
      setFlipped(false);
      if (stats) {
        const next = { ...stats, due: Math.max(0, stats.due - 1), reviewed_today: stats.reviewed_today + 1 };
        setStats(next);
        onReviewed?.(next);
      }
    } catch (err: any) {
      setError(err.message || 'Không lưu được kết quả ôn.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!current || saving) return;
      if (event.key === ' ') {
        event.preventDefault();
        setFlipped((value) => !value);
      } else if (flipped && ['1', '2', '3', '4'].includes(event.key)) {
        void rate(GRADES[Number(event.key) - 1].grade);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-label="Ôn thẻ ghi nhớ">
      <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><Layers className="w-4 h-4 text-emerald-600" /> Ôn thẻ ghi nhớ</h2>
          <div className="flex items-center gap-3">
            {stats && <span className="text-[11px] text-slate-500">Còn {queue.length} thẻ · đã ôn hôm nay {stats.reviewed_today}</span>}
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && <p className="text-xs text-rose-600">{error}</p>}
          {loading ? (
            <p className="text-xs text-slate-500"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Đang tải thẻ...</p>
          ) : !current ? (
            <div className="text-center py-8 space-y-2">
              <p className="text-sm font-black text-slate-900">{reviewed ? `Xong! Bạn đã ôn ${reviewed} thẻ.` : 'Không có thẻ nào đến hạn.'}</p>
              <p className="text-xs text-slate-500">{stats?.total ? 'Thẻ sẽ quay lại đúng lúc bạn sắp quên (thuật toán SM-2).' : 'Mở một bài học và bấm “Thêm vào bộ ôn” ở phần Thẻ ghi nhớ để bắt đầu.'}</p>
            </div>
          ) : (
            <>
              <button type="button" onClick={() => setFlipped((value) => !value)} className="w-full min-h-[220px] rounded-3xl border-2 border-slate-200 hover:border-emerald-300 bg-gradient-to-br from-white to-slate-50 p-6 text-center flex flex-col items-center justify-center gap-3 transition-colors">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{flipped ? 'Mặt sau' : 'Mặt trước'}{current.lesson_title ? ` · ${current.lesson_title}` : ''}</span>
                <span className={`whitespace-pre-line ${flipped ? 'text-sm text-slate-700' : 'text-lg font-black text-slate-900'}`}>{flipped ? current.back : current.front}</span>
                {!flipped && <span className="text-[11px] text-slate-400 flex items-center gap-1"><RotateCw className="w-3 h-3" /> Bấm (hoặc phím cách) để lật thẻ</span>}
              </button>
              {flipped ? (
                <div className="grid grid-cols-4 gap-2">
                  {GRADES.map((item, index) => (
                    <button key={item.grade} type="button" disabled={saving} onClick={() => void rate(item.grade)} className={`${item.className} text-white rounded-2xl py-2.5 text-xs font-bold disabled:opacity-50`}>
                      {item.label}
                      <span className="block text-[10px] font-medium opacity-90">{days(current.preview[item.grade])} · phím {index + 1}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-center text-[11px] text-slate-500">Tự nhớ lại câu trả lời trước khi lật thẻ.</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
