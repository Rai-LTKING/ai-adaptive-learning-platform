'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';
import { isJobActive, jobStatusText, type AiJob } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';

interface SummaryContent {
  summary: string;
  key_terms?: Array<{ term: string; definition: string }>;
  sources?: string[];
  truncated?: boolean;
}

interface SummaryStatus {
  summary_source: 'AI' | 'MANUAL' | null;
  stale: boolean;
  has_source: boolean;
  latest: AiJob<SummaryContent> | null;
}

const LENGTHS = [
  { value: 'short', label: 'Ngắn' },
  { value: 'medium', label: 'Vừa' },
  { value: 'long', label: 'Chi tiết' },
];

/**
 * "Tạo tóm tắt bằng AI" trong LessonModal: tạo bản nháp (tiến độ realtime), giảng viên sửa rồi Duyệt thì
 * ai-service ghi vào Lessons.summary. AI không bao giờ tự ghi đè tóm tắt.
 */
export default function AiSummaryAssistant({ lessonId, onApplied }: { lessonId?: string | null; onApplied: (summary: string) => void }) {
  const { job, setJob, start, starting, error, setError } = useAiJob<SummaryContent>();
  const [status, setStatus] = useState<SummaryStatus | null>(null);
  const [length, setLength] = useState('medium');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState<'approve' | 'reject' | null>(null);
  const [forceNext, setForceNext] = useState(false);

  useEffect(() => {
    if (!lessonId) return;
    fetchAi<SummaryStatus>(`/lessons/${lessonId}/summary-status`)
      .then((data) => {
        setStatus(data);
        if (data.latest && (isJobActive(data.latest) || data.latest.status === 'READY' || data.latest.status === 'FAILED')) setJob(data.latest);
      })
      .catch(() => setStatus(null));
  }, [lessonId, setJob]);

  useEffect(() => {
    if (job?.status === 'READY' && job.content?.summary) setDraft(job.content.summary);
  }, [job?.id, job?.status, job?.content?.summary]);

  if (!lessonId) {
    return <p className="text-[11px] text-slate-400">Lưu bài học trước, sau đó có thể tạo tóm tắt bằng AI từ nội dung bài và tài liệu đính kèm.</p>;
  }

  const wantsNew = Boolean(job) || status?.summary_source === 'AI' || forceNext;

  const generate = async () => {
    const result = await start({ kind: 'SUMMARY', lesson_id: lessonId, params: { length }, force: wantsNew });
    if (result?.reused && result.job.status === 'APPROVED') {
      setError('Nội dung bài chưa đổi kể từ lần tóm tắt AI đã duyệt. Bấm "Tạo bản khác" nếu muốn AI viết lại.');
      setJob(null);
      setForceNext(true);
    }
  };

  const approve = async () => {
    if (!job) return;
    setSaving('approve');
    try {
      const data = await fetchAi<{ job: AiJob<SummaryContent> }>(`/jobs/${job.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ content: { ...job.content, summary: draft } }),
      });
      onApplied(data.job.content?.summary ?? draft.trim());
      setStatus((current) => (current ? { ...current, summary_source: 'AI', stale: false } : current));
      setJob(null);
    } catch (err: any) {
      setError(err.message || 'Không duyệt được tóm tắt.');
    } finally {
      setSaving(null);
    }
  };

  const reject = async () => {
    if (!job) return;
    setSaving('reject');
    try {
      await fetchAi(`/jobs/${job.id}/reject`, { method: 'POST' });
      setJob(null);
      setDraft('');
    } catch (err: any) {
      setError(err.message || 'Không bỏ được bản nháp.');
    } finally {
      setSaving(null);
    }
  };

  const running = isJobActive(job);
  return (
    <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-violet-800 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" /> Tóm tắt bằng AI
          <span className="font-normal text-violet-600/80">— dựa trên nội dung đã lưu và tài liệu đính kèm, cần bạn duyệt</span>
        </p>
        <div className="flex items-center gap-1.5">
          <select value={length} onChange={(event) => setLength(event.target.value)} disabled={running} className="px-2 py-1 rounded-lg border border-violet-200 bg-white text-[11px]">
            {LENGTHS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <button
            type="button"
            onClick={() => void generate()}
            disabled={running || starting || status?.has_source === false}
            className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
          >
            {starting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : wantsNew ? <RotateCcw className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
            {wantsNew ? 'Tạo bản khác' : 'Tạo tóm tắt bằng AI'}
          </button>
        </div>
      </div>

      {status?.stale && !job && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Nội dung bài hoặc tài liệu đã thay đổi sau khi duyệt tóm tắt AI. Tóm tắt có thể đã cũ.
        </p>
      )}
      {status?.has_source === false && <p className="text-[11px] text-slate-500">Bài chưa có nội dung hoặc tài liệu đã xử lý để AI đọc.</p>}
      {error && <p className="text-[11px] text-rose-600">{error}</p>}

      {job && running && (
        <div className="space-y-1">
          <div className="h-1.5 bg-violet-100 rounded-full overflow-hidden">
            <div className="h-full bg-violet-500 rounded-full transition-all" style={{ width: `${Math.max(5, job.progress)}%` }} />
          </div>
          <p className="text-[11px] text-violet-700 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {jobStatusText(job)} {job.progress}%</p>
        </div>
      )}
      {job?.status === 'FAILED' && <p className="text-[11px] text-rose-600">{job.error || 'Tạo tóm tắt thất bại.'}</p>}

      {job?.status === 'READY' && (
        <div className="space-y-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={8}
            className="w-full px-3 py-2 rounded-xl border border-violet-200 bg-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-500/20"
          />
          {job.content?.key_terms && job.content.key_terms.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {job.content.key_terms.map((term) => (
                <span key={term.term} title={term.definition} className="px-2 py-0.5 rounded-md bg-white border border-violet-200 text-[10px] text-violet-800">{term.term}</span>
              ))}
            </div>
          )}
          {job.content?.sources && job.content.sources.length > 0 && <p className="text-[10px] text-slate-500">Nguồn: {job.content.sources.join('; ')}</p>}
          {job.content?.truncated && <p className="text-[10px] text-amber-700">Tài liệu rất dài, AI chỉ đọc phần đầu. Hãy kiểm tra kỹ trước khi duyệt.</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => void reject()} disabled={saving !== null} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-600 inline-flex items-center gap-1">
              {saving === 'reject' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />} Bỏ bản nháp
            </button>
            <button type="button" onClick={() => void approve()} disabled={saving !== null || draft.trim().length < 10} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50">
              {saving === 'approve' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Duyệt & dùng làm tóm tắt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
