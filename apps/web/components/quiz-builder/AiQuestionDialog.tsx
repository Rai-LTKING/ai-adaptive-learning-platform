'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import { isJobActive, jobStatusText } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';
import { btnPrimary, btnSecondary } from './ui';

const TYPES = [
  { value: 'SINGLE_CHOICE', label: 'Một lựa chọn' },
  { value: 'MULTIPLE_CHOICE', label: 'Nhiều lựa chọn' },
  { value: 'TRUE_FALSE', label: 'Đúng / Sai' },
  { value: 'SHORT_ANSWER', label: 'Trả lời ngắn' },
  { value: 'FILL_BLANK', label: 'Điền khuyết' },
];
const BLOOMS = [
  { value: 'REMEMBER', label: 'Nhớ' }, { value: 'UNDERSTAND', label: 'Hiểu' }, { value: 'APPLY', label: 'Vận dụng' },
  { value: 'ANALYZE', label: 'Phân tích' }, { value: 'EVALUATE', label: 'Đánh giá' }, { value: 'CREATE', label: 'Sáng tạo' },
];
const DIFFICULTY_LABEL: Record<string, string> = { EASY: 'Dễ', MEDIUM: 'Trung bình', HARD: 'Khó' };

interface GeneratedQuestion {
  type: string;
  content: string;
  options: Array<{ id: string; text: string }>;
  answer_key: Record<string, any>;
  explanation: string;
  difficulty: string;
  bloom_level: string;
  points: number;
  ai_source?: { title?: string; page?: number | null; snippet?: string } | null;
}

interface QuizDraftContent {
  questions: GeneratedQuestion[];
  rejected: Array<{ content: string; reason: string }>;
  requested: number;
  notes: string[];
  inserted: number[];
}

function correctText(question: GeneratedQuestion): string | null {
  const key = question.answer_key || {};
  if (question.type === 'TRUE_FALSE') return key.value === 'true' ? 'Đúng' : 'Sai';
  if (question.type === 'SHORT_ANSWER') return (key.acceptedAnswers || []).join(' / ');
  if (question.type === 'FILL_BLANK') return (key.blanks?.[0]?.acceptedAnswers || []).join(' / ');
  return null;
}

/**
 * Hộp thoại "Tạo câu hỏi bằng AI" của QuizBuilder: chọn nguồn (bài / chủ đề) và cấu trúc đề, hoặc theo ma trận đề;
 * xem câu AI soạn (đáp án, giải thích, đoạn nguồn), câu bị loại kèm lý do, rồi chọn câu để thêm vào quiz nháp.
 */
