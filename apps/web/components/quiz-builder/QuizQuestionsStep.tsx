'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BookCopy, Eye, FileUp, Library, ListOrdered, Loader2, PenLine, Plus, RotateCcw, Sparkles } from 'lucide-react';

import { validateQuizQuestions } from '../../lib/quiz-builder-validation';
import { createEmptyQuestion, QuestionDraft } from '../../lib/quiz-types';
import QuestionContentRenderer from '../QuestionContentRenderer';
import QuestionResponseInput from '../QuestionResponseInput';
import QuizQuestionEditorCard from '../QuizQuestionEditorCard';
import QuizTemplatePicker from '../QuizTemplatePicker';
import { Badge, btnPrimary, btnSecondary, Card, formatPoints, iconBtn, PillTabs } from './ui';
import { QUESTION_TYPE_LABEL, questionPreviewText, type QuizTaxonomy } from './taxonomy';

export type QuestionSource = 'editor' | 'bank';

interface Props {
  questions: QuestionDraft[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  source: QuestionSource;
  onSourceChange: (source: QuestionSource) => void;
  onAdd: () => void;
  onUpdate: (index: number, question: QuestionDraft) => void;
  onRemove: (index: number) => void;
  onDuplicate: (index: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onImportClick: () => void;
  importing: boolean;
  onUseTemplate: (templateId: string, replace: boolean) => Promise<void>;
  previewValue: any;
  onPreviewChange: (value: any) => void;
  taxonomy: QuizTaxonomy;
  isLocked: boolean;
  isPublished: boolean;
  questionCount: number;
  totalPoints: number;
  onAiClick?: () => void;
}

function previewQuestion(question: QuestionDraft) {
  return {
    ...question,
    contentBlocks: question.content_blocks,
    interactionConfig: question.interaction_config,
    options: question.options.map((option, index) => ({
      id: option.id,
      originalLetter: option.id,
      displayLetter: String.fromCharCode(65 + index),
      rawText: option.text,
      cleanedText: option.text,
      imageUrl: option.imageUrl,
    })),
  };
}

export default function QuizQuestionsStep(props: Props) {
  const { questions, selectedIndex, onSelect, source, onSourceChange, onAdd, onImportClick, importing, onUseTemplate, isLocked, isPublished, questionCount, totalPoints, onAiClick } = props;
  const aiButton = onAiClick && (
    <button type="button" disabled={isLocked || isPublished} onClick={onAiClick} className={btnSecondary} title={isPublished ? 'Quiz đã công bố: chỉ thêm câu AI vào quiz nháp.' : 'AI soạn câu hỏi từ bài học / chủ đề, bạn chọn câu muốn dùng'}>
      <Sparkles className="w-4 h-4 text-violet-600" /> Tạo câu hỏi bằng AI
    </button>
  );
  const issues = useMemo(() => questions.map((question) => validateQuizQuestions([question]).map((issue) => {
    const text = issue.replace(/^Câu 1:? /, '').replace(/\.$/, '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  })), [questions]);
  const readyCount = issues.filter((list) => list.length === 0).length;

  return (
    <div className="space-y-5">
      <Card className="px-4 py-3 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3" as="div">
        <PillTabs value={source} onChange={onSourceChange} items={[{ value: 'editor', label: 'Soạn trực tiếp', icon: PenLine, count: questions.length }, { value: 'bank', label: 'Ngân hàng đề', icon: Library }]} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 mr-1"><strong className="text-slate-800">{questionCount}</strong> câu · <strong className="text-slate-800">{formatPoints(totalPoints)}</strong> điểm{readyCount < questions.length ? <> · <strong className="text-amber-600">{questions.length - readyCount}</strong> câu chưa xong</> : null}</span>
          <button type="button" disabled={isLocked || importing} onClick={onImportClick} className={btnSecondary} title="DOCX, TXT, CSV hoặc JSON">
            {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />} Nhập tệp
          </button>
          {aiButton}
        </div>
      </Card>

      {source === 'bank' ? (
        <Card className="overflow-hidden"><QuizTemplatePicker onUse={onUseTemplate} disabledReason={isPublished ? 'Quiz đã phát hành: tạo quiz mới để dùng đề khác.' : undefined} /></Card>
      ) : questions.length === 0 ? (
        <Card className="p-10 sm:p-14 text-center border-dashed">
          <span className="w-14 h-14 mx-auto rounded-3xl bg-brand-50 text-brand-600 grid place-items-center"><ListOrdered className="w-7 h-7" /></span>
          <h2 className="mt-4 text-lg font-bold text-slate-900">Chưa có câu hỏi</h2>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={onAdd} className={btnPrimary}><Plus className="w-4 h-4" /> Thêm câu hỏi</button>
            <button type="button" onClick={onImportClick} disabled={isLocked || importing} className={btnSecondary}><FileUp className="w-4 h-4" /> Nhập tệp</button>
            <button type="button" onClick={() => onSourceChange('bank')} className={btnSecondary}><BookCopy className="w-4 h-4" /> Chọn từ ngân hàng</button>
            {aiButton}
          </div>
        </Card>
      ) : (
        <EditorWorkspace {...props} issues={issues} />
      )}
    </div>
  );
}

function EditorWorkspace({ questions, selectedIndex, onSelect, onAdd, onUpdate, onRemove, onDuplicate, onMove, previewValue, onPreviewChange, taxonomy, isLocked, issues }: Props & { issues: string[][] }) {
  const index = Math.min(selectedIndex, questions.length - 1);
  const current = questions[index] || createEmptyQuestion();
  const previewKey = `${current.client_key}:${current.type}`;

  useEffect(() => { onPreviewChange({}); }, [previewKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Màn < 1536px: soạn và xem trước dùng chung chỗ (nút chuyển); màn rất rộng: cột xem trước cố định bên phải.
  const [showPreview, setShowPreview] = useState(false);

  const preview = (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-500">Câu {index + 1}</span>
        <span className="flex items-center gap-2">
          <Badge tone="brand">{current.points} điểm</Badge>
          <button type="button" onClick={() => onPreviewChange({})} className={iconBtn} title="Xóa câu trả lời thử" aria-label="Xóa câu trả lời thử"><RotateCcw className="w-4 h-4" /></button>
        </span>
      </div>
      {questionPreviewText(current) ? <QuestionContentRenderer content={current.content} blocks={current.content_blocks} /> : <p className="text-sm italic text-slate-500">Chưa có nội dung.</p>}
      <QuestionResponseInput question={previewQuestion(current)} value={previewValue} onChange={onPreviewChange} />
    </div>
  );

  return (
    <div className="grid gap-5 items-start lg:grid-cols-[280px_minmax(0,1fr)] 2xl:grid-cols-[280px_minmax(0,1fr)_360px] animate-fade-up">
      <Card as="aside" className="p-3 lg:sticky lg:top-44">
        <div className="flex items-center justify-between px-1.5 pb-2">
          <span className="text-xs font-bold text-slate-800">Danh sách câu hỏi</span>
          <button type="button" disabled={isLocked} onClick={onAdd} className={`${iconBtn} bg-brand-50 text-brand-600 hover:bg-brand-100 hover:text-brand-700`} aria-label="Thêm câu hỏi" title="Thêm câu hỏi"><Plus className="w-4 h-4" /></button>
        </div>
        <ol className="space-y-1 max-h-64 lg:max-h-[calc(100vh-17rem)] overflow-y-auto pr-0.5">
          {questions.map((question, itemIndex) => {
            const selected = itemIndex === index;
            const ok = issues[itemIndex]?.length === 0;
            const preview = questionPreviewText(question);
            return (
              <li key={question.client_key}>
                <button type="button" onClick={() => onSelect(itemIndex)} aria-current={selected ? 'true' : undefined} className={`w-full flex items-start gap-2.5 rounded-2xl border p-2.5 text-left transition-ui ${selected ? 'border-brand-300 bg-brand-50 ring-2 ring-brand-500/10' : 'border-transparent hover:bg-slate-50'}`}>
                  <span className={`w-7 h-7 shrink-0 rounded-xl grid place-items-center text-xs font-bold ${selected ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{itemIndex + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-500"><span className="truncate">{QUESTION_TYPE_LABEL.get(question.type) || question.type}</span><span className="shrink-0 normal-case">· {question.points}đ</span>{question.is_ai_generated && <span className="shrink-0 rounded bg-violet-100 px-1 text-violet-700" title="Câu do AI soạn">AI</span>}</span>
                    <span className={`block truncate text-xs font-semibold ${preview ? 'text-slate-800' : 'text-slate-500 italic'}`}>{preview || 'Chưa có nội dung'}</span>
                  </span>
                  <span className={`mt-1 w-2 h-2 shrink-0 rounded-full ${ok ? 'bg-emerald-500' : 'bg-amber-400'}`} title={ok ? 'Câu hỏi hoàn chỉnh' : 'Câu hỏi chưa hoàn chỉnh'} />
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" disabled={isLocked} onClick={onAdd} className="mt-2 w-full rounded-2xl border-2 border-dashed border-slate-200 py-2.5 text-xs font-bold text-slate-500 hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-700 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"><Plus className="w-4 h-4" /> Thêm câu hỏi</button>
      </Card>

      <div className="min-w-0 space-y-3">
        {/* Chuyển Soạn ⇄ Xem trước (ẩn khi đã có cột xem trước cố định) */}
        <div role="tablist" aria-label="Chế độ" className="2xl:hidden inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
          {([['edit', 'Soạn câu hỏi', PenLine], ['preview', 'Xem trước', Eye]] as const).map(([value, label, Icon]) => {
            const active = (value === 'preview') === showPreview;
            return (
              <button key={value} type="button" role="tab" aria-selected={active} onClick={() => setShowPreview(value === 'preview')} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition-ui ${active ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            );
          })}
        </div>
        {showPreview && <Card className="p-5 2xl:hidden">{preview}</Card>}
        <div className={showPreview ? 'hidden 2xl:block space-y-3' : 'space-y-3'}>
        {current.is_ai_generated && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50/60 px-4 py-2.5 text-xs text-violet-900">
            <span className="font-bold">Câu do AI soạn</span> — kiểm tra đáp án trước khi phát hành.
            {current.ai_source?.title && <> Nguồn: <strong>{current.ai_source.title}{current.ai_source.page ? `, trang ${current.ai_source.page}` : ''}</strong>{current.ai_source.snippet ? ` — “${current.ai_source.snippet.slice(0, 160)}…”` : ''}</>}
          </div>
        )}
        <QuizQuestionEditorCard
          question={current}
          index={index}
          totalQuestions={questions.length}
          layout="create"
          contentLocked={false}
          issues={issues[index] || []}
          taxonomy={taxonomy}
          onChange={(question) => onUpdate(index, question)}
          onRemove={() => onRemove(index)}
          onDuplicate={() => onDuplicate(index)}
          onMoveUp={() => onMove(index, -1)}
          onMoveDown={() => onMove(index, 1)}
        />
        </div>
      </div>

      <Card as="aside" className="hidden 2xl:block p-5 space-y-4 2xl:sticky 2xl:top-44">
        <span className="text-xs font-bold text-slate-800 flex items-center gap-2"><Eye className="w-4 h-4 text-emerald-600" /> Xem trước</span>
        {preview}
      </Card>
    </div>
  );
}
