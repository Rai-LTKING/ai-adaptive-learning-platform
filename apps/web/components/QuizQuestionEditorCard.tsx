'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import { createEmptyQuestion, QUESTION_TYPE_OPTIONS, QuestionDraft, QuestionType } from '../lib/quiz-types';
import QuestionTypeEditor from './QuestionTypeEditor';
import QuestionContentEditor from './QuestionContentEditor';

interface Props {
  question: QuestionDraft;
  index: number;
  totalQuestions: number;
  layout: 'create' | 'edit';
  contentLocked?: boolean;
  onChange: (question: QuestionDraft) => void;
  onRemove: () => void;
}

export default function QuizQuestionEditorCard({
  question,
  index,
  totalQuestions,
  layout,
  contentLocked = false,
  onChange,
  onRemove,
}: Props) {
  const update = (patch: Partial<QuestionDraft>) => onChange({ ...question, ...patch });
  const changeType = (type: QuestionType) => onChange({ ...createEmptyQuestion(type), content: question.content, content_blocks: question.content_blocks, explanation: question.explanation, points: question.points, type });

  return (
    <article className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden">
      <header className="px-4 py-3 border-b bg-white flex items-center justify-between">
        <div className="flex items-center gap-2"><span className="w-6 h-6 rounded-lg bg-brand-600 text-white font-black flex items-center justify-center text-[10px]">{index + 1}</span><span className="font-black text-slate-800 text-xs">Câu {index + 1}</span></div>
        {(layout === 'edit' || totalQuestions > 1) && !contentLocked && <button type="button" onClick={onRemove} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg" title="Xóa câu hỏi"><Trash2 className="w-4 h-4" /></button>}
      </header>
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-2">
          <label className="text-[11px] font-bold text-slate-600">Loại câu hỏi<select disabled={contentLocked} value={question.type} onChange={(event) => changeType(event.target.value as QuestionType)} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-100">{QUESTION_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="text-[11px] font-bold text-slate-600">Điểm<input disabled={contentLocked} type="number" min="0.1" step="0.1" value={question.points} onChange={(event) => update({ points: Number(event.target.value) })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-100" /></label>
        </div>

        <QuestionContentEditor question={question} disabled={contentLocked} onChange={onChange} />

        <div className="pt-3 border-t">
          <p className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-500">{contentLocked ? 'Hiệu chỉnh đáp án' : 'Đáp án & chấm điểm'}</p>
          <QuestionTypeEditor question={question} answerOnly={contentLocked} onChange={onChange} />
          {contentLocked && <p className="mt-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">Nội dung và lựa chọn được khóa. Đáp án mới sẽ được lưu lịch sử và dùng để chấm lại các lượt đã nộp.</p>}
        </div>

        <details className="group rounded-xl border border-slate-200 bg-white"><summary className="cursor-pointer px-3 py-2 text-[11px] font-bold text-slate-600">Giải thích đáp án (tùy chọn)</summary><div className="px-3 pb-3"><textarea disabled={contentLocked} rows={2} aria-label={`Giải thích câu ${index + 1}`} value={question.explanation} onChange={(event) => update({ explanation: event.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-100" /></div></details>
      </div>
    </article>
  );
}
