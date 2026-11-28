'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Database, Loader2, RefreshCw } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';
import { notify } from '../../lib/notify';

type ReindexState = {
  running: boolean;
  total: number;
  done: number;
  processed: number;
  skipped: number;
  failed: number;
  chunks: number;
  finished_at: string | null;
  errors: string[];
  indexed: { chunks: number; courses: number };
};

/** Kho tài liệu của AI Tutor / tìm kiếm: số đoạn đã lập chỉ mục và nút lập chỉ mục lại toàn bộ (chạy nền). */
export default function AiReindexCard() {
  const [state, setState] = useState<ReindexState | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await fetchAi<ReindexState>('/admin/reindex'));
    } catch {
      setState(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Đang chạy: cập nhật tiến độ mỗi 3 giây.
  useEffect(() => {
    if (!state?.running) return;
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [state?.running, load]);

  const start = async () => {
    setStarting(true);
    try {
      await fetchAi('/admin/reindex', { method: 'POST' });
      notify.success('Đã bắt đầu lập chỉ mục lại.');
      await load();
    } catch (err: any) {
      notify.error(err?.message || 'Không bắt đầu được, thử lại sau.');
    } finally {
      setStarting(false);
    }
  };

  const percent = state?.running && state.total ? Math.round((state.done / state.total) * 100) : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center gap-3" aria-label="Kho tài liệu cho AI">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <span className="w-9 h-9 shrink-0 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center"><Database className="w-4 h-4" /></span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">Kho tài liệu cho AI</p>
          {state ? (
            <p className="text-xs text-slate-500">
              {state.running
                ? `Đang lập chỉ mục ${state.done}/${state.total}${percent !== null ? ` (${percent}%)` : ''}…`
                : `${state.indexed.chunks} đoạn từ ${state.indexed.courses} khóa học.`}
              {!state.running && state.finished_at && ` Lần gần nhất: ${state.processed} xử lý, ${state.skipped} bỏ qua, ${state.failed} lỗi.`}
            </p>
          ) : (
            <p className="text-xs text-slate-500">Đang tải…</p>
          )}
          {!state?.running && state?.errors?.length ? <p className="text-xs text-rose-600 truncate" title={state.errors.join('\n')}>{state.errors[0]}</p> : null}
        </div>
      </div>
      <button
        type="button"
        onClick={start}
        disabled={starting || !state || state.running}
        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold disabled:opacity-50"
      >
        {starting || state?.running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
        {state?.running ? 'Đang chạy…' : 'Lập chỉ mục lại'}
      </button>
    </section>
  );
}
