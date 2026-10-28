'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Download, Loader2, Plus, RefreshCw, Save, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { downloadQuizXmlApi, fetchApi } from '../lib/api';
import { QUESTION_TYPE_OPTIONS, QuestionDraft } from '../lib/quiz-types';
import { btnDark, btnSecondary, btnSoft, compactFieldClass, Field, formatPoints, iconBtnDanger, Notice, SubHeading } from './quiz-builder/ui';
import { BLOOM_LEVELS, DIFFICULTY_LEVELS, taxonomyLabel, type QuizTaxonomy } from './quiz-builder/taxonomy';
import AiBlueprintDialog, { type QuestionTag } from './quiz-builder/AiBlueprintDialog';
import BlueprintSourcePicker from './quiz-builder/BlueprintSourcePicker';

interface Props {
  quizId: string;
  questions: QuestionDraft[];
  taxonomy: QuizTaxonomy;
  onTaxonomyChanged: () => void | Promise<void>;
  /** Lưu bản đang sửa trước khi AI đọc các câu đã lưu của quiz. */
  onBeforeAiBlueprint?: () => Promise<void>;
  /** Gắn nhãn AI đề xuất vào câu hỏi trong trình soạn và lưu bản nháp. */
  onApplyQuestionTags?: (tags: QuestionTag[]) => Promise<void>;
  /** Mở hộp thoại AI ở chế độ soạn bù theo ma trận. */
  onGenerateFromBlueprint?: () => void;
}

interface BlueprintRow {
  id?: string;
  blueprint_id?: string;
  topic_id: string | null;
  learning_outcome_id: string | null;
  bloom_level: string | null;
  difficulty: string | null;
  question_type: string | null;
  target_count: number;
  points_per_question: number;
  topic?: unknown;
  learning_outcome?: unknown;
}

interface BlueprintValidation {
  valid: boolean;
  configured?: boolean;
  targetCount: number;
  targetPoints: number;
  actualCount: number;
  actualPoints: number;
  rows?: Array<{ rowId: string; actualCount: number; actualPoints: number; matches: boolean }>;
}

const emptyRow = (): BlueprintRow => ({
  topic_id: null,
  learning_outcome_id: null,
  bloom_level: null,
  difficulty: null,
  question_type: null,
  target_count: 1,
  points_per_question: 1,
});

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const cellSelect = `${compactFieldClass} min-w-[110px]`;

