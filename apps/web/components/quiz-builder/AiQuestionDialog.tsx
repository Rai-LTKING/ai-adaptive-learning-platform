'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Grid3x3, Layers, Loader2, Minus, Plus, RotateCcw, Settings2, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { isJobActive, jobStatusText } from '../../lib/ai-jobs';
import { useAiJob } from '../../lib/use-ai-job';
import { btnPrimary, btnSecondary, compactFieldClass, formatPoints } from './ui';
import { useEscapeClose } from '../ui/Overlay';
import { BLOOM_LEVELS, DIFFICULTY_LEVELS, QUESTION_TYPE_GROUPS, QUESTION_TYPE_LABEL } from './taxonomy';
import BlueprintSourcePicker from './BlueprintSourcePicker';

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
/** Dòng ma trận không quy định loại câu: AI chọn trong các loại khách quan phổ biến. */
const BLUEPRINT_DEFAULT_TYPES = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'FILL_BLANK'];
const CODE_LANGUAGES = [['python', 'Python'], ['java', 'Java'], ['cpp', 'C++'], ['c', 'C'], ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['csharp', 'C#'], ['go', 'Go'], ['kotlin', 'Kotlin'], ['rust', 'Rust']] as const;
const MAX_COUNT = 30;
const DIFFICULTY_LABEL: Record<string, string> = Object.fromEntries(DIFFICULTY_LEVELS);
const BLOOM_LABEL: Record<string, string> = Object.fromEntries(BLOOM_LEVELS);
const TYPE_COLORS = ['bg-violet-500', 'bg-sky-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-indigo-400', 'bg-teal-500', 'bg-orange-400'];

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
  missing_total?: number;
  blueprint?: boolean;
  notes: string[];
  inserted: number[];
}

interface BlueprintRowInfo {
  key: string;
  topic: string | null;
  bloom: string | null;
  difficulty: string | null;
  type: string | null;
  target: number;
  actual: number;
  points: number;
}

/** Chia đều `total` câu cho các loại theo thứ tự (loại đứng trước nhận phần dư). */
function splitEvenly(total: number, types: string[]): Record<string, number> {
  return Object.fromEntries(types.map((type, index) => [type, Math.floor(total / types.length) + (index < total % types.length ? 1 : 0)]));
}

const typeLabel = (type: string) => QUESTION_TYPE_LABEL.get(type) || type;

