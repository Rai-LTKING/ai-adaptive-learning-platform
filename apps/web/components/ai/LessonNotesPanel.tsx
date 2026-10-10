'use client';

import React, { useEffect, useState } from 'react';
import { BookMarked, EyeOff, Loader2, NotebookPen, Sparkles } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';
import { isJobActive, jobStatusText, type AiJob } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';

interface NotesContent {
  concepts: Array<{ term: string; definition: string; example?: string | null; source?: string | null }>;
  takeaways: string[];
}

/**
 * Ghi chú học tập do AI tạo cho một bài (khái niệm, định nghĩa, ví dụ). Sinh lần đầu khi có người yêu cầu,
 * sau đó dùng chung cho cả khóa. Giảng viên có thể ẩn bộ ghi chú không phù hợp.
 */
export default function LessonNotesPanel({ lessonId, canManage = false }: { lessonId: string; canManage?: boolean }) {
  const { job, setJob, start, starting, error, setError } = useAiJob<NotesContent>();
  const [loaded, setLoaded] = useState(false);
  const [hiding, setHiding] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setJob(null);
    setError(null);
    fetchAi<{ items: AiJob<NotesContent>[] }>(`/contents?lesson_id=${lessonId}&kind=NOTES&limit=1`)
      .then((data) => setJob(data.items[0] ?? null))
      .catch(() => setJob(null))
      .finally(() => setLoaded(true));
  }, [lessonId, setJob, setError]);

  const hide = async () => {
    if (!job) return;
    setHiding(true);
    try {
      const data = await fetchAi<{ job: AiJob<NotesContent> }>(`/jobs/${job.id}/reject`, { method: 'POST' });
      setJob(data.job);
    } catch (err: any) {
      setError(err.message || 'Không ẩn được ghi chú.');
    } finally {
      setHiding(false);
    }
  };

  const content = job && (job.status === 'READY' || job.status === 'APPROVED') ? job.content : null;
  const hidden = job?.status === 'REJECTED';
  return (
    <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <NotebookPen className="w-4 h-4 text-violet-600" /> Ghi chú học tập
          <span className="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 text-[10px] font-bold">AI tạo</span>
        </h2>
        {canManage && content && (
          <button type="button" onClick={() => void hide()} disabled={hiding} className="text-[11px] font-bold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1">
            {hiding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <EyeOff className="w-3.5 h-3.5" />} Ẩn với sinh viên
          </button>
        )}
      </div>

      {!loaded ? (
        <p className="text-xs text-slate-400"><Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" /> Đang tải...</p>
      ) : content ? (
        <div className="space-y-3">
          <dl className="grid gap-2 sm:grid-cols-2">
            {content.concepts.map((concept) => (
              <div key={concept.term} className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                <dt className="text-xs font-black text-slate-900">{concept.term}</dt>
                <dd className="text-xs text-slate-700 mt-1 leading-relaxed">{concept.definition}</dd>
                {concept.example && <dd className="text-[11px] text-slate-500 mt-1 italic">Ví dụ: {concept.example}</dd>}
                {concept.source && <dd className="text-[10px] text-slate-400 mt-1">Nguồn: {concept.source}</dd>}
              </div>
            ))}
          </dl>
          <div className="p-3 rounded-2xl bg-violet-50/60 border border-violet-100">
            <p className="text-xs font-bold text-violet-900 flex items-center gap-1.5 mb-1"><BookMarked className="w-3.5 h-3.5" /> Cần nhớ</p>
            <ul className="list-disc pl-5 space-y-0.5 text-xs text-slate-700">
              {content.takeaways.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
          <p className="text-[10px] text-slate-400">Ghi chú do AI tóm từ nội dung bài và tài liệu; hãy đối chiếu với bài giảng khi ôn tập.</p>
        </div>
      ) : hidden ? (
        <p className="text-xs text-slate-500">Giảng viên đã ẩn ghi chú AI của bài này.</p>
      ) : isJobActive(job) ? (
        <div className="space-y-1">
          <div className="h-1.5 bg-violet-100 rounded-full overflow-hidden">
            <div className="h-full bg-violet-500 rounded-full transition-all" style={{ width: `${Math.max(5, job!.progress)}%` }} />
          </div>
          <p className="text-[11px] text-violet-700 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {jobStatusText(job!)}</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{job?.status === 'FAILED' ? job.error : 'Chưa có ghi chú cho bài này. AI sẽ tóm các khái niệm chính, định nghĩa và ví dụ.'}</p>
          <button
            type="button"
            onClick={() => void start({ kind: 'NOTES', lesson_id: lessonId })}
            disabled={starting}
            className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
          >
            {starting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} {job?.status === 'FAILED' ? 'Thử lại' : 'Tạo ghi chú'}
          </button>
        </div>
      )}
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </section>
  );
}
