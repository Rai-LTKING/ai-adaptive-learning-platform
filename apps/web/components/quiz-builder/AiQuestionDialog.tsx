'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, ChevronDown, Grid3x3, Loader2, Minus, Plus, RotateCcw, Settings2, Sparkles, X } from 'lucide-react';
import { isJobActive, jobStatusText } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';
import { btnPrimary, btnSecondary, compactFieldClass } from './ui';
import { useEscapeClose } from '../ui/Overlay';
import { BLOOM_LEVELS, DIFFICULTY_LEVELS, QUESTION_TYPE_GROUPS, QUESTION_TYPE_LABEL } from './taxonomy';

/** Loại AI soạn được từ tài liệu (khớp GENERATABLE_TYPES của ai-service); 4 loại còn lại cần ảnh hoặc là khảo sát. */
const AI_TYPES = new Set([
  'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'YES_NO', 'SHORT_ANSWER', 'FILL_BLANK', 'NUMERIC', 'DROPDOWN',
  'MATCHING', 'ORDERING', 'DRAG_DROP', 'ESSAY', 'CODE', 'FILE_UPLOAD',
]);
const UNSUPPORTED_REASON: Record<string, string> = {
  IMAGE_CHOICE: 'Cần hình ảnh cho từng lựa chọn, AI chưa soạn được.',
  HOTSPOT: 'Cần hình ảnh và vùng đúng, AI chưa soạn được.',
  RATING: 'Câu khảo sát không có đáp án từ tài liệu.',
  LIKERT: 'Câu khảo sát không có đáp án từ tài liệu.',
};
const PRESETS: Array<{ label: string; types: string[] }> = [
  { label: 'Trắc nghiệm nhanh', types: ['SINGLE_CHOICE', 'TRUE_FALSE'] },
  { label: 'Đa dạng', types: ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'FILL_BLANK', 'MATCHING', 'ORDERING'] },
  { label: 'Vận dụng', types: ['NUMERIC', 'DROPDOWN', 'DRAG_DROP', 'SHORT_ANSWER'] },
  { label: 'Tự luận', types: ['ESSAY'] },
];
const CODE_LANGUAGES = [['python', 'Python'], ['java', 'Java'], ['cpp', 'C++'], ['c', 'C'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['csharp', 'C#'], ['go', 'Go'], ['kotlin', 'Kotlin'], ['rust', 'Rust']] as const;
const MAX_COUNT = 30;
const DIFFICULTY_LABEL: Record<string, string> = Object.fromEntries(DIFFICULTY_LEVELS);
const BLOOM_LABEL: Record<string, string> = Object.fromEntries(BLOOM_LEVELS);

interface IdText { id: string; text: string }
interface GeneratedQuestion {
  type: string;
  content: string;
  options: IdText[];
  answer_key: Record<string, any>;
  interaction_config?: Record<string, any>;
  grading_config?: Record<string, any>;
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

/** Ước lượng số câu mỗi loại giống cách ai-service chia (xoay vòng các loại đã chọn). */
function previewSplit(count: number, types: string[]): Array<[string, number]> {
  if (!types.length) return [];
  const split = new Map<string, number>();
  for (let index = 0; index < count; index += 1) {
    const type = types[index % types.length];
    split.set(type, (split.get(type) || 0) + 1);
  }
  return Array.from(split.entries());
}

const chip = (active: boolean, tone: 'violet' | 'slate' = 'violet') =>
  `inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold transition-ui ${
    active ? (tone === 'violet' ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-900 bg-slate-900 text-white') : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
  }`;

function Section({ title, icon: Icon, aside, children }: { title: string; icon?: React.ComponentType<{ className?: string }>; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">{Icon ? <Icon className="h-3.5 w-3.5 text-violet-600" /> : null}{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Đáp án của câu AI soạn, hiển thị theo từng loại câu. */
function AnswerPreview({ question }: { question: GeneratedQuestion }) {
  const key = question.answer_key || {};
  const interaction = question.interaction_config || {};
  const grading = question.grading_config || {};
  const ok = 'text-xs font-bold text-emerald-700';
  switch (question.type) {
    case 'SINGLE_CHOICE':
    case 'MULTIPLE_CHOICE':
      return (
        <span className="grid gap-1 sm:grid-cols-2">
          {question.options.map((option) => {
            const correct = key.optionId === option.id || (key.optionIds || []).includes(option.id);
            return <span key={option.id} className={`text-xs px-2 py-1 rounded-lg ${correct ? 'bg-emerald-100 text-emerald-800 font-bold' : 'bg-slate-50 text-slate-600'}`}>{option.id}. {option.text} {correct && <Check className="inline w-3 h-3" />}</span>;
          })}
        </span>
      );
    case 'TRUE_FALSE':
      return <span className={ok}>Đáp án: {key.value === 'true' ? 'Đúng' : 'Sai'}</span>;
    case 'YES_NO':
      return <span className={ok}>Đáp án: {key.value === 'yes' ? 'Có' : 'Không'}</span>;
    case 'SHORT_ANSWER':
      return <span className={ok}>Đáp án: {(key.acceptedAnswers || []).join(' / ')}</span>;
    case 'NUMERIC':
      return <span className={ok}>Đáp án: {key.value}{key.unit ? ` ${key.unit}` : ''}{grading.absoluteTolerance ? ` (± ${grading.absoluteTolerance})` : ''}</span>;
    case 'FILL_BLANK':
      return (
        <span className="block space-y-0.5">
          {(key.blanks || []).map((blank: any, index: number) => <span key={blank.id} className={`block ${ok}`}>{interaction.blanks?.[index]?.label || `(${index + 1})`} {blank.acceptedAnswers?.join(' / ')}</span>)}
        </span>
      );
    case 'DROPDOWN':
      return (
        <span className="block space-y-0.5">
          {(interaction.blanks || []).map((blank: any) => {
            const right = blank.options?.find((option: IdText) => option.id === key.selections?.[blank.id]);
            return <span key={blank.id} className="block text-xs text-slate-600">{blank.label} {blank.options?.map((option: IdText) => option.text).join(' · ')} → <strong className="text-emerald-700">{right?.text}</strong></span>;
          })}
        </span>
      );
    case 'MATCHING': {
      const rights = new Map<string, string>((interaction.rightItems || []).map((item: IdText) => [item.id, item.text]));
      const lefts = new Map<string, string>((interaction.leftItems || []).map((item: IdText) => [item.id, item.text]));
      return (
        <span className="grid gap-1 sm:grid-cols-2">
          {(key.pairs || []).map((pair: any) => <span key={pair.leftId} className="text-xs rounded-lg bg-emerald-50 px-2 py-1 text-emerald-800">{lefts.get(pair.leftId)} → <strong>{rights.get(pair.rightId)}</strong></span>)}
        </span>
      );
    }
    case 'ORDERING': {
      const items = new Map<string, string>((interaction.items || []).map((item: IdText) => [item.id, item.text]));
      return <span className="block text-xs text-emerald-800">{(key.order || []).map((id: string, index: number) => <span key={id} className="block"><strong>{index + 1}.</strong> {items.get(id)}</span>)}</span>;
    }
    case 'DRAG_DROP': {
      const items = new Map<string, string>((interaction.items || []).map((item: IdText) => [item.id, item.text]));
      return (
        <span className="grid gap-1 sm:grid-cols-2">
          {(interaction.zones || []).map((zone: IdText) => (
            <span key={zone.id} className="text-xs rounded-lg bg-emerald-50 px-2 py-1 text-emerald-800"><strong>{zone.text}:</strong> {(key.placements || []).filter((p: any) => p.zoneId === zone.id).map((p: any) => items.get(p.itemId)).join(', ')}</span>
          ))}
        </span>
      );
    }
    case 'ESSAY':
    case 'FILE_UPLOAD':
      return <span className="block text-xs text-slate-600"><strong className="text-slate-700">Tiêu chí chấm:</strong> {(grading.rubric || []).join(' · ')}</span>;
    case 'CODE':
      return (
        <span className="block text-xs text-slate-600">
          <strong className="text-slate-700">{(interaction.languages || []).join(', ')}</strong> · {(grading.testCases || []).length} test case
          {grading.testCases?.[0] ? <span className="mt-1 block font-mono text-xs text-slate-500">stdin: {grading.testCases[0].stdin || '∅'} → {grading.testCases[0].expectedOutput}</span> : null}
        </span>
      );
    default:
      return null;
  }
}

/**
 * Hộp thoại "Tạo câu hỏi bằng AI" của QuizBuilder: chọn nguồn (bài / chủ đề hoặc bù theo ma trận đề), số câu, điểm,
 * 14 loại câu AI soạn được, độ khó / Bloom và tùy chọn nâng cao; xem câu AI soạn (đáp án theo từng loại, giải thích,
 * đoạn nguồn), câu bị loại kèm lý do, rồi chọn câu để thêm vào quiz nháp.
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
  useEscapeClose(open, onClose);
  const { job, setJob, start, starting, error, setError } = useAiJob<QuizDraftContent>();
  const [useBlueprint, setUseBlueprint] = useState(false);
  const [lessonIds, setLessonIds] = useState<string[]>(defaultLessonId ? [defaultLessonId] : []);
  const [topicId, setTopicId] = useState('');
  const [count, setCount] = useState(6);
  const [points, setPoints] = useState(1);
  const [types, setTypes] = useState<string[]>(['SINGLE_CHOICE']);
  const [autoDifficulty, setAutoDifficulty] = useState(true);
  const [difficulty, setDifficulty] = useState({ EASY: 2, MEDIUM: 3, HARD: 1 });
  const [blooms, setBlooms] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [language, setLanguage] = useState<'vi' | 'en'>('vi');
  const [optionCount, setOptionCount] = useState(4);
  const [codeLanguage, setCodeLanguage] = useState('python');
  const [instructions, setInstructions] = useState('');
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

  const split = useMemo(() => previewSplit(count, types), [count, types]);
  if (!open) return null;

  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : list.concat(value));
  const difficultySum = difficulty.EASY + difficulty.MEDIUM + difficulty.HARD;
  const formIssue = !quizId
    ? 'Lưu quiz (nhập tiêu đề) trước khi tạo câu hỏi bằng AI.'
    : !useBlueprint && !lessonIds.length && !topicId
      ? 'Chọn ít nhất một bài học hoặc chủ đề làm nguồn.'
      : !types.length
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
        points,
        language,
        option_count: optionCount,
        code_language: codeLanguage,
        instructions: instructions.trim(),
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
  const setCountClamped = (value: number) => setCount(Math.max(1, Math.min(MAX_COUNT, Math.round(value) || 1)));
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="ai-question-title">
      <div className="bg-slate-50 w-full sm:max-w-5xl max-h-[94vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-pop">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/80 bg-white">
          <div className="min-w-0">
            <h2 id="ai-question-title" className="text-sm font-bold text-slate-900 flex items-center gap-2"><Sparkles className="w-4 h-4 text-violet-600" /> Tạo câu hỏi bằng AI</h2>
            <p className="text-xs text-slate-500 truncate">AI soạn từ tài liệu của khóa, mỗi câu kèm đáp án, giải thích và đoạn nguồn. Bạn chọn câu nào mới được thêm vào quiz.</p>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!content && (
            <>
              <div role="radiogroup" aria-label="Cách tạo" className="grid gap-2 sm:grid-cols-2">
                {([
                  [false, BookOpen, 'Theo bài học / chủ đề', 'Tự đặt số câu, loại câu, độ khó.'],
                  [true, Grid3x3, 'Bù theo ma trận đề', 'AI soạn đúng số câu còn thiếu ở từng dòng ma trận.'],
                ] as const).map(([value, Icon, title, hint]) => (
                  <button key={title} type="button" role="radio" aria-checked={useBlueprint === value} onClick={() => setUseBlueprint(value)}
                    className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition-ui ${useBlueprint === value ? 'border-violet-400 bg-violet-50 ring-1 ring-violet-200' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${useBlueprint === value ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-500'}`}><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0"><span className="block text-xs font-bold text-slate-900">{title}</span><span className="block text-xs text-slate-500">{hint}</span></span>
                  </button>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Section title="Nguồn nội dung" icon={BookOpen} aside={<span className="text-xs text-slate-500 tabular-nums">{lessonIds.length}/5 bài</span>}>
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 p-1.5 space-y-0.5">
                    {lessons.map((lesson) => {
                      const checked = lessonIds.includes(lesson.id);
                      return (
                        <label key={lesson.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs cursor-pointer ${checked ? 'bg-violet-50 text-violet-900 font-semibold' : 'text-slate-700 hover:bg-slate-50'}`}>
                          <input type="checkbox" checked={checked} disabled={!checked && lessonIds.length >= 5}
                            onChange={() => setLessonIds((current) => toggle(current, lesson.id))} className="rounded text-violet-600" />
                          <span className="truncate">{lesson.title}</span>
                        </label>
                      );
                    })}
                    {lessons.length === 0 && <p className="px-2 py-1.5 text-xs text-slate-500">Khóa chưa có bài học.</p>}
                  </div>
                  <label className="block text-xs font-bold text-slate-700">Chủ đề <span className="font-normal text-slate-500">(tùy chọn, AI tìm thêm tài liệu theo chủ đề)</span>
                    <select value={topicId} onChange={(event) => setTopicId(event.target.value)} className={`${compactFieldClass} mt-1`}>
                      <option value="">— Không chọn —</option>
                      {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
                    </select>
                  </label>
                </Section>

                {useBlueprint ? (
                  <Section title="Theo ma trận đề" icon={Grid3x3}>
                    <p className="text-xs text-slate-600 leading-relaxed">AI đọc ma trận đã lưu, trừ đi số câu quiz đang có ở mỗi dòng rồi soạn phần còn thiếu (tối đa {MAX_COUNT} câu mỗi lượt), đúng chủ đề, mức Bloom, độ khó, loại câu và điểm của dòng.</p>
                    <p className="text-xs text-slate-500">Dòng không quy định loại câu sẽ dùng các loại bạn chọn bên dưới.</p>
                  </Section>
                ) : (
                  <Section title="Số lượng & mức độ" icon={Settings2}>
                    <div className="flex flex-wrap items-end gap-4">
                      <div>
                        <p className="text-xs font-bold text-slate-700 mb-1">Số câu</p>
                        <div className="flex h-9 items-center rounded-xl border border-slate-200 bg-white">
                          <button type="button" aria-label="Bớt một câu" onClick={() => setCountClamped(count - 1)} className="grid h-full w-8 place-items-center text-slate-600 hover:bg-slate-50 rounded-l-xl"><Minus className="h-3.5 w-3.5" /></button>
                          <input aria-label="Số câu" type="number" min={1} max={MAX_COUNT} value={count} onChange={(event) => setCountClamped(Number(event.target.value))} className="h-full w-12 border-x border-slate-200 text-center text-xs font-bold tabular-nums focus:outline-none" />
                          <button type="button" aria-label="Thêm một câu" onClick={() => setCountClamped(count + 1)} className="grid h-full w-8 place-items-center text-slate-600 hover:bg-slate-50 rounded-r-xl"><Plus className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                      <label className="text-xs font-bold text-slate-700">Điểm mỗi câu
                        <input type="number" min={0.25} max={100} step={0.25} value={points} onChange={(event) => setPoints(Math.max(0.25, Math.min(100, Number(event.target.value) || 1)))} className={`${compactFieldClass} mt-1 h-9 w-24 tabular-nums`} />
                      </label>
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <p className="text-xs font-bold text-slate-700">Độ khó</p>
                        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold">
                          <button type="button" onClick={() => setAutoDifficulty(true)} className={`rounded-md px-2 py-0.5 ${autoDifficulty ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>Tự động 30·50·20%</button>
                          <button type="button" onClick={() => setAutoDifficulty(false)} className={`rounded-md px-2 py-0.5 ${!autoDifficulty ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>Tùy chỉnh</button>
                        </div>
                      </div>
                      {!autoDifficulty && (
                        <div className="flex flex-wrap items-center gap-2">
                          {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => (
                            <label key={level} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">{DIFFICULTY_LABEL[level]}
                              <input type="number" min={0} max={MAX_COUNT} value={difficulty[level]} onChange={(event) => setDifficulty((current) => ({ ...current, [level]: Math.max(0, Number(event.target.value) || 0) }))}
                                className="h-8 w-14 rounded-lg border border-slate-200 px-2 text-xs tabular-nums" />
                            </label>
                          ))}
                          <span className={`text-xs font-bold tabular-nums ${difficultySum === count ? 'text-emerald-600' : 'text-amber-600'}`}>{difficultySum}/{count}</span>
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-700 mb-1.5">Mức Bloom <span className="font-normal text-slate-500">(không chọn = AI tự phân bổ)</span></p>
                      <div className="flex flex-wrap gap-1.5">
                        {BLOOM_LEVELS.map(([value, label]) => (
                          <button key={value} type="button" aria-pressed={blooms.includes(value)} onClick={() => setBlooms((current) => toggle(current, value))} className={chip(blooms.includes(value), 'slate')}>{label}</button>
                        ))}
                      </div>
                    </div>
                  </Section>
                )}
              </div>

              <Section
                title={`Loại câu hỏi (${types.length} đã chọn)`}
                icon={Sparkles}
                aside={
                  <div className="flex flex-wrap justify-end gap-1">
                    {PRESETS.map((preset) => (
                      <button key={preset.label} type="button" onClick={() => setTypes(preset.types)} className="rounded-lg px-2 py-0.5 text-xs font-semibold text-violet-700 hover:bg-violet-50">{preset.label}</button>
                    ))}
                  </div>
                }
              >
                <div className="grid gap-3 md:grid-cols-2">
                  {QUESTION_TYPE_GROUPS.map((group) => (
                    <div key={group.label}>
                      <p className="mb-1.5 text-xs font-semibold text-slate-500">{group.label}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {group.types.map((type) => {
                          const supported = AI_TYPES.has(type);
                          const active = types.includes(type);
                          return (
                            <button key={type} type="button" disabled={!supported} aria-pressed={active} title={supported ? undefined : UNSUPPORTED_REASON[type]}
                              onClick={() => setTypes((current) => toggle(current, type))}
                              className={`${chip(active)} disabled:cursor-not-allowed disabled:border-dashed disabled:bg-slate-50 disabled:text-slate-400`}>
                              {active ? <Check className="h-3 w-3" /> : null}{QUESTION_TYPE_LABEL.get(type) || type}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                {!useBlueprint && split.length > 0 && (
                  <p className="rounded-xl bg-violet-50/70 px-3 py-2 text-xs text-violet-900">
                    <strong>Dự kiến:</strong> {split.map(([type, n]) => `${n} ${QUESTION_TYPE_LABEL.get(type) || type}`).join(' · ')}
                  </p>
                )}
              </Section>

              <section className="rounded-2xl border border-slate-200/80 bg-white">
                <button type="button" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((value) => !value)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-xs font-bold text-slate-800">
                  <span className="flex items-center gap-1.5"><Settings2 className="h-3.5 w-3.5 text-violet-600" /> Tùy chọn nâng cao</span>
                  <span className="flex items-center gap-2 font-normal text-slate-500">
                    {language === 'en' ? 'English' : 'Tiếng Việt'} · {optionCount} phương án{instructions.trim() ? ' · có ghi chú' : ''}
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                  </span>
                </button>
                {showAdvanced && (
                  <div className="grid gap-4 border-t border-slate-100 p-4 md:grid-cols-2">
                    <div className="space-y-3">
                      <div>
                        <p className="text-xs font-bold text-slate-700 mb-1.5">Ngôn ngữ đề</p>
                        <div className="flex gap-1.5">
                          {([['vi', 'Tiếng Việt'], ['en', 'English']] as const).map(([value, label]) => (
                            <button key={value} type="button" aria-pressed={language === value} onClick={() => setLanguage(value)} className={chip(language === value, 'slate')}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-700 mb-1.5">Số phương án (câu một / nhiều lựa chọn)</p>
                        <div className="flex gap-1.5">
                          {[3, 4, 5].map((value) => <button key={value} type="button" aria-pressed={optionCount === value} onClick={() => setOptionCount(value)} className={chip(optionCount === value, 'slate')}>{value}</button>)}
                        </div>
                      </div>
                      {types.includes('CODE') && (
                        <label className="block text-xs font-bold text-slate-700">Ngôn ngữ lập trình
                          <select value={codeLanguage} onChange={(event) => setCodeLanguage(event.target.value)} className={`${compactFieldClass} mt-1 w-40`}>
                            {CODE_LANGUAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        </label>
                      )}
                    </div>
                    <label className="block text-xs font-bold text-slate-700">Ghi chú cho AI <span className="font-normal text-slate-500">({instructions.length}/500)</span>
                      <textarea value={instructions} maxLength={500} rows={4} onChange={(event) => setInstructions(event.target.value)}
                        placeholder="VD: tập trung phần chuẩn hóa 3NF, dùng ví dụ quản lý sinh viên, tránh hỏi định nghĩa thuần túy."
                        className={`${compactFieldClass} mt-1 resize-y`} />
                    </label>
                  </div>
                )}
              </section>
            </>
          )}

          {error && <p className="text-xs text-rose-600">{error}</p>}
          {job?.status === 'FAILED' && <p className="text-xs text-rose-600">{job.error}</p>}
          {running && job && (
            <div className="space-y-1 rounded-2xl border border-violet-200 bg-white p-4">
              <div className="h-1.5 bg-violet-100 rounded-full overflow-hidden"><div className="h-full bg-violet-500 transition-bar" style={{ width: `${Math.max(5, job.progress)}%` }} /></div>
              <p className="text-xs text-violet-700 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {jobStatusText(job)} {job.progress}%</p>
            </div>
          )}

          {content && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  <strong>{content.questions.length}/{content.requested}</strong> câu hợp lệ{content.rejected.length ? ` · loại ${content.rejected.length}` : ''}
                </p>
                <div className="flex gap-1 text-xs font-semibold">
                  <button type="button" onClick={() => setSelected(content.questions.map((_, index) => index).filter((index) => !inserted.has(index)))} className="rounded-lg px-2 py-1 text-violet-700 hover:bg-violet-50">Chọn tất cả</button>
                  <button type="button" onClick={() => setSelected([])} className="rounded-lg px-2 py-1 text-slate-600 hover:bg-slate-100">Bỏ chọn</button>
                </div>
              </div>
              {content.notes?.map((note) => <p key={note} className="text-xs text-amber-700">{note}</p>)}
              <ol className="space-y-2">
                {content.questions.map((question, index) => {
                  const done = inserted.has(index);
                  const checked = selected.includes(index);
                  return (
                    <li key={index} className={`rounded-2xl border bg-white p-3 ${done ? 'border-emerald-200 bg-emerald-50/40' : checked ? 'border-violet-300 ring-1 ring-violet-100' : 'border-slate-200'}`}>
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input type="checkbox" disabled={done} checked={done || checked} onChange={() => setSelected((current) => (current.includes(index) ? current.filter((i) => i !== index) : current.concat(index)))} className="mt-0.5 rounded text-violet-600" />
                        <span className="min-w-0 flex-1 space-y-1.5">
                          <span className="flex flex-wrap gap-1 text-xs font-bold">
                            <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700">{QUESTION_TYPE_LABEL.get(question.type) || question.type}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{DIFFICULTY_LABEL[question.difficulty] || question.difficulty}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{BLOOM_LABEL[question.bloom_level] || question.bloom_level}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 tabular-nums">{question.points}đ</span>
                            {done && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">Đã thêm</span>}
                          </span>
                          <span className="block text-xs font-semibold text-slate-900 whitespace-pre-line">{index + 1}. {question.content}</span>
                          <AnswerPreview question={question} />
                          <span className="block text-xs text-slate-500">{question.type === 'ESSAY' || question.type === 'CODE' ? 'Gợi ý' : 'Giải thích'}: {question.explanation}</span>
                          {question.ai_source && (
                            <span className="block text-xs text-slate-500">Nguồn: {question.ai_source.title}{question.ai_source.page ? `, trang ${question.ai_source.page}` : ''} — “{question.ai_source.snippet?.slice(0, 140)}…”</span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ol>
              {content.rejected.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <button type="button" onClick={() => setShowRejected((value) => !value)} className="text-xs font-bold text-slate-600 flex items-center gap-1">
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showRejected ? 'rotate-180' : ''}`} /> {content.rejected.length} câu bị loại và lý do
                  </button>
                  {showRejected && (
                    <ul className="mt-2 space-y-1">
                      {content.rejected.map((item, index) => <li key={index} className="text-xs text-slate-500"><span className="text-rose-600 font-bold">{item.reason}</span> — {item.content}</li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
          {message && <p className="text-xs text-emerald-700 font-semibold">{message}</p>}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200/80 bg-white flex flex-wrap items-center justify-between gap-2">
          <p className={`min-w-0 flex-1 text-xs ${!content && formIssue ? 'text-amber-700' : 'text-slate-500'}`}>
            {content ? `${selected.length} câu đang chọn` : formIssue || (useBlueprint ? 'AI sẽ soạn phần còn thiếu của ma trận.' : `${count} câu · ${types.length} loại · ${points}đ/câu`)}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {content ? (
              <>
                <button type="button" onClick={() => { setJob(null); setMessage(null); }} className={btnSecondary}><RotateCcw className="w-4 h-4" /> Đổi yêu cầu</button>
                <button type="button" onClick={() => void generate(true)} disabled={starting} className={btnSecondary}><Sparkles className="w-4 h-4" /> Tạo bộ khác</button>
                <button type="button" onClick={() => void insert()} disabled={inserting || !selected.length} className={btnPrimary}>
                  {inserting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Thêm {selected.length} câu vào quiz
                </button>
              </>
            ) : (
              <button type="button" onClick={() => void generate(false)} disabled={Boolean(formIssue) || running || starting} className={`${btnPrimary} bg-gradient-to-r from-brand-600 to-violet-600`}>
                {running || starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {useBlueprint ? 'Soạn bù theo ma trận' : `Tạo ${count} câu hỏi`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