function Stepper({ label, value, min, max, onChange, compact }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void; compact?: boolean }) {
  const button = `grid place-items-center text-slate-600 hover:bg-slate-50 disabled:opacity-30 disabled:hover:bg-transparent ${compact ? 'h-6 w-6' : 'h-full w-8'}`;
  return (
    <div className={`flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white ${compact ? 'h-6' : 'h-9 rounded-xl'}`}>
      <button type="button" aria-label={`Bớt — ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={button}><Minus className="h-3 w-3" /></button>
      <input aria-label={label} type="number" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))}
        className={`h-full border-x border-slate-200 text-center text-xs font-bold tabular-nums text-slate-900 focus:outline-none ${compact ? 'w-7' : 'w-12'}`} />
      <button type="button" aria-label={`Thêm — ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={button}><Plus className="h-3 w-3" /></button>
    </div>
  );
}

function Step({ index, title, hint, aside, children }: { index: number; title: string; hint?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-violet-600 text-xs font-bold text-white tabular-nums">{index}</span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
          </div>
        </div>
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

/** Thanh tỷ lệ loại câu + chú thích (dùng trong bảng kế hoạch). */
function TypeBar({ parts }: { parts: Array<[string, number]> }) {
  const total = parts.reduce((sum, [, n]) => sum + n, 0);
  if (!total) return null;
  return (
    <div className="space-y-2">
      <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
        {parts.map(([type, n], index) => <span key={type} className={TYPE_COLORS[index % TYPE_COLORS.length]} style={{ width: `${(n / total) * 100}%` }} />)}
      </div>
      <ul className="space-y-1">
        {parts.map(([type, n], index) => (
          <li key={type} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 text-slate-600"><span className={`h-2 w-2 shrink-0 rounded-full ${TYPE_COLORS[index % TYPE_COLORS.length]}`} /><span className="truncate">{typeLabel(type)}</span></span>
            <span className="shrink-0 font-bold text-slate-800 tabular-nums">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Hộp thoại "Tạo câu hỏi bằng AI" của QuizBuilder. Hai cách tạo:
 * - Tự chọn cấu trúc: nguồn tài liệu → tổng số câu và số câu từng loại (14 loại AI soạn được) → độ khó / Bloom → nâng cao.
 * - Theo ma trận đề: dùng ma trận của quiz (hoặc chép từ quiz khác), loại câu / độ khó / Bloom / điểm lấy theo từng dòng.
 * Cột phải là bản kế hoạch tóm tắt những gì AI sẽ soạn. Kết quả: xem đáp án theo từng loại, chọn câu để thêm vào quiz nháp.
 */
export default function AiQuestionDialog({ open, onClose, courseId, quizId, lessons, topics, defaultLessonId, onInsert, initialMode }: {
  open: boolean;
  /** Mở thẳng ở chế độ nào (nút "AI soạn theo ma trận" mở ở chế độ ma trận). */
  initialMode?: 'source' | 'blueprint';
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
  const [total, setTotalState] = useState(6);
  const [typeCounts, setTypeCounts] = useState<Record<string, number>>({ SINGLE_CHOICE: 6 });
  const [points, setPoints] = useState(1);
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
  const [blueprintRows, setBlueprintRows] = useState<BlueprintRowInfo[] | null>(null);
  const [blueprintTitle, setBlueprintTitle] = useState<string | null>(null);
  const [showSources, setShowSources] = useState(false);

  useEffect(() => {
    if (defaultLessonId) setLessonIds((current) => (current.length ? current : [defaultLessonId]));
  }, [defaultLessonId]);
  useEffect(() => {
    if (open && initialMode) setUseBlueprint(initialMode === 'blueprint');
  }, [open, initialMode]);

  // Ma trận đang lưu của quiz, kèm số câu quiz đã có ở từng dòng (để biết AI cần soạn bao nhiêu).
  const loadBlueprint = useCallback(async () => {
    if (!quizId) return;
    setBlueprintRows(null);
    try {
      const response = await fetchApi(`/quizzes/${quizId}/blueprint`);
      const actual = new Map<string, number>((response.data.validation?.rows || []).map((row: any) => [row.rowId, Number(row.actualCount || 0)]));
      setBlueprintTitle(response.data.blueprint?.title || null);
      setBlueprintRows((response.data.blueprint?.rows || []).map((row: any, index: number) => ({
        key: row.id || String(index),
        topic: row.topic ? [row.topic.code, row.topic.name].filter(Boolean).join(' – ') : null,
        bloom: row.bloom_level,
        difficulty: row.difficulty,
        type: row.question_type,
        target: Number(row.target_count || 0),
        actual: actual.get(row.id) || 0,
        points: Number(row.points_per_question || 0),
      })));
    } catch {
      setBlueprintRows([]);
    }
  }, [quizId]);
  useEffect(() => {
    if (open && useBlueprint && !job) void loadBlueprint();
  }, [open, useBlueprint, loadBlueprint, job]);

  const content = job && (job.status === 'READY' || job.status === 'APPROVED') ? job.content : null;
  const inserted = useMemo(() => new Set(content?.inserted || []), [content]);
  useEffect(() => {
    if (content) setSelected(content.questions.map((_, index) => index).filter((index) => !(content.inserted || []).includes(index)));
  }, [content]);

  const types = useMemo(() => Object.keys(typeCounts), [typeCounts]);
  const assigned = useMemo(() => Object.values(typeCounts).reduce((sum, n) => sum + n, 0), [typeCounts]);
  const blueprintPlan = useMemo(() => {
    const rows = blueprintRows || [];
    const missing = rows.reduce((sum, row) => sum + Math.max(0, row.target - row.actual), 0);
    const byType = new Map<string, number>();
    for (const row of rows) {
      const need = Math.max(0, row.target - row.actual);
      if (need) byType.set(row.type || 'AUTO', (byType.get(row.type || 'AUTO') || 0) + need);
    }
    const unsupported = rows.filter((row) => row.type && !AI_TYPES.has(row.type)).reduce((sum, row) => sum + Math.max(0, row.target - row.actual), 0);
    return { missing, byType: Array.from(byType.entries()), unsupported, points: rows.reduce((sum, row) => sum + Math.max(0, row.target - row.actual) * row.points, 0) };
  }, [blueprintRows]);

  if (!open) return null;

  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((item) => item !== value) : list.concat(value));
  const setTotal = (value: number) => {
    const next = Math.max(Math.max(1, types.length), Math.min(MAX_COUNT, Math.round(value) || 1));
    setTotalState(next);
    if (types.length) setTypeCounts(splitEvenly(next, types));
  };
  // Thêm / bỏ loại: chia đều lại tổng số câu cho các loại đang chọn (tổng tự tăng nếu ít hơn số loại).
  const toggleType = (type: string) => {
    const nextTypes = types.includes(type) ? types.filter((item) => item !== type) : types.concat(type);
    const nextTotal = Math.min(MAX_COUNT, Math.max(total, nextTypes.length, 1));
    setTotalState(nextTotal);
    setTypeCounts(nextTypes.length ? splitEvenly(nextTotal, nextTypes) : {});
  };
  const applyPreset = (preset: string[]) => {
    const nextTotal = Math.min(MAX_COUNT, Math.max(total, preset.length));
    setTotalState(nextTotal);
    setTypeCounts(splitEvenly(nextTotal, preset));
  };
  // Số câu một loại không vượt quá phần tổng còn lại.
  const setTypeCount = (type: string, value: number) => setTypeCounts((current) => {
    const others = assigned - (current[type] || 0);
    return { ...current, [type]: Math.max(0, Math.min(total - others, Math.round(value) || 0)) };
  });

  const left = total - assigned;
  const emptyType = types.find((type) => !typeCounts[type]);
  const difficultySum = difficulty.EASY + difficulty.MEDIUM + difficulty.HARD;
  const formIssue = !quizId
    ? 'Lưu quiz (nhập tiêu đề) trước khi tạo câu hỏi bằng AI.'
    : useBlueprint
      ? blueprintRows === null
        ? 'Đang đọc ma trận…'
        : !blueprintRows.length
          ? 'Quiz chưa có ma trận: chọn ma trận của một quiz khác hoặc lập ma trận ở bước Phát hành.'
          : !blueprintPlan.missing
            ? 'Đề đã đủ số câu theo ma trận.'
            : null
      : !lessonIds.length && !topicId
        ? 'Chọn ít nhất một bài học hoặc chủ đề làm nguồn.'
        : !types.length
          ? 'Chọn ít nhất một loại câu hỏi.'
          : left > 0
            ? `Còn ${left} câu chưa chia cho loại nào.`
            : emptyType
              ? `Loại “${typeLabel(emptyType)}” đang 0 câu: tăng số câu hoặc bỏ chọn loại này.`
              : !autoDifficulty && difficultySum !== total
                ? `Tổng số câu theo độ khó (${difficultySum}) phải bằng tổng số câu (${total}).`
                : null;
  // Soạn theo ma trận: số câu ma trận vẫn còn thiếu sau những câu đã thêm từ lượt này.
  const blueprintLeft = content?.blueprint && content.missing_total ? Math.max(0, content.missing_total - (content.inserted?.length || 0)) : 0;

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
        count: useBlueprint ? 1 : total,
        types: useBlueprint ? BLUEPRINT_DEFAULT_TYPES : types,
        type_counts: useBlueprint ? null : typeCounts,
        difficulty: useBlueprint || autoDifficulty ? null : difficulty,
        bloom_levels: useBlueprint ? [] : blooms,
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
  const sourceLabel = [lessonIds.length ? `${lessonIds.length} bài học` : null, topicId ? topics.find((topic) => topic.id === topicId)?.name : null].filter(Boolean).join(' · ');

  const sourcesStep = (index: number, optional: boolean) => (
    <Step index={index} title={optional ? 'Tài liệu nguồn (tùy chọn)' : 'Tài liệu nguồn'}
      hint={optional ? 'Không chọn: AI tìm tài liệu theo chủ đề của từng dòng ma trận.' : 'Chọn tối đa 5 bài; thêm chủ đề để AI tìm thêm tài liệu liên quan.'}
      aside={<span className="text-xs text-slate-500 tabular-nums">{lessonIds.length}/5 bài</span>}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
        <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-1.5 space-y-0.5">
          {lessons.map((lesson) => {
            const checked = lessonIds.includes(lesson.id);
            return (
              <label key={lesson.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs cursor-pointer ${checked ? 'bg-violet-50 text-violet-900 font-semibold' : 'text-slate-700 hover:bg-slate-50'}`}>
                <input type="checkbox" checked={checked} disabled={!checked && lessonIds.length >= 5} onChange={() => setLessonIds((current) => toggle(current, lesson.id))} className="rounded text-violet-600" />
                <span className="truncate">{lesson.title}</span>
              </label>
            );
          })}
          {lessons.length === 0 && <p className="px-2 py-1.5 text-xs text-slate-500">Khóa chưa có bài học.</p>}
        </div>
        <label className="block text-xs font-bold text-slate-700">Chủ đề
          <select value={topicId} onChange={(event) => setTopicId(event.target.value)} className={`${compactFieldClass} mt-1`}>
            <option value="">— Không chọn —</option>
            {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
          </select>
        </label>
      </div>
    </Step>
  );

  const advancedStep = (
    <section className="rounded-2xl border border-slate-200/80 bg-white">
      <button type="button" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((value) => !value)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-sm font-bold text-slate-900">
        <span className="flex items-center gap-2"><Settings2 className="h-4 w-4 text-violet-600" /> Tùy chọn nâng cao</span>
        <span className="flex items-center gap-2 text-xs font-normal text-slate-500">
          {language === 'en' ? 'English' : 'Tiếng Việt'} · {optionCount} phương án{instructions.trim() ? ' · có ghi chú' : ''}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {showAdvanced && (
        <div className="grid gap-4 border-t border-slate-100 p-4 md:grid-cols-2">
          <div className="space-y-3">
            <div>
              <p className="text-xs font-bold text-slate-700 mb-1.5">Ngôn ngữ đề</p>
              <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 w-fit text-xs font-bold">
                {([['vi', 'Tiếng Việt'], ['en', 'English']] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={language === value} onClick={() => setLanguage(value)} className={`rounded-lg px-3 py-1 ${language === value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>{label}</button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-700 mb-1.5">Số phương án (câu một / nhiều lựa chọn)</p>
              <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 w-fit text-xs font-bold">
                {[3, 4, 5].map((value) => <button key={value} type="button" aria-pressed={optionCount === value} onClick={() => setOptionCount(value)} className={`rounded-lg px-3 py-1 tabular-nums ${optionCount === value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>{value}</button>)}
              </div>
            </div>
            {(useBlueprint ? blueprintPlan.byType.some(([type]) => type === 'CODE') : types.includes('CODE')) && (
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
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="ai-question-title">
      <div className="bg-slate-50 w-full sm:max-w-6xl max-h-[94vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-pop">
        <div className="border-b border-slate-200/80 bg-white px-5 py-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="ai-question-title" className="text-base font-bold text-slate-900 flex items-center gap-2"><Sparkles className="w-4 h-4 text-violet-600" /> Tạo câu hỏi bằng AI</h2>
              <p className="text-xs text-slate-500">AI soạn từ tài liệu của khóa, mỗi câu kèm đáp án, giải thích và đoạn nguồn. Bạn chọn câu nào mới được thêm vào quiz.</p>
            </div>
            <button type="button" onClick={onClose} className="shrink-0 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Đóng"><X className="w-4 h-4" /></button>
          </div>
          {!content && (
            <div role="tablist" aria-label="Cách tạo" className="flex w-fit rounded-xl border border-slate-200 bg-slate-100 p-0.5">
              {([[false, SlidersHorizontal, 'Tự chọn cấu trúc'], [true, Grid3x3, 'Tạo theo ma trận đề']] as const).map(([value, Icon, label]) => (
                <button key={label} type="button" role="tab" aria-selected={useBlueprint === value} onClick={() => setUseBlueprint(value)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 py-1.5 text-xs font-bold transition-ui ${useBlueprint === value ? 'bg-white text-violet-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}>
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {!content ? (
            <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
              <div className="space-y-4 min-w-0">
                {useBlueprint ? (
                  <>
                    <Step index={1} title="Ma trận đề" hint="Loại câu, mức Bloom, độ khó và điểm lấy theo từng dòng; AI chỉ soạn phần quiz còn thiếu."
                      aside={blueprintRows?.length ? <button type="button" onClick={() => setShowSources((value) => !value)} className="rounded-lg px-2 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-50">{showSources ? 'Đóng' : 'Dùng ma trận quiz khác'}</button> : null}>
                      {blueprintRows === null ? (
                        <p className="flex items-center gap-1.5 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang đọc ma trận…</p>
                      ) : blueprintRows.length ? (
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full min-w-[560px] text-xs">
                            <thead className="bg-slate-50 text-left font-bold text-slate-500">
                              <tr><th className="px-3 py-2">Chủ đề</th><th className="px-3 py-2">Bloom</th><th className="px-3 py-2">Độ khó</th><th className="px-3 py-2">Loại câu</th><th className="px-3 py-2 text-right">Cần</th><th className="px-3 py-2 text-right">Đã có</th><th className="px-3 py-2 text-right">AI soạn</th></tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-slate-700">
                              {blueprintRows.map((row) => {
                                const need = Math.max(0, row.target - row.actual);
                                const blocked = Boolean(row.type && !AI_TYPES.has(row.type));
                                return (
                                  <tr key={row.key} className={need ? '' : 'text-slate-400'}>
                                    <td className="px-3 py-2 max-w-[200px] truncate">{row.topic || 'Tất cả'}</td>
                                    <td className="px-3 py-2">{row.bloom ? BLOOM_LABEL[row.bloom] : 'Tất cả'}</td>
                                    <td className="px-3 py-2">{row.difficulty ? DIFFICULTY_LABEL[row.difficulty] : 'Tất cả'}</td>
                                    <td className="px-3 py-2">{row.type ? typeLabel(row.type) : <span className="text-slate-500">AI tự chọn</span>}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{row.target}</td>
                                    <td className="px-3 py-2 text-right tabular-nums">{row.actual}</td>
                                    <td className="px-3 py-2 text-right font-bold tabular-nums">{blocked ? <span title="AI chưa soạn được loại này" className="text-amber-600">—</span> : need ? <span className="text-violet-700">{need}</span> : <Check className="ml-auto h-3.5 w-3.5 text-emerald-600" />}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600">Quiz này chưa có ma trận. Chọn ma trận của một quiz khác trong khóa để dùng lại:</p>
                      )}
                      {blueprintRows !== null && (!blueprintRows.length || showSources) && quizId && (
                        <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
                          <BlueprintSourcePicker quizId={quizId} replacing={blueprintRows.length} onCopied={async () => { setShowSources(false); await loadBlueprint(); }} />
                        </div>
                      )}
                    </Step>
                    {sourcesStep(2, true)}
                  </>
                ) : (
                  <>
                    {sourcesStep(1, false)}

                    <Step index={2} title="Loại câu & số lượng" hint="Đặt tổng số câu, chọn loại rồi chỉnh số câu từng loại (không vượt quá tổng)."
                      aside={
                        <div className="flex flex-wrap justify-end gap-1">
                          {PRESETS.map((preset) => <button key={preset.label} type="button" onClick={() => applyPreset(preset.types)} className="rounded-lg px-2 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-50">{preset.label}</button>)}
                        </div>
                      }>
                      <div className="flex flex-wrap items-end gap-x-5 gap-y-3 rounded-xl bg-slate-50 p-3">
                        <div>
                          <p className="mb-1 text-xs font-bold text-slate-700">Tổng số câu</p>
                          <Stepper label="Tổng số câu" value={total} min={Math.max(1, types.length)} max={MAX_COUNT} onChange={setTotal} />
                        </div>
                        <label className="text-xs font-bold text-slate-700">Điểm mỗi câu
                          <input type="number" min={0.25} max={100} step={0.25} value={points} onChange={(event) => setPoints(Math.max(0.25, Math.min(100, Number(event.target.value) || 1)))} className={`${compactFieldClass} mt-1 h-9 w-24 tabular-nums`} />
                        </label>
                        <div className="ml-auto text-right">
                          <p className={`text-xs font-bold tabular-nums ${left === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                            {left === 0 ? <><Check className="mr-0.5 inline h-3.5 w-3.5" />Đã chia {assigned}/{total} câu</> : `Đã chia ${assigned}/${total} · còn ${left} câu`}
                          </p>
                          {types.length > 1 && <button type="button" onClick={() => setTotal(total)} className="text-xs font-semibold text-violet-700 hover:underline">Chia đều lại</button>}
                        </div>
                      </div>
                      <div className="space-y-3">
                        {QUESTION_TYPE_GROUPS.map((group) => (
                          <div key={group.label} className="grid gap-1.5 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-start">
                            <p className="pt-1.5 text-xs font-semibold text-slate-500">{group.label}</p>
                            <div className="flex flex-wrap gap-1.5">
                              {group.types.map((type) => {
                                const supported = AI_TYPES.has(type);
                                const active = type in typeCounts;
                                if (active) {
                                  return (
                                    <span key={type} className={`inline-flex items-center gap-1.5 rounded-xl border py-1 pl-2.5 pr-1 ${typeCounts[type] ? 'border-violet-300 bg-violet-50' : 'border-amber-300 bg-amber-50'}`}>
                                      <span className="whitespace-nowrap text-xs font-bold text-violet-900">{typeLabel(type)}</span>
                                      <Stepper compact label={`Số câu ${typeLabel(type)}`} value={typeCounts[type] || 0} min={0} max={total - (assigned - (typeCounts[type] || 0))} onChange={(value) => setTypeCount(type, value)} />
                                      <button type="button" onClick={() => toggleType(type)} aria-label={`Bỏ loại ${typeLabel(type)}`} className="grid h-6 w-6 place-items-center rounded-lg text-violet-400 hover:bg-white hover:text-rose-600"><X className="h-3.5 w-3.5" /></button>
                                    </span>
                                  );
                                }
                                return (
                                  <button key={type} type="button" disabled={!supported} title={supported ? `Thêm loại ${typeLabel(type)}` : UNSUPPORTED_REASON[type]} onClick={() => toggleType(type)}
                                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-ui hover:border-violet-300 hover:text-violet-700 disabled:cursor-not-allowed disabled:border-dashed disabled:bg-slate-50 disabled:text-slate-400">
                                    {supported ? <Plus className="h-3 w-3" /> : null}{typeLabel(type)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Step>

                    <Step index={3} title="Mức độ" hint="Độ khó và mức tư duy (Bloom) của các câu.">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <p className="mb-1.5 text-xs font-bold text-slate-700">Độ khó</p>
                          <div className="flex w-fit rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold">
                            <button type="button" aria-pressed={autoDifficulty} onClick={() => setAutoDifficulty(true)} className={`rounded-lg px-3 py-1 ${autoDifficulty ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>Tự động 30·50·20%</button>
                            <button type="button" aria-pressed={!autoDifficulty} onClick={() => setAutoDifficulty(false)} className={`rounded-lg px-3 py-1 ${!autoDifficulty ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}>Tùy chỉnh</button>
                          </div>
                          {!autoDifficulty && (
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                              {(['EASY', 'MEDIUM', 'HARD'] as const).map((level) => (
                                <span key={level} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">{DIFFICULTY_LABEL[level]}
                                  <Stepper compact label={`Số câu ${DIFFICULTY_LABEL[level]}`} value={difficulty[level]} min={0} max={total} onChange={(value) => setDifficulty((current) => ({ ...current, [level]: Math.max(0, Math.min(total, Math.round(value) || 0)) }))} />
                                </span>
                              ))}
                              <span className={`text-xs font-bold tabular-nums ${difficultySum === total ? 'text-emerald-600' : 'text-amber-600'}`}>{difficultySum}/{total}</span>
                            </div>
                          )}
                        </div>
                        <div>
                          <p className="mb-1.5 text-xs font-bold text-slate-700">Mức Bloom <span className="font-normal text-slate-500">(không chọn = AI tự phân bổ)</span></p>
                          <div className="flex flex-wrap gap-1.5">
                            {BLOOM_LEVELS.map(([value, label]) => {
                              const active = blooms.includes(value);
                              return <button key={value} type="button" aria-pressed={active} onClick={() => setBlooms((current) => toggle(current, value))} className={`whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-bold transition-ui ${active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>{label}</button>;
                            })}
                          </div>
                        </div>
                      </div>
                    </Step>
                  </>
                )}
                {advancedStep}
              </div>

              {/* Bản kế hoạch: tóm tắt những gì AI sẽ soạn */}
              <aside className="rounded-2xl border border-violet-200 bg-white p-4 space-y-4 lg:sticky lg:top-0">
                <div className="flex items-center gap-2 text-xs font-bold text-violet-700"><Layers className="h-4 w-4" /> Kế hoạch tạo đề</div>
                {useBlueprint ? (
                  <>
                    <div>
                      <p className="text-3xl font-bold text-slate-900 tabular-nums">{blueprintPlan.missing}<span className="ml-1 text-sm font-semibold text-slate-500">câu còn thiếu</span></p>
                      <p className="text-xs text-slate-500">{blueprintTitle || 'Ma trận của quiz'} · {(blueprintRows || []).length} dòng · {formatPoints(blueprintPlan.points)} điểm</p>
                    </div>
                    <TypeBar parts={blueprintPlan.byType.map(([type, n]) => [type === 'AUTO' ? 'AI tự chọn loại' : type, n] as [string, number])} />
                    {blueprintPlan.unsupported > 0 && <p className="text-xs text-amber-700">{blueprintPlan.unsupported} câu thuộc loại AI chưa soạn được sẽ được bỏ qua.</p>}
                    {blueprintPlan.missing > 60 && <p className="text-xs text-slate-500">Mỗi lượt AI soạn tối đa 60 câu; phần còn lại bấm “Soạn tiếp”.</p>}
                  </>
                ) : (
                  <>
                    <div>
                      <p className="text-3xl font-bold text-slate-900 tabular-nums">{total}<span className="ml-1 text-sm font-semibold text-slate-500">câu · {formatPoints(total * points)} điểm</span></p>
                      <p className="text-xs text-slate-500 truncate">{sourceLabel || 'Chưa chọn nguồn'}</p>
                    </div>
                    <TypeBar parts={types.map((type) => [type, typeCounts[type] || 0] as [string, number]).filter(([, n]) => n > 0)} />
                    <dl className="space-y-1 text-xs">
                      <div className="flex justify-between gap-2"><dt className="text-slate-500">Độ khó</dt><dd className="font-semibold text-slate-800 text-right">{autoDifficulty ? 'Tự động 30·50·20%' : `Dễ ${difficulty.EASY} · TB ${difficulty.MEDIUM} · Khó ${difficulty.HARD}`}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-500">Bloom</dt><dd className="font-semibold text-slate-800 text-right">{blooms.length ? blooms.map((bloom) => BLOOM_LABEL[bloom]).join(', ') : 'AI tự phân bổ'}</dd></div>
                    </dl>
                  </>
                )}
                <dl className="space-y-1 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Ngôn ngữ</dt><dd className="font-semibold text-slate-800">{language === 'en' ? 'English' : 'Tiếng Việt'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Phương án</dt><dd className="font-semibold text-slate-800 tabular-nums">{optionCount}</dd></div>
                </dl>
                {formIssue && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{formIssue}</p>}
                <button type="button" onClick={() => void generate(false)} disabled={Boolean(formIssue) || running || starting} className={`${btnPrimary} hidden w-full bg-gradient-to-r from-brand-600 to-violet-600 lg:inline-flex`}>
                  {running || starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {useBlueprint ? `Soạn ${Math.min(60, blueprintPlan.missing)} câu theo ma trận` : `Tạo ${total} câu hỏi`}
                </button>
              </aside>
            </div>
          ) : null}

          <div className={`${content ? 'p-4 sm:p-5' : 'px-4 sm:px-5 pb-4'} space-y-3`}>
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
                              <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700">{typeLabel(question.type)}</span>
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
        </div>

        {/* Thanh hành động: luôn hiện ở màn hẹp; màn rộng chỉ hiện khi xem kết quả (nút tạo nằm trong bản kế hoạch) */}
        <div className={`px-5 py-3.5 border-t border-slate-200/80 bg-white flex flex-wrap items-center justify-between gap-2 ${content ? '' : 'lg:hidden'}`}>
          <p className={`min-w-0 flex-1 text-xs ${!content && formIssue ? 'text-amber-700' : 'text-slate-500'}`}>
            {content ? `${selected.length} câu đang chọn${blueprintLeft ? ` · ma trận còn thiếu khoảng ${blueprintLeft} câu` : ''}` : formIssue || (useBlueprint ? `AI soạn ${Math.min(60, blueprintPlan.missing)} câu theo ma trận` : `${total} câu · ${types.length} loại · ${formatPoints(points)}đ/câu`)}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {content ? (
              <>
                <button type="button" onClick={() => { setJob(null); setMessage(null); }} className={btnSecondary}><RotateCcw className="w-4 h-4" /> Đổi yêu cầu</button>
                <button type="button" onClick={() => void generate(true)} disabled={starting} className={btnSecondary}><Sparkles className="w-4 h-4" /> Tạo bộ khác</button>
                {blueprintLeft > 0 && (content.inserted?.length || 0) > 0 && (
                  <button type="button" onClick={() => { setJob(null); void generate(false); }} disabled={starting} className={btnSecondary}><Grid3x3 className="w-4 h-4" /> Soạn tiếp phần còn thiếu</button>
                )}
                <button type="button" onClick={() => void insert()} disabled={inserting || !selected.length} className={btnPrimary}>
                  {inserting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Thêm {selected.length} câu vào quiz
                </button>
              </>
            ) : (
              <button type="button" onClick={() => void generate(false)} disabled={Boolean(formIssue) || running || starting} className={`${btnPrimary} bg-gradient-to-r from-brand-600 to-violet-600`}>
                {running || starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {useBlueprint ? 'Soạn theo ma trận' : `Tạo ${total} câu hỏi`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