export default function AiQuestionDialog({ open, onClose, courseId, quizId, lessons, topics, defaultLessonId, onInsert }: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  quizId: string | null;
  lessons: Array<{ id: string; title: string }>;
  topics: Array<{ id: string; name: string }>;
  defaultLessonId?: string | null;
  onInsert: (jobId: string, indices: number[]) => Promise<{ created: number; rejected: Array<{ index: number; reason: string }> }>;
}) {
  const { job, setJob, start, starting, error, setError } = useAiJob<QuizDraftContent>();
  const [lessonIds, setLessonIds] = useState<string[]>(defaultLessonId ? [defaultLessonId] : []);
  const [topicId, setTopicId] = useState('');
  const [count, setCount] = useState(5);
  const [types, setTypes] = useState<string[]>(['SINGLE_CHOICE']);
  const [autoDifficulty, setAutoDifficulty] = useState(true);
  const [difficulty, setDifficulty] = useState({ EASY: 2, MEDIUM: 2, HARD: 1 });
  const [blooms, setBlooms] = useState<string[]>([]);
  const [useBlueprint, setUseBlueprint] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [inserting, setInserting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);

  useEffect(() => {
    if (defaultLessonId) setLessonIds((current) => (current.length ? current : [defaultLessonId]));
  }, [defaultLessonId]);

  const content = job && (job.status === 'READY' || job.status === 'APPROVED') ? job.content : null;
  const inserted = useMemo(() => new Set(content?.inserted || []), [content]);
  useEffect(() => {
    if (content) setSelected(content.questions.map((_, index) => index).filter((index) => !(content.inserted || []).includes(index)));
  }, [content]);

  if (!open) return null;
  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : list.concat(value));
  const difficultySum = difficulty.EASY + difficulty.MEDIUM + difficulty.HARD;
  const formIssue = !quizId
    ? 'Lưu quiz (nhập tiêu đề) trước khi tạo câu hỏi bằng AI.'
    : !useBlueprint && !lessonIds.length && !topicId
      ? 'Chọn ít nhất một bài học hoặc chủ đề làm nguồn.'
      : !useBlueprint && !types.length
        ? 'Chọn ít nhất một loại câu hỏi.'
        : !useBlueprint && !autoDifficulty && difficultySum !== count
          ? `Tổng số câu theo độ khó (${difficultySum}) phải bằng số câu (${count}).`
          : null;

  const generate = async (force: boolean) => {
    setMessage(null);
    await start({
      kind: 'QUIZ_DRAFT',
      course_id: courseId,
      quiz_id: quizId || undefined,
      force,
      params: {
        lesson_ids: lessonIds,
        topic_id: topicId || null,
        count,
        types,
        difficulty: autoDifficulty ? null : difficulty,
        bloom_levels: blooms,
        use_blueprint: useBlueprint,
      },
    });
  };

  const insert = async () => {
    if (!job || !selected.length) return;
    setInserting(true);
    setMessage(null);
    try {
      const result = await onInsert(job.id, selected);
      const nextInserted = Array.from(new Set((content?.inserted || []).concat(selected)));
      setJob({ ...job, status: 'APPROVED', content: content ? { ...content, inserted: nextInserted } : content });
      setMessage(`Đã thêm ${result.created} câu vào quiz${result.rejected.length ? `, ${result.rejected.length} câu bị lms-api từ chối` : ''}. Hãy kiểm tra lại trước khi công bố.`);
    } catch (err: any) {
      setError(err.message || 'Không thêm được câu hỏi.');
    } finally {
      setInserting(false);
    }
  };

  const running = isJobActive(job);
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-label="Tạo câu hỏi bằng AI">
      <div className="bg-white w-full sm:max-w-4xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><Sparkles className="w-4 h-4 text-violet-600" /> Tạo câu hỏi bằng AI</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!content && (
            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 md:col-span-2">
                <input type="checkbox" checked={useBlueprint} onChange={(event) => setUseBlueprint(event.target.checked)} className="rounded text-violet-600" />
                Theo ma trận đề của quiz (AI soạn bù các dòng còn thiếu câu: chủ đề, độ khó, Bloom, loại câu, điểm)
              </label>
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-700">Bài học nguồn (tối đa 5)</p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1">
                  {lessons.map((lesson) => (
                    <label key={lesson.id} className="flex items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={lessonIds.includes(lesson.id)} disabled={!lessonIds.includes(lesson.id) && lessonIds.length >= 5}
                        onChange={() => setLessonIds((current) => toggle(current, lesson.id))} className="rounded text-violet-600" />
                      <span className="truncate">{lesson.title}</span>
                    </label>
                  ))}
                  {lessons.length === 0 && <p className="text-[11px] text-slate-400">Khóa chưa có bài học.</p>}
                </div>
              </div>
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-700">Chủ đề (tùy chọn)
                  <select value={topicId} onChange={(event) => setTopicId(event.target.value)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
                    <option value="">— Không chọn —</option>
                    {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
                  </select>
                </label>
                {!useBlueprint && (
                  <label className="block text-xs font-bold text-slate-700">Số câu
                    <input type="number" min={1} max={20} value={count} onChange={(event) => setCount(Math.max(1, Math.min(20, Number(event.target.value) || 1)))}
                      className="mt-1 w-24 px-3 py-2 rounded-xl border border-slate-200 text-xs" />
                  </label>
                )}
              </div>
              {!useBlueprint && (
                <>
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-700">Loại câu</p>
                    <div className="flex flex-wrap gap-1.5">
                      {TYPES.map((type) => (
                        <button key={type.value} type="button" onClick={() => setTypes((current) => toggle(current, type.value))}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${types.includes(type.value) ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
                          {type.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs font-bold text-slate-700 pt-2">Mức Bloom (để trống = AI tự phân bổ)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {BLOOMS.map((bloom) => (
                        <button key={bloom.value} type="button" onClick={() => setBlooms((current) => toggle(current, bloom.value))}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${blooms.includes(bloom.value) ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
                          {bloom.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                      <input type="checkbox" checked={autoDifficulty} onChange={(event) => setAutoDifficulty(event.target.checked)} className="rounded text-violet-600" />
                      Tự phân bổ độ khó (30% dễ · 50% trung bình · 20% khó)
                    </label>
                    {!autoDifficulty && (
                      <div className="flex gap-2">
                        {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => (
                          <label key={level} className="text-[11px] font-bold text-slate-600">{DIFFICULTY_LABEL[level]}
                            <input type="number" min={0} max={20} value={difficulty[level]} onChange={(event) => setDifficulty((current) => ({ ...current, [level]: Math.max(0, Number(event.target.value) || 0) }))}
                              className="mt-1 w-16 block px-2 py-1.5 rounded-lg border border-slate-200 text-xs" />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {formIssue && !content && <p className="text-[11px] text-amber-700">{formIssue}</p>}
          {error && <p className="text-xs text-rose-600">{error}</p>}
          {job?.status === 'FAILED' && <p className="text-xs text-rose-600">{job.error}</p>}
          {running && job && (
            <div className="space-y-1">
              <div className="h-1.5 bg-violet-100 rounded-full overflow-hidden"><div className="h-full bg-violet-500 transition-all" style={{ width: `${Math.max(5, job.progress)}%` }} /></div>
              <p className="text-[11px] text-violet-700 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {jobStatusText(job)} {job.progress}%</p>
            </div>
          )}

          {content && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                AI soạn <strong>{content.questions.length}/{content.requested}</strong> câu hợp lệ{content.rejected.length ? `, loại ${content.rejected.length} câu không đạt kiểm tra` : ''}. Chọn câu muốn thêm; câu được thêm vào quiz nháp với nhãn “AI”, bạn vẫn sửa được và tự bấm công bố.
              </p>
              {content.notes?.map((note) => <p key={note} className="text-[11px] text-amber-700">{note}</p>)}
              <ol className="space-y-2">
                {content.questions.map((question, index) => {
                  const done = inserted.has(index);
                  const checked = selected.includes(index);
                  const answer = correctText(question);
                  return (
                    <li key={index} className={`rounded-2xl border p-3 ${done ? 'border-emerald-200 bg-emerald-50/40' : checked ? 'border-violet-300 bg-violet-50/40' : 'border-slate-200'}`}>
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input type="checkbox" disabled={done} checked={done || checked} onChange={() => setSelected((current) => (current.includes(index) ? current.filter((i) => i !== index) : current.concat(index)))} className="mt-0.5 rounded text-violet-600" />
                        <span className="min-w-0 flex-1 space-y-1.5">
                          <span className="flex flex-wrap gap-1 text-[10px] font-bold">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{TYPES.find((t) => t.value === question.type)?.label}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{DIFFICULTY_LABEL[question.difficulty] || question.difficulty}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{BLOOMS.find((b) => b.value === question.bloom_level)?.label}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{question.points}đ</span>
                            {done && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">Đã thêm</span>}
                          </span>
                          <span className="block text-xs font-semibold text-slate-900 whitespace-pre-line">{index + 1}. {question.content}</span>
                          {question.options?.length > 0 && (
                            <span className="grid gap-1 sm:grid-cols-2">
                              {question.options.map((option) => {
                                const correct = question.answer_key?.optionId === option.id || (question.answer_key?.optionIds || []).includes(option.id);
                                return <span key={option.id} className={`text-[11px] px-2 py-1 rounded-lg ${correct ? 'bg-emerald-100 text-emerald-800 font-bold' : 'bg-slate-50 text-slate-600'}`}>{option.id}. {option.text} {correct && <Check className="inline w-3 h-3" />}</span>;
                              })}
                            </span>
                          )}
                          {answer && <span className="block text-[11px] text-emerald-700 font-bold">Đáp án: {answer}</span>}
                          <span className="block text-[11px] text-slate-500">Giải thích: {question.explanation}</span>
                          {question.ai_source && (
                            <span className="block text-[10px] text-slate-400">Nguồn: {question.ai_source.title}{question.ai_source.page ? `, trang ${question.ai_source.page}` : ''} — “{question.ai_source.snippet?.slice(0, 140)}…”</span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ol>
              {content.rejected.length > 0 && (
                <div className="rounded-2xl border border-slate-200 p-3">
                  <button type="button" onClick={() => setShowRejected((value) => !value)} className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showRejected ? 'rotate-180' : ''}`} /> {content.rejected.length} câu bị loại và lý do
                  </button>
                  {showRejected && (
                    <ul className="mt-2 space-y-1">
                      {content.rejected.map((item, index) => <li key={index} className="text-[11px] text-slate-500"><span className="text-rose-600 font-bold">{item.reason}</span> — {item.content}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
          {message && <p className="text-xs text-emerald-700 font-semibold">{message}</p>}
        </div>

        <div className="px-5 py-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
          {content ? (
            <>
              <button type="button" onClick={() => { setJob(null); setMessage(null); }} className={btnSecondary}><RotateCcw className="w-4 h-4" /> Đổi yêu cầu</button>
              <button type="button" onClick={() => void generate(true)} disabled={starting} className={btnSecondary}><Sparkles className="w-4 h-4" /> Tạo bộ khác</button>
              <button type="button" onClick={() => void insert()} disabled={inserting || !selected.length} className={btnPrimary}>
                {inserting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Thêm {selected.length} câu vào quiz
              </button>
            </>
          ) : (
            <button type="button" onClick={() => void generate(false)} disabled={Boolean(formIssue) || running || starting} className={btnPrimary}>
              {running || starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Tạo câu hỏi
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
