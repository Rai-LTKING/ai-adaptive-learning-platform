'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileCheck2, Plus, Save, Share2, Trash2 } from 'lucide-react';
import { downloadQuizXmlApi, fetchApi } from '../lib/api';
import { formatQuestionAnswerSummary, normalizeQuestionContentBlocks, QUESTION_TYPE_OPTIONS, QuestionDraft } from '../lib/quiz-types';
import QuestionContentRenderer from './QuestionContentRenderer';

interface Props {
  quizId: string;
  quizTitle: string;
  questions: QuestionDraft[];
  onPublished?: () => void;
}

interface BlueprintRow {
  id?: string;
  blueprint_id?: string;
  topic_id: string | null;
  learning_outcome_id: string | null;
  bloom_level: string;
  difficulty: string;
  question_type: string;
  target_count: number;
  points_per_question: number;
  topic?: unknown;
  learning_outcome?: unknown;
}

interface BlueprintValidation {
  valid: boolean;
  targetCount: number;
  targetPoints: number;
  actualCount: number;
  actualPoints: number;
}

interface TaxonomyItem {
  id: string;
  code?: string;
  name?: string;
}

const emptyRow = (): BlueprintRow => ({
  topic_id: null,
  learning_outcome_id: null,
  bloom_level: 'REMEMBER',
  difficulty: 'MEDIUM',
  question_type: 'SINGLE_CHOICE',
  target_count: 1,
  points_per_question: 1,
});

const questionTypeLabels = new Map<string, string>(QUESTION_TYPE_OPTIONS);
const formatNumber = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
const questionPreview = (question: QuestionDraft) => {
  const blocks = normalizeQuestionContentBlocks(question.content, question.content_blocks);
  const text = blocks.find((block) => block.type === 'text' && block.text.trim());
  if (text?.type === 'text') return text.text;
  if (blocks.some((block) => block.type === 'image')) return '[Câu hỏi bằng hình ảnh]';
  if (blocks.some((block) => block.type === 'code')) return '[Câu hỏi bằng mã nguồn]';
  return '[Chưa có nội dung]';
};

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