export default function QuizBlueprintEditor({ quizId, questions, taxonomy, onTaxonomyChanged, onBeforeAiBlueprint, onApplyQuestionTags, onGenerateFromBlueprint }: Props) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<BlueprintRow[]>([emptyRow()]);
  const [validation, setValidation] = useState<BlueprintValidation | null>(null);
  const [matrixDirty, setMatrixDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState<'blueprint' | 'package' | null>(null);
  const [message, setMessage] = useState<{ tone: 'emerald' | 'rose'; text: string } | null>(null);
  const [topicDraft, setTopicDraft] = useState({ code: '', name: '' });
  const [outcomeDraft, setOutcomeDraft] = useState({ code: '', description: '' });
  const [taxonomyBusy, setTaxonomyBusy] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPreparing, setAiPreparing] = useState(false);
  const [showSources, setShowSources] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetchApi(`/quizzes/${quizId}/blueprint`)
      .then((response) => {
        const blueprint = response.data.blueprint;
        if (blueprint) {
          setTitle(blueprint.title || '');
          setNotes(blueprint.notes || '');
          setRows(blueprint.rows?.length ? blueprint.rows : [emptyRow()]);
        }
        setValidation(response.data.validation);
        setMatrixDirty(false);
      })
      .catch((error) => setMessage({ tone: 'rose', text: error.message }))
      .finally(() => setLoading(false));
  }, [quizId]);

  const totals = useMemo(() => ({
    targetCount: rows.reduce((sum, row) => sum + Number(row.target_count || 0), 0),
    targetPoints: rows.reduce((sum, row) => sum + Number(row.target_count || 0) * Number(row.points_per_question || 0), 0),
    actualCount: questions.length,
    actualPoints: questions.reduce((sum, question) => sum + Number(question.points || 0), 0),
  }), [questions, rows]);
  const configured = validation?.configured !== false;
  const matrixMatches = !matrixDirty
    && configured
    && Boolean(validation?.valid)
    && totals.targetCount === totals.actualCount
    && Math.abs(totals.targetPoints - totals.actualPoints) < 0.001;
  const rowStatus = (row: BlueprintRow) => row.id ? validation?.rows?.find((item) => item.rowId === row.id) : undefined;

  const updateRow = (index: number, field: keyof BlueprintRow, value: string | number | null) => {
    const normalizedValue = value === '' ? null : value;
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: normalizedValue } : row));
    setMatrixDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetchApi(`/quizzes/${quizId}/blueprint`, {
        method: 'PUT',
        body: JSON.stringify({
          title,
          notes,
          rows: rows.map(({ id, blueprint_id, topic, learning_outcome, ...row }) => row),
        }),
      });
      setRows(response.data.blueprint?.rows?.length ? response.data.blueprint.rows : [emptyRow()]);
      setValidation(response.data.validation);
      setMatrixDirty(false);
      setMessage({ tone: 'emerald', text: 'Đã lưu và đối chiếu ma trận với đề hiện tại.' });
    } catch (error: unknown) {
      setMessage({ tone: 'rose', text: error instanceof Error ? error.message : 'Không thể lưu ma trận.' });
    } finally {
      setSaving(false);
    }
  };

  const recheck = async () => {
    setChecking(true);
    setMessage(null);
    try {
      const response = await fetchApi(`/quizzes/${quizId}/blueprint/validate`);
      setValidation(response.data.validation);
    } catch (error: unknown) {
      setMessage({ tone: 'rose', text: error instanceof Error ? error.message : 'Không thể đối chiếu ma trận.' });
    } finally {
      setChecking(false);
    }
  };

  const download = async (kind: 'blueprint' | 'package') => {
    setDownloading(kind);
    setMessage(null);
    try {
      const blob = await downloadQuizXmlApi(quizId, kind);
      saveBlob(blob, kind === 'package' ? 'quiz-day-du-cau-hoi-dap-an.xml' : 'ma-tran-quiz.xml');
      setMessage({ tone: 'emerald', text: kind === 'package' ? `Đã tải gói XML đầy đủ ${questions.length} câu hỏi và đáp án.` : 'Đã tải XML ma trận đề.' });
    } catch (error: unknown) {
      setMessage({ tone: 'rose', text: error instanceof Error ? error.message : 'Không thể xuất XML.' });
    } finally {
      setDownloading(null);
    }
  };

  const addTaxonomy = async (kind: 'topic' | 'outcome') => {
    const body = kind === 'topic'
      ? { topics: [{ code: topicDraft.code.trim(), name: topicDraft.name.trim() || topicDraft.code.trim(), order_index: taxonomy.topics.length }], outcomes: [] }
      : { topics: [], outcomes: [{ code: outcomeDraft.code.trim(), description: outcomeDraft.description.trim() || outcomeDraft.code.trim() }] };
    if (!(kind === 'topic' ? topicDraft.code.trim() : outcomeDraft.code.trim())) return;
    setTaxonomyBusy(true);
    setMessage(null);
    try {
      await fetchApi(`/quizzes/${quizId}/taxonomy`, { method: 'PUT', body: JSON.stringify(body) });
      if (kind === 'topic') setTopicDraft({ code: '', name: '' }); else setOutcomeDraft({ code: '', description: '' });
      await onTaxonomyChanged();
    } catch (error: unknown) {
      setMessage({ tone: 'rose', text: error instanceof Error ? error.message : 'Không thể lưu danh mục.' });
    } finally {
      setTaxonomyBusy(false);
    }
  };

  const openAiBlueprint = async () => {
    setAiPreparing(true);
    setMessage(null);
    try {
      await onBeforeAiBlueprint?.();
      setAiOpen(true);
    } catch (error: unknown) {
      setMessage({ tone: 'rose', text: error instanceof Error ? error.message : 'Chưa lưu được quiz.' });
    } finally {
      setAiPreparing(false);
    }
  };

  const applyAiBlueprint = async (data: { blueprint: any; validation: BlueprintValidation; question_tags: QuestionTag[] }, tagQuestions: boolean) => {
    setTitle(data.blueprint?.title || '');
    setNotes(data.blueprint?.notes || '');
    setRows(data.blueprint?.rows?.length ? data.blueprint.rows : [emptyRow()]);
    setValidation(data.validation);
    setMatrixDirty(false);
    await onTaxonomyChanged();
    if (tagQuestions && onApplyQuestionTags) {
      await onApplyQuestionTags(data.question_tags);
      await recheck();
    }
    setMessage({ tone: 'emerald', text: tagQuestions ? 'Đã lưu ma trận AI đề xuất và gắn nhãn cho câu hỏi.' : 'Đã lưu ma trận AI đề xuất.' });
  };

  const applyCopied = (data: { blueprint: any; validation: BlueprintValidation }) => {
    setTitle(data.blueprint?.title || '');
    setNotes(data.blueprint?.notes || '');
    setRows(data.blueprint?.rows?.length ? data.blueprint.rows : [emptyRow()]);
    setValidation(data.validation);
    setMatrixDirty(false);
    setShowSources(false);
    setMessage({ tone: 'emerald', text: 'Đã chép ma trận. Bấm “AI soạn theo ma trận” để AI soạn các câu còn thiếu.' });
  };

  if (loading) return <div className="py-10 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-brand-600" /></div>;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SubHeading>Chủ đề & CLO</SubHeading>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 space-y-2.5">
            <p className="text-xs font-bold text-slate-700">Chủ đề / chương <span className="text-slate-500 font-semibold">({taxonomy.topics.length})</span></p>
            <div className="flex flex-wrap gap-1.5">{taxonomy.topics.length ? taxonomy.topics.map((topic) => <span key={topic.id} className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700">{taxonomyLabel(topic)}</span>) : <span className="text-xs text-slate-500">Chưa có chủ đề.</span>}</div>
            <div className="flex gap-1.5"><div className="w-24 shrink-0"><input aria-label="Mã chủ đề" value={topicDraft.code} onChange={(event) => setTopicDraft((draft) => ({ ...draft, code: event.target.value }))} placeholder="Mã, VD: C1" className={compactFieldClass} /></div><input value={topicDraft.name} onChange={(event) => setTopicDraft((draft) => ({ ...draft, name: event.target.value }))} placeholder="Tên chủ đề" aria-label="Tên chủ đề" className={`${compactFieldClass} flex-1 min-w-0`} /><button type="button" disabled={taxonomyBusy || !topicDraft.code.trim()} onClick={() => void addTaxonomy('topic')} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm</button></div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3 space-y-2.5">
            <p className="text-xs font-bold text-slate-700">Chuẩn đầu ra (CLO) <span className="text-slate-500 font-semibold">({taxonomy.outcomes.length})</span></p>
            <div className="flex flex-wrap gap-1.5">{taxonomy.outcomes.length ? taxonomy.outcomes.map((outcome) => <span key={outcome.id} title={outcome.description} className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700">{outcome.code || taxonomyLabel(outcome)}</span>) : <span className="text-xs text-slate-500">Chưa có CLO.</span>}</div>
            <div className="flex gap-1.5"><div className="w-24 shrink-0"><input aria-label="Mã CLO" value={outcomeDraft.code} onChange={(event) => setOutcomeDraft((draft) => ({ ...draft, code: event.target.value }))} placeholder="Mã, VD: CLO1" className={compactFieldClass} /></div><input value={outcomeDraft.description} onChange={(event) => setOutcomeDraft((draft) => ({ ...draft, description: event.target.value }))} placeholder="Mô tả chuẩn đầu ra" aria-label="Mô tả chuẩn đầu ra" className={`${compactFieldClass} flex-1 min-w-0`} /><button type="button" disabled={taxonomyBusy || !outcomeDraft.code.trim()} onClick={() => void addTaxonomy('outcome')} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm</button></div>
          </div>
        </div>
        
      </section>

      <section className="space-y-3">
        <SubHeading action={<div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setShowSources((value) => !value)} aria-expanded={showSources} className={btnSoft}><Copy className="w-3.5 h-3.5" /> Dùng ma trận quiz khác</button>
          <button type="button" onClick={() => void openAiBlueprint()} disabled={aiPreparing || questions.length === 0} title={questions.length ? 'AI đọc các câu hiện có và đề xuất ma trận' : 'Quiz chưa có câu hỏi'} className={`${btnSoft} bg-violet-50 text-violet-700 hover:bg-violet-100`}>{aiPreparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />} AI lập từ đề</button>
          <button type="button" onClick={() => { setRows((current) => [...current, emptyRow()]); setMatrixDirty(true); }} className={btnSoft}><Plus className="w-3.5 h-3.5" /> Thêm dòng</button>
        </div>}>Ma trận câu hỏi</SubHeading>
        {showSources && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50/50 p-3 space-y-2">
            <p className="text-xs font-bold text-violet-900">Chép ma trận từ quiz khác trong khóa</p>
            <BlueprintSourcePicker quizId={quizId} replacing={rows.filter((row) => row.id).length} onCopied={applyCopied} />
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tên ma trận"><input value={title} onChange={(event) => { setTitle(event.target.value); setMatrixDirty(true); }} placeholder="Đề giữa kỳ" className={compactFieldClass} /></Field>
          <Field label="Ghi chú"><input value={notes} onChange={(event) => { setNotes(event.target.value); setMatrixDirty(true); }} placeholder="Không bắt buộc" className={compactFieldClass} /></Field>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="w-full min-w-[920px] text-xs">
            <thead className="bg-slate-50 text-left text-xs font-bold text-slate-500">
              <tr><th className="px-3 py-2.5">Chủ đề</th><th className="px-3 py-2.5">CLO</th><th className="px-3 py-2.5">Bloom</th><th className="px-3 py-2.5">Độ khó</th><th className="px-3 py-2.5">Loại câu</th><th className="px-3 py-2.5 w-24">Số câu</th><th className="px-3 py-2.5 w-24">Điểm/câu</th><th className="px-3 py-2.5 w-28">Đề hiện có</th><th className="w-10" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">{rows.map((row, index) => {
              const status = matrixDirty ? undefined : rowStatus(row);
              return (
                <tr key={row.id || index} className="align-middle">
                  <td className="px-2 py-2"><select aria-label={`Chủ đề dòng ${index + 1}`} value={row.topic_id || ''} onChange={(event) => updateRow(index, 'topic_id', event.target.value)} className={cellSelect}><option value="">Tất cả</option>{taxonomy.topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.code || topic.name}</option>)}</select></td>
                  <td className="px-2 py-2"><select aria-label={`CLO dòng ${index + 1}`} value={row.learning_outcome_id || ''} onChange={(event) => updateRow(index, 'learning_outcome_id', event.target.value)} className={cellSelect}><option value="">Tất cả</option>{taxonomy.outcomes.map((outcome) => <option key={outcome.id} value={outcome.id}>{outcome.code || outcome.name}</option>)}</select></td>
                  <td className="px-2 py-2"><select aria-label={`Bloom dòng ${index + 1}`} value={row.bloom_level || ''} onChange={(event) => updateRow(index, 'bloom_level', event.target.value)} className={cellSelect}><option value="">Tất cả</option>{BLOOM_LEVELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
                  <td className="px-2 py-2"><select aria-label={`Độ khó dòng ${index + 1}`} value={row.difficulty || ''} onChange={(event) => updateRow(index, 'difficulty', event.target.value)} className={cellSelect}><option value="">Tất cả</option>{DIFFICULTY_LEVELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
                  <td className="px-2 py-2"><select aria-label={`Loại câu dòng ${index + 1}`} value={row.question_type || ''} onChange={(event) => updateRow(index, 'question_type', event.target.value)} className={`${compactFieldClass} min-w-[150px]`}><option value="">Tất cả</option>{QUESTION_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
                  <td className="px-2 py-2"><input aria-label={`Số câu dòng ${index + 1}`} type="number" min="0" value={row.target_count} onChange={(event) => updateRow(index, 'target_count', Number(event.target.value))} className={compactFieldClass} /></td>
                  <td className="px-2 py-2"><input aria-label={`Điểm mỗi câu dòng ${index + 1}`} type="number" min="0.1" step="0.1" value={row.points_per_question} onChange={(event) => updateRow(index, 'points_per_question', Number(event.target.value))} className={compactFieldClass} /></td>
                  <td className="px-3 py-2">{status ? <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold ${status.matches ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{status.matches ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}{status.actualCount} câu · {formatPoints(status.actualPoints)}đ</span> : <span className="text-xs text-slate-500">Lưu để đối chiếu</span>}</td>
                  <td className="px-2 py-2"><button type="button" onClick={() => { setRows((current) => current.filter((_, rowIndex) => rowIndex !== index)); setMatrixDirty(true); }} className={iconBtnDanger} aria-label={`Xóa dòng ma trận ${index + 1}`}><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </section>

      <Notice tone={matrixMatches ? 'emerald' : 'amber'} icon={matrixMatches ? CheckCircle2 : AlertTriangle} role="status">
        Mục tiêu: <strong>{totals.targetCount} câu / {formatPoints(totals.targetPoints)} điểm</strong> · Đề đang có: <strong>{totals.actualCount} câu / {formatPoints(totals.actualPoints)} điểm</strong>
        {matrixDirty ? ' — Ma trận vừa thay đổi, hãy lưu để đối chiếu.' : !configured ? ' — Chưa lưu ma trận cho quiz này.' : matrixMatches ? ' — Đề đã khớp ma trận.' : ' — Có sai lệch; bạn vẫn có thể xác nhận để phát hành.'}
        
      </Notice>

      {message && <p role="status" className={`text-xs font-semibold ${message.tone === 'emerald' ? 'text-emerald-700' : 'text-rose-600'}`}>{message.text}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void download('blueprint')} disabled={downloading !== null} className={btnSecondary}>{downloading === 'blueprint' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Tải ma trận XML</button>
          <button type="button" onClick={() => void download('package')} disabled={downloading !== null || questions.length === 0} className={`${btnSecondary} border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100`}>{downloading === 'package' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Tải gói XML đầy đủ ({questions.length} câu + đáp án)</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {onGenerateFromBlueprint && (
            <button type="button" onClick={onGenerateFromBlueprint} disabled={matrixDirty || !configured || matrixMatches}
              title={matrixDirty || !configured ? 'Lưu ma trận trước' : matrixMatches ? 'Đề đã khớp ma trận' : 'AI soạn các câu ma trận còn thiếu'}
              className={`${btnSecondary} border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100`}><Wand2 className="h-4 w-4" /> AI soạn theo ma trận</button>
          )}
          <button type="button" onClick={() => void recheck()} disabled={checking || matrixDirty} className={btnSecondary}>{checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Đối chiếu lại</button>
          <button type="button" onClick={() => void save()} disabled={saving} className={btnDark}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Lưu ma trận</button>
        </div>
      </div>

      <AiBlueprintDialog
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        quizId={quizId}
        questionCount={questions.length}
        existingRows={rows.filter((row) => row.id).length}
        onApplied={applyAiBlueprint}
      />
    </div>
  );
}
