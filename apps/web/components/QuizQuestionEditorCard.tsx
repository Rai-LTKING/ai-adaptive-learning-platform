'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import { QuestionDraft } from '../lib/quiz-types';
import QuestionTypeEditor from './QuestionTypeEditor';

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
  const contentLabel = `Nội dung câu hỏi ${index + 1}`;

  if (layout === 'edit') {
    return (
      <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition-colors space-y-3">
        <div className="flex items-start justify-between gap-3">
          <span className="w-7 h-7 rounded-xl bg-brand-600 text-white font-black flex items-center justify-center text-xs shrink-0 shadow-xs">
            {index + 1}
          </span>
          <div className="flex-1">
            <input
              type="text"
              required
              aria-label={contentLabel}
              placeholder={`${contentLabel}...`}
              value={question.content}
              onChange={(event) => update({ content: event.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
          <button type="button" onClick={onRemove} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors shrink-0" title="Xóa câu hỏi">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {!contentLocked ? (
          <div className="pl-10"><QuestionTypeEditor question={question} onChange={onChange} /></div>
        ) : (
          <div className="pl-10 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
            Quiz đã phát hành: nội dung được khóa để bảo toàn lịch sử bài làm. Có thể sửa đáp án sai bằng chức năng hiệu chỉnh đáp án.
          </div>
        )}

        <div className="pl-10">
          <input type="text" aria-label={`Giải thích câu ${index + 1}`} placeholder="Giải thích lý do đáp án đúng (tùy chọn)..." value={question.explanation} onChange={(event) => update({ explanation: event.target.value })} className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px]" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-black text-slate-800 text-xs flex items-center gap-1.5">
          <span className="w-5 h-5 rounded-full bg-brand-600 text-white flex items-center justify-center text-[10px]">{index + 1}</span>
          Câu hỏi {index + 1}
        </span>
        {totalQuestions > 1 && <button type="button" onClick={onRemove} className="text-rose-500 hover:text-rose-700 p-1 rounded-lg hover:bg-rose-50" title="Xóa câu hỏi này"><Trash2 className="w-4 h-4" /></button>}
      </div>
      <textarea rows={2} required aria-label={contentLabel} placeholder={`${contentLabel}...`} value={question.content} onChange={(event) => update({ content: event.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 font-medium" />
      <QuestionTypeEditor question={question} onChange={onChange} />
      <input type="text" aria-label={`Giải thích câu ${index + 1}`} placeholder="Giải thích lý do đáp án đúng (tùy chọn)..." value={question.explanation} onChange={(event) => update({ explanation: event.target.value })} className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px]" />
    </div>
  );
}
