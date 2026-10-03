'use client';

import React from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Copy, Lightbulb, Tags, Trash2 } from 'lucide-react';
import { createEmptyQuestion, QuestionDraft, QuestionType } from '../lib/quiz-types';
import QuestionTypeEditor from './QuestionTypeEditor';
import QuestionContentEditor from './QuestionContentEditor';
import { Card, Field, compactFieldClass, fieldClass, iconBtn, iconBtnDanger, Notice, SubHeading } from './quiz-builder/ui';
import { BLOOM_LEVELS, DIFFICULTY_LEVELS, QUESTION_TYPE_GROUPS, QUESTION_TYPE_LABEL, taxonomyLabel, type QuizTaxonomy } from './quiz-builder/taxonomy';

interface Props {
  question: QuestionDraft;
  index: number;
  totalQuestions: number;
  layout: 'create' | 'edit';
  contentLocked?: boolean;
  issues?: string[];
  taxonomy?: QuizTaxonomy;
  onChange: (question: QuestionDraft) => void;
  onRemove: () => void;
  onDuplicate?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export default function QuizQuestionEditorCard({
  question,
  index,
  totalQuestions,
  contentLocked = false,
  issues = [],
  taxonomy = { topics: [], outcomes: [] },
  onChange,
  onRemove,
  onDuplicate,
  onMoveUp,
  onMoveDown,
}: Props) {
  const update = (patch: Partial<QuestionDraft>) => onChange({ ...question, ...patch });
  const changeType = (type: QuestionType) => onChange({ ...createEmptyQuestion(type), content: question.content, content_blocks: question.content_blocks, explanation: question.explanation, points: question.points, bloom_level: question.bloom_level, difficulty: question.difficulty, topic_id: question.topic_id, learning_outcome_id: question.learning_outcome_id, type });
  const classified = [question.topic_id, question.learning_outcome_id, question.bloom_level, question.difficulty].filter(Boolean).length;

  return (
    <Card as="article" className="overflow-hidden">
      <header className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 shrink-0 rounded-2xl bg-brand-600 text-white font-black grid place-items-center text-sm shadow-md shadow-brand-500/20">{index + 1}</span>
          <div className="min-w-0">
            <p className="text-sm font-black text-slate-900">Câu {index + 1}<span className="text-slate-400 font-bold"> / {totalQuestions}</span></p>
            <p className="text-[11px] font-semibold text-slate-500 truncate">{QUESTION_TYPE_LABEL.get(question.type) || question.type} · {question.points} điểm</p>
          </div>
        </div>
        {!contentLocked && (
          <div className="flex items-center gap-0.5">
            {onMoveUp && <button type="button" onClick={onMoveUp} disabled={index === 0} className={iconBtn} title="Đưa câu lên trên" aria-label="Đưa câu lên trên"><ChevronUp className="w-4 h-4" /></button>}
            {onMoveDown && <button type="button" onClick={onMoveDown} disabled={index >= totalQuestions - 1} className={iconBtn} title="Đưa câu xuống dưới" aria-label="Đưa câu xuống dưới"><ChevronDown className="w-4 h-4" /></button>}
            {onDuplicate && <button type="button" onClick={onDuplicate} className={iconBtn} title="Nhân bản câu hỏi" aria-label="Nhân bản câu hỏi"><Copy className="w-4 h-4" /></button>}
            <button type="button" onClick={onRemove} className={iconBtnDanger} title="Xóa câu hỏi" aria-label={`Xóa câu ${index + 1}`}><Trash2 className="w-4 h-4" /></button>
          </div>
        )}
      </header>

      <div className="p-5 space-y-6">
        {issues.length > 0 && (
          <Notice tone="amber" icon={AlertTriangle} title="Câu hỏi chưa hoàn chỉnh">
            <ul className="list-disc pl-4 space-y-0.5">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
          </Notice>
        )}

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px]">
          <Field label="Loại câu hỏi">
            <select disabled={contentLocked} value={question.type} onChange={(event) => changeType(event.target.value as QuestionType)} className={fieldClass}>
              {QUESTION_TYPE_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.types.map((type) => <option key={type} value={type}>{QUESTION_TYPE_LABEL.get(type) || type}</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
          <Field label="Điểm">
            <div className="relative">
              <input disabled={contentLocked} type="number" min="0.1" step="0.1" value={question.points} onChange={(event) => update({ points: Number(event.target.value) })} className={`${fieldClass} pr-14`} />
              <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-bold text-slate-400">điểm</span>
            </div>
          </Field>
        </div>

        <QuestionContentEditor question={question} disabled={contentLocked} onChange={onChange} />

        <section className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3">
          <SubHeading>{contentLocked ? 'Hiệu chỉnh đáp án' : 'Đáp án & chấm điểm'}</SubHeading>
          <QuestionTypeEditor question={question} answerOnly={contentLocked} onChange={onChange} />
          {contentLocked && <Notice tone="amber">Nội dung và lựa chọn được khóa. Đáp án mới sẽ được lưu lịch sử và dùng để chấm lại các lượt đã nộp.</Notice>}
        </section>

        <details className="group rounded-2xl border border-slate-200/80 bg-white" open={classified > 0}>
          <summary className="cursor-pointer list-none px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
            <span className="flex items-center gap-2"><Tags className="w-4 h-4 text-violet-500" /> Phân loại cho ma trận đề <span className="font-medium text-slate-400">(tùy chọn{classified ? ` · ${classified}/4` : ''})</span></span>
            <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-4 pb-4 grid gap-3 sm:grid-cols-2">
            <Field label="Chủ đề / chương">
              <select disabled={contentLocked} value={question.topic_id || ''} onChange={(event) => update({ topic_id: event.target.value || null })} className={compactFieldClass}>
                <option value="">Chưa phân loại</option>
                {taxonomy.topics.map((topic) => <option key={topic.id} value={topic.id}>{taxonomyLabel(topic)}</option>)}
              </select>
            </Field>
            <Field label="Chuẩn đầu ra (CLO)">
              <select disabled={contentLocked} value={question.learning_outcome_id || ''} onChange={(event) => update({ learning_outcome_id: event.target.value || null })} className={compactFieldClass}>
                <option value="">Chưa phân loại</option>
                {taxonomy.outcomes.map((outcome) => <option key={outcome.id} value={outcome.id}>{taxonomyLabel(outcome)}</option>)}
              </select>
            </Field>
            <Field label="Mức Bloom">
              <select disabled={contentLocked} value={question.bloom_level || ''} onChange={(event) => update({ bloom_level: event.target.value || null })} className={compactFieldClass}>
                <option value="">Chưa phân loại</option>
                {BLOOM_LEVELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Độ khó">
              <select disabled={contentLocked} value={question.difficulty || ''} onChange={(event) => update({ difficulty: event.target.value || null })} className={compactFieldClass}>
                <option value="">Chưa phân loại</option>
                {DIFFICULTY_LEVELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            {taxonomy.topics.length + taxonomy.outcomes.length === 0 && <p className="sm:col-span-2 text-[11px] text-slate-400">Khóa học chưa có chủ đề/CLO. Thêm ở bước “Rà soát & phát hành” → “Ma trận đề & gói XML”.</p>}
          </div>
        </details>

        <details className="group rounded-2xl border border-slate-200/80 bg-white" open={Boolean(question.explanation)}>
          <summary className="cursor-pointer list-none px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
            <span className="flex items-center gap-2"><Lightbulb className="w-4 h-4 text-amber-500" /> Giải thích đáp án <span className="font-medium text-slate-400">(tùy chọn)</span></span>
            <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-4 pb-4">
            <textarea disabled={contentLocked} rows={3} aria-label={`Giải thích câu ${index + 1}`} value={question.explanation} onChange={(event) => update({ explanation: event.target.value })} placeholder="Giải thích hiện cho sinh viên khi xem lại bài (nếu chế độ kết quả cho phép)." className={`${compactFieldClass} resize-y`} />
          </div>
        </details>
      </div>
    </Card>
  );
}
