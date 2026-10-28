'use client';

import React, { useEffect, useState } from 'react';
import { Copy, Loader2 } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { useModal } from '../../lib/modal-context';
import { formatPoints } from './ui';

interface BlueprintSource {
  quiz_id: string;
  quiz_title: string;
  quiz_status: string;
  title: string | null;
  rows: number;
  target_count: number;
  target_points: number;
}

/**
 * Chọn ma trận của một quiz khác trong khóa để chép sang quiz này (thay ma trận hiện tại). Dùng ở editor ma trận và ở
 * hộp thoại AI (chế độ "Bù theo ma trận") để tạo đề mới từ ma trận cũ.
 */
export default function BlueprintSourcePicker({ quizId, onCopied, replacing }: {
  quizId: string;
  onCopied: (data: { blueprint: any; validation: any }) => void | Promise<void>;
  /** Số dòng ma trận hiện có sẽ bị thay (để hỏi lại trước khi chép). */
  replacing?: number;
}) {
  const { showConfirm } = useModal();
  const [sources, setSources] = useState<BlueprintSource[] | null>(null);
  const [copying, setCopying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchApi(`/quizzes/${quizId}/blueprint/sources`)
      .then((response) => { if (active) setSources(response.data.sources || []); })
      .catch((err) => { if (active) { setSources([]); setError(err.message); } });
    return () => { active = false; };
  }, [quizId]);

  const copy = async (source: BlueprintSource) => {
    if (replacing && !(await showConfirm({ title: 'Thay ma trận hiện tại?', message: `${replacing} dòng ma trận của quiz này sẽ được thay bằng ma trận của “${source.quiz_title}”.`, confirmText: 'Dùng ma trận này' }))) return;
    setCopying(source.quiz_id);
    setError(null);
    try {
      const response = await fetchApi(`/quizzes/${quizId}/blueprint/copy`, { method: 'POST', body: JSON.stringify({ source_quiz_id: source.quiz_id }) });
      await onCopied(response.data);
    } catch (err: any) {
      setError(err.message || 'Không chép được ma trận.');
    } finally {
      setCopying(null);
    }
  };

  if (sources === null) return <p className="flex items-center gap-1.5 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tìm ma trận của các quiz khác…</p>;
  return (
    <div className="space-y-1.5">
      {sources.length === 0 ? (
        <p className="text-xs text-slate-500">Khóa này chưa có quiz nào khác lưu ma trận đề.</p>
      ) : (
        <ul className="max-h-56 space-y-1.5 overflow-y-auto">
          {sources.map((source) => (
            <li key={source.quiz_id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-slate-800">{source.quiz_title}</span>
                <span className="block truncate text-xs text-slate-500 tabular-nums">{source.title ? `${source.title} · ` : ''}{source.rows} dòng · {source.target_count} câu · {formatPoints(source.target_points)} điểm</span>
              </span>
              <button type="button" onClick={() => void copy(source)} disabled={copying !== null}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50">
                {copying === source.quiz_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />} Dùng
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
