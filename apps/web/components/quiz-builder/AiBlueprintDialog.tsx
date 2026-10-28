'use client';

import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Grid3x3, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { isJobActive, jobStatusText } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';
import { useEscapeClose } from '../ui/Overlay';
import { btnPrimary, btnSecondary, formatPoints } from './ui';
import { BLOOM_LEVELS, DIFFICULTY_LEVELS, QUESTION_TYPE_LABEL } from './taxonomy';

export interface QuestionTag {
  id: string;
  number: number;
  topic_id: string | null;
  learning_outcome_id: string | null;
  bloom_level: string | null;
  difficulty: string | null;
}

interface ProposalTopic { key: string; id: string | null; code?: string | null; name: string; new: boolean }
interface ProposalOutcome { key: string; id: string | null; code: string; description: string; new: boolean }
interface ProposalRow { topic: string | null; outcome: string | null; bloom_level: string | null; difficulty: string | null; question_type: string | null; target_count: number; points_per_question: number }
interface ProposalQuestion { id: string; number: number; type: string; points: number; preview: string; topic: string | null; outcome: string | null; bloom: string | null; difficulty: string | null; changed: string[] }
interface BlueprintProposal {
  title: string;
  group_by: string[];
  topics: ProposalTopic[];
  outcomes: ProposalOutcome[];
  rows: ProposalRow[];
  questions: ProposalQuestion[];
  notes: string[];
}

const DIMENSIONS = [['topic', 'Chủ đề'], ['outcome', 'CLO'], ['bloom', 'Bloom'], ['difficulty', 'Độ khó'], ['type', 'Loại câu']] as const;
const BLOOM_LABEL: Record<string, string> = Object.fromEntries(BLOOM_LEVELS);
const DIFFICULTY_LABEL: Record<string, string> = Object.fromEntries(DIFFICULTY_LEVELS);
const ALL = <span className="text-slate-400">Tất cả</span>;

/**
 * "AI lập ma trận từ đề": ai-service (kind QUIZ_BLUEPRINT) đọc các câu đã lưu của quiz, gắn chủ đề / CLO / Bloom / độ khó
 * cho câu còn thiếu nhãn rồi gom thành dòng ma trận. Áp dụng: lms-api tạo chủ đề / CLO mới và lưu ma trận (thay ma trận
 * cũ); nhãn từng câu được gắn vào câu hỏi trong trình soạn và lưu cùng bản nháp.
 */