export default function QuizBlueprintEditor({ quizId, quizTitle, questions, onPublished }: Props) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<BlueprintRow[]>([emptyRow()]);
  const [topics, setTopics] = useState<TaxonomyItem[]>([]);
  const [outcomes, setOutcomes] = useState<TaxonomyItem[]>([]);
  const [validation, setValidation] = useState<BlueprintValidation | null>(null);
  const [matrixDirty, setMatrixDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState<'blueprint' | 'package' | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const load = async () => {
      const [blueprintResponse, taxonomyResponse] = await Promise.all([
        fetchApi(`/quizzes/${quizId}/blueprint`),
        fetchApi(`/quizzes/${quizId}/taxonomy`),
      ]);
      const blueprint = blueprintResponse.data.blueprint;
      if (blueprint) {
        setTitle(blueprint.title || '');
        setNotes(blueprint.notes || '');
        setRows(blueprint.rows?.length ? blueprint.rows : [emptyRow()]);
      }
      setValidation(blueprintResponse.data.validation);
      setTopics(taxonomyResponse.data.topics || []);
      setOutcomes(taxonomyResponse.data.outcomes || []);
      setMatrixDirty(false);
    };
    load().catch((error) => setMessage(error.message));
  }, [quizId]);

  const totals = useMemo(() => ({
    targetCount: rows.reduce((sum, row) => sum + Number(row.target_count || 0), 0),
    targetPoints: rows.reduce((sum, row) => sum + Number(row.target_count || 0) * Number(row.points_per_question || 0), 0),
    actualCount: questions.length,
    actualPoints: questions.reduce((sum, question) => sum + Number(question.points || 0), 0),
  }), [questions, rows]);
  const matrixMatches = !matrixDirty
    && Boolean(validation?.valid)
    && totals.targetCount === totals.actualCount
    && Math.abs(totals.targetPoints - totals.actualPoints) < 0.001;

  const updateRow = (index: number, field: keyof BlueprintRow, value: string | number | null) => {
    const normalizedValue = value === '' ? null : value;
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: normalizedValue } : row));
    setMatrixDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const response = await fetchApi(`/quizzes/${quizId}/blueprint`, {
        method: 'PUT',
        body: JSON.stringify({
          title,
          notes,
          rows: rows.map(({ id, blueprint_id, topic, learning_outcome, ...row }) => row),
        }),
      });
      setValidation(response.data.validation);
      setMatrixDirty(false);
      setMessage('Đã lưu và đối chiếu ma trận.');
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Không thể lưu ma trận.');
    } finally {
      setSaving(false);
    }
  };

  const download = async (kind: 'blueprint' | 'package') => {
    setDownloading(kind);
    setMessage('');
    try {
      const blob = await downloadQuizXmlApi(quizId, kind);
      saveBlob(blob, kind === 'package' ? 'quiz-day-du-cau-hoi-dap-an.xml' : 'ma-tran-quiz.xml');
      setMessage(kind === 'package'
        ? `Đã tải gói XML đầy đủ ${questions.length} câu hỏi và đáp án.`
        : 'Đã tải XML ma trận đề.');
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Không thể xuất XML.');
    } finally {
      setDownloading(null);
    }
  };

  const publish = async () => {
    setSaving(true);
    try {
      const response = await fetchApi(`/quizzes/${quizId}/publish`, {
        method: 'POST',
        body: JSON.stringify({ acknowledge_blueprint_mismatch: true }),
      });
      setValidation(response.data.validation);
      setMatrixDirty(false);
      setMessage('Đã phát hành quiz và lưu gói XML đầy đủ.');
      onPublished?.();
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Không thể phát hành quiz.');
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    setSharing(true);
    setMessage('');
    try {
      const response = await fetchApi('/quiz-templates', {
        method: 'POST',
        body: JSON.stringify({ quiz_id: quizId, title: quizTitle, visibility: 'PUBLIC', tags: [] }),
      });
      setMessage(response.data.updated
        ? 'Đã cập nhật phiên bản XML mới trong ngân hàng chung.'
        : 'Đã chia sẻ gói XML có đầy đủ câu hỏi và đáp án vào ngân hàng chung.');
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Không thể chia sẻ quiz.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-black text-slate-900">
              <FileCheck2 className="h-5 w-5 text-indigo-600" />
              Nội dung gói đề XML
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Đây là dữ liệu sẽ có trong nút “Tải gói XML đầy đủ”, gồm nội dung câu hỏi, ảnh/mã nguồn, lựa chọn, đáp án và điểm.
            </p>
          </div>
          <div className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-indigo-800 shadow-sm">
            {questions.length} câu · {formatNumber(totals.actualPoints)} điểm · Có đáp án
          </div>
        </div>

        <div className="mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
          {questions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
              Quiz chưa có câu hỏi để đưa vào gói XML.
            </p>
          ) : questions.map((question, index) => (
            <details key={question.id || index} className="group rounded-xl border border-slate-200 bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3">
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-slate-800">Câu {index + 1} · {questionTypeLabels.get(question.type) || question.type} · {formatNumber(Number(question.points || 0))} điểm</span>
                  <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-500">{questionPreview(question)}</span>
                </span>
                <span className="max-w-[55%] truncate rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800" title={formatQuestionAnswerSummary(question)}>
                  Đáp án: {formatQuestionAnswerSummary(question)}
                </span>
              </summary>
              <div className="space-y-3 border-t border-slate-100 p-3">
                <QuestionContentRenderer content={question.content} blocks={question.content_blocks} />
                {question.options.length > 0 && (
                  <ol className="grid gap-2 sm:grid-cols-2">
                    {question.options.map((option, optionIndex) => (
                      <li key={option.id || optionIndex} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                        <strong>{String.fromCharCode(65 + optionIndex)}.</strong> {option.text}
                      </li>
                    ))}
                  </ol>
                )}
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  <strong>Đáp án trong XML:</strong> {formatQuestionAnswerSummary(question)}
                </div>
                {question.explanation && <p className="text-xs text-slate-600"><strong>Giải thích:</strong> {question.explanation}</p>}
              </div>
            </details>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h4 className="text-sm font-black text-slate-900">Ma trận phân bổ câu hỏi</h4>
          <p className="mt-0.5 text-xs text-slate-500">Đặt số câu mục tiêu theo chủ đề, CLO, Bloom và độ khó; phần này không thay thế danh sách câu hỏi ở trên.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold">Tên ma trận<input value={title} onChange={(event) => { setTitle(event.target.value); setMatrixDirty(true); }} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>
          <label className="text-xs font-bold">Ghi chú<input value={notes} onChange={(event) => { setNotes(event.target.value); setMatrixDirty(true); }} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead><tr className="text-left text-slate-500"><th className="p-2">Chủ đề</th><th className="p-2">CLO</th><th className="p-2">Bloom</th><th className="p-2">Độ khó</th><th className="p-2">Loại câu</th><th className="p-2">Số câu</th><th className="p-2">Điểm/câu</th><th /></tr></thead>
            <tbody>{rows.map((row, index) => (
              <tr key={row.id || index} className="border-t">
                <td className="p-1"><select value={row.topic_id || ''} onChange={(event) => updateRow(index, 'topic_id', event.target.value)} className="w-full rounded-lg border p-2"><option value="">Tất cả</option>{topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.code || topic.name}</option>)}</select></td>
                <td className="p-1"><select value={row.learning_outcome_id || ''} onChange={(event) => updateRow(index, 'learning_outcome_id', event.target.value)} className="w-full rounded-lg border p-2"><option value="">Tất cả</option>{outcomes.map((outcome) => <option key={outcome.id} value={outcome.id}>{outcome.code || outcome.name}</option>)}</select></td>
                <td className="p-1"><select value={row.bloom_level || ''} onChange={(event) => updateRow(index, 'bloom_level', event.target.value)} className="rounded-lg border p-2">{['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'].map((value) => <option key={value}>{value}</option>)}</select></td>
                <td className="p-1"><select value={row.difficulty || ''} onChange={(event) => updateRow(index, 'difficulty', event.target.value)} className="rounded-lg border p-2">{['EASY', 'MEDIUM', 'HARD'].map((value) => <option key={value}>{value}</option>)}</select></td>
                <td className="p-1"><select value={row.question_type || ''} onChange={(event) => updateRow(index, 'question_type', event.target.value)} className="rounded-lg border p-2">{QUESTION_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
                <td className="p-1"><input type="number" min="0" value={row.target_count} onChange={(event) => updateRow(index, 'target_count', Number(event.target.value))} className="w-20 rounded-lg border p-2" /></td>
                <td className="p-1"><input type="number" min="0.1" step="0.1" value={row.points_per_question} onChange={(event) => updateRow(index, 'points_per_question', Number(event.target.value))} className="w-20 rounded-lg border p-2" /></td>
                <td><button type="button" onClick={() => { setRows((current) => current.filter((_, rowIndex) => rowIndex !== index)); setMatrixDirty(true); }} className="text-rose-500" aria-label={`Xóa dòng ma trận ${index + 1}`}><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <button type="button" onClick={() => { setRows((current) => [...current, emptyRow()]); setMatrixDirty(true); }} className="flex items-center gap-1 text-xs font-bold text-brand-600"><Plus className="h-4 w-4" /> Thêm dòng ma trận</button>
      </section>

      <div className={`flex gap-2 rounded-xl border p-3 text-xs ${matrixMatches ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
        {matrixMatches ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
        <span>
          Mục tiêu hiện tại: {totals.targetCount} câu / {formatNumber(totals.targetPoints)} điểm · Đề đang có: {totals.actualCount} câu / {formatNumber(totals.actualPoints)} điểm
          {matrixDirty ? ' — Ma trận vừa thay đổi, hãy lưu để đối chiếu.' : matrixMatches ? ' — Đã khớp ma trận.' : ' — Có sai lệch, vẫn có thể xác nhận để phát hành.'}
        </span>
      </div>

      {message && <p className="text-xs font-semibold text-slate-600" role="status">{message}</p>}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => download('blueprint')} disabled={downloading !== null} className="flex gap-1 rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-50"><Download className="h-4 w-4" /> {downloading === 'blueprint' ? 'Đang tải...' : 'Tải ma trận XML'}</button>
        <button type="button" onClick={() => download('package')} disabled={downloading !== null || questions.length === 0} className="flex gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 disabled:opacity-50"><Download className="h-4 w-4" /> {downloading === 'package' ? 'Đang tải...' : `Tải gói XML đầy đủ (${questions.length} câu + đáp án)`}</button>
        <button type="button" onClick={share} disabled={sharing || questions.length === 0} className="flex gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 disabled:opacity-50"><Share2 className="h-4 w-4" /> {sharing ? 'Đang chia sẻ...' : 'Chia sẻ ngân hàng'}</button>
        <button type="button" onClick={save} disabled={saving} className="flex gap-1 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><Save className="h-4 w-4" /> Lưu ma trận</button>
        <button type="button" onClick={publish} disabled={saving || questions.length === 0} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Phát hành & lưu gói XML</button>
      </div>
    </div>
  );
}