export default function AiBlueprintDialog({ open, onClose, quizId, questionCount, existingRows, onApplied }: {
  open: boolean;
  onClose: () => void;
  quizId: string;
  questionCount: number;
  existingRows: number;
  onApplied: (data: { blueprint: any; validation: any; question_tags: QuestionTag[] }, tagQuestions: boolean) => Promise<void>;
}) {
  useEscapeClose(open, onClose);
  const { job, setJob, start, starting, error, setError } = useAiJob<BlueprintProposal>();
  const [groupBy, setGroupBy] = useState<string[]>(['topic', 'bloom', 'difficulty']);
  const [reclassify, setReclassify] = useState(false);
  const [tagQuestions, setTagQuestions] = useState(true);
  const [applying, setApplying] = useState(false);
  const [showQuestions, setShowQuestions] = useState(false);

  const proposal = job && (job.status === 'READY' || job.status === 'APPROVED') ? job.content : null;
  const topicName = useMemo(() => new Map((proposal?.topics || []).map((topic) => [topic.key, topic])), [proposal]);
  const outcomeName = useMemo(() => new Map((proposal?.outcomes || []).map((outcome) => [outcome.key, outcome])), [proposal]);
  if (!open) return null;

  const running = isJobActive(job);
  const changedCount = proposal?.questions.filter((question) => question.changed.length).length || 0;
  const totals = proposal ? {
    count: proposal.rows.reduce((sum, row) => sum + row.target_count, 0),
    points: proposal.rows.reduce((sum, row) => sum + row.target_count * row.points_per_question, 0),
  } : null;

  const analyze = (force: boolean) => start({ kind: 'QUIZ_BLUEPRINT', quiz_id: quizId, force, params: { group_by: groupBy, reclassify } });

  const apply = async () => {
    if (!job) return;
    setApplying(true);
    setError(null);
    try {
      const response = await fetchApi(`/quizzes/${quizId}/ai-blueprint`, { method: 'POST', body: JSON.stringify({ job_id: job.id }) });
      await onApplied(response.data, tagQuestions);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Không áp dụng được ma trận.');
    } finally {
      setApplying(false);
    }
  };

  const topicLabel = (key: string | null) => {
    if (!key) return ALL;
    const topic = topicName.get(key);
    return topic ? <>{topic.code ? `${topic.code} – ` : ''}{topic.name}{topic.new ? <span className="ml-1 rounded bg-amber-100 px-1 text-xs font-bold text-amber-700">mới</span> : null}</> : key;
  };
  const outcomeLabel = (key: string | null) => {
    if (!key) return ALL;
    const outcome = outcomeName.get(key);
    return outcome ? <span title={outcome.description}>{outcome.code}{outcome.new ? <span className="ml-1 rounded bg-amber-100 px-1 text-xs font-bold text-amber-700">mới</span> : null}</span> : key;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="ai-blueprint-title">
      <div className="bg-slate-50 w-full sm:max-w-4xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-pop">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/80 bg-white">
          <div className="min-w-0">
            <h2 id="ai-blueprint-title" className="text-sm font-bold text-slate-900 flex items-center gap-2"><Grid3x3 className="w-4 h-4 text-violet-600" /> AI lập ma trận từ đề hiện có</h2>
            <p className="text-xs text-slate-500">AI đọc {questionCount} câu đã lưu, gắn chủ đề, CLO, mức Bloom, độ khó rồi gom thành ma trận để bạn xem trước.</p>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!proposal && (
            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-4">
              <div>
                <p className="text-xs font-bold text-slate-700 mb-1.5">Gom dòng ma trận theo</p>
                <div className="flex flex-wrap gap-1.5">
                  {DIMENSIONS.map(([value, label]) => {
                    const active = groupBy.includes(value);
                    return (
                      <button key={value} type="button" aria-pressed={active}
                        onClick={() => setGroupBy((current) => (active ? current.filter((item) => item !== value) : current.concat(value)))}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-ui ${active ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>
                        {active ? <Check className="h-3 w-3" /> : null}{label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">Càng nhiều chiều, ma trận càng chi tiết (nhiều dòng hơn). Dòng luôn được tách theo điểm/câu.</p>
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={reclassify} onChange={(event) => setReclassify(event.target.checked)} className="mt-0.5 rounded text-violet-600" />
                <span><strong>Phân loại lại cả câu đã gắn nhãn</strong><span className="block text-slate-500">Mặc định AI chỉ gắn nhãn còn thiếu và giữ nhãn bạn đã đặt.</span></span>
              </label>
            </section>
          )}

          {error && <p className="text-xs text-rose-600">{error}</p>}
          {job?.status === 'FAILED' && <p className="text-xs text-rose-600">{job.error}</p>}
          {running && job && (
            <div className="space-y-1 rounded-2xl border border-violet-200 bg-white p-4">
              <div className="h-1.5 bg-violet-100 rounded-full overflow-hidden"><div className="h-full bg-violet-500 transition-bar" style={{ width: `${Math.max(5, job.progress)}%` }} /></div>
              <p className="text-xs text-violet-700 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {jobStatusText(job)} {job.progress}%</p>
            </div>
          )}

          {proposal && totals && (
            <>
              {proposal.notes.map((note) => <p key={note} className="text-xs text-amber-700">{note}</p>)}
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-bold text-slate-700 tabular-nums">{proposal.rows.length} dòng · {totals.count} câu · {formatPoints(totals.points)} điểm</span>
                {proposal.topics.filter((topic) => topic.new).length > 0 && <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 font-semibold text-amber-800">Chủ đề mới: {proposal.topics.filter((topic) => topic.new).map((topic) => topic.name).join(', ')}</span>}
                {proposal.outcomes.filter((outcome) => outcome.new).length > 0 && <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 font-semibold text-amber-800">CLO mới: {proposal.outcomes.filter((outcome) => outcome.new).map((outcome) => outcome.code).join(', ')}</span>}
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white">
                <table className="w-full min-w-[640px] text-xs">
                  <thead className="bg-slate-50 text-left font-bold text-slate-500">
                    <tr><th className="px-3 py-2">Chủ đề</th><th className="px-3 py-2">CLO</th><th className="px-3 py-2">Bloom</th><th className="px-3 py-2">Độ khó</th><th className="px-3 py-2">Loại câu</th><th className="px-3 py-2 text-right">Số câu</th><th className="px-3 py-2 text-right">Điểm/câu</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {proposal.rows.map((row, index) => (
                      <tr key={index}>
                        <td className="px-3 py-2">{topicLabel(row.topic)}</td>
                        <td className="px-3 py-2">{outcomeLabel(row.outcome)}</td>
                        <td className="px-3 py-2">{row.bloom_level ? BLOOM_LABEL[row.bloom_level] : ALL}</td>
                        <td className="px-3 py-2">{row.difficulty ? DIFFICULTY_LABEL[row.difficulty] : ALL}</td>
                        <td className="px-3 py-2">{row.question_type ? QUESTION_TYPE_LABEL.get(row.question_type) : ALL}</td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{row.target_count}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatPoints(row.points_per_question)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white">
                <button type="button" aria-expanded={showQuestions} onClick={() => setShowQuestions((value) => !value)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-xs font-bold text-slate-700">
                  Nhãn từng câu <span className="flex items-center gap-1 font-normal text-slate-500">{changedCount} câu được AI gắn / đổi nhãn <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showQuestions ? 'rotate-180' : ''}`} /></span>
                </button>
                {showQuestions && (
                  <ol className="divide-y divide-slate-100 border-t border-slate-100">
                    {proposal.questions.map((question) => {
                      const mark = (field: string) => (question.changed.includes(field) ? 'bg-violet-50 text-violet-800 border-violet-200' : 'bg-slate-50 text-slate-600 border-slate-200');
                      return (
                        <li key={question.id} className="px-4 py-2.5 space-y-1">
                          <p className="text-xs text-slate-800"><strong>Câu {question.number}</strong> <span className="text-slate-500">· {QUESTION_TYPE_LABEL.get(question.type) || question.type}</span> — {question.preview}</p>
                          <div className="flex flex-wrap gap-1 text-xs">
                            <span className={`rounded border px-1.5 py-0.5 ${mark('topic')}`}>{topicLabel(question.topic)}</span>
                            <span className={`rounded border px-1.5 py-0.5 ${mark('outcome')}`}>{outcomeLabel(question.outcome)}</span>
                            <span className={`rounded border px-1.5 py-0.5 ${mark('bloom')}`}>{question.bloom ? BLOOM_LABEL[question.bloom] : '—'}</span>
                            <span className={`rounded border px-1.5 py-0.5 ${mark('difficulty')}`}>{question.difficulty ? DIFFICULTY_LABEL[question.difficulty] : '—'}</span>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={tagQuestions} onChange={(event) => setTagQuestions(event.target.checked)} className="mt-0.5 rounded text-violet-600" />
                <span><strong>Gắn nhãn này vào câu hỏi</strong><span className="block text-slate-500">Để phần đối chiếu đề với ma trận khớp đúng. Nhãn được lưu cùng bản nháp quiz.</span></span>
              </label>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200/80 bg-white flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-xs text-slate-500">
            {proposal ? (existingRows ? `Áp dụng sẽ thay ${existingRows} dòng ma trận hiện tại.` : 'Ma trận sẽ được lưu cho quiz này.') : groupBy.length ? `${questionCount} câu sẽ được phân loại.` : 'Chọn ít nhất một chiều để gom dòng.'}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {proposal ? (
              <>
                <button type="button" onClick={() => setJob(null)} className={btnSecondary}><RotateCcw className="w-4 h-4" /> Đổi cách gom</button>
                <button type="button" onClick={() => void apply()} disabled={applying} className={btnPrimary}>
                  {applying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Áp dụng ma trận
                </button>
              </>
            ) : (
              <button type="button" onClick={() => void analyze(false)} disabled={!groupBy.length || running || starting || questionCount === 0} className={`${btnPrimary} bg-gradient-to-r from-brand-600 to-violet-600`}>
                {running || starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Lập ma trận
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
