'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Code2, Image as ImageIcon, Loader2, Plus, Trash2, Type, UploadCloud } from 'lucide-react';
import { uploadFileApi } from '../lib/api';
import { normalizeQuestionContentBlocks, QuestionContentBlock, QuestionDraft, withQuestionContentBlocks } from '../lib/quiz-types';
import QuestionContentRenderer from './QuestionContentRenderer';
import { compactFieldClass, fieldClass, iconBtn, iconBtnDanger, SubHeading } from './quiz-builder/ui';

interface Props {
  question: QuestionDraft;
  disabled?: boolean;
  onChange: (question: QuestionDraft) => void;
}

const newId = (prefix: string) => `${prefix}-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

const CODE_LANGUAGES = [
  ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['python', 'Python'], ['java', 'Java'], ['c', 'C'], ['cpp', 'C++'],
  ['csharp', 'C#'], ['go', 'Go'], ['rust', 'Rust'], ['kotlin', 'Kotlin'], ['sql', 'SQL'], ['text', 'Văn bản thuần'],
] as const;

const BLOCK_META = {
  text: { label: 'Văn bản', icon: Type },
  image: { label: 'Hình ảnh', icon: ImageIcon },
  code: { label: 'Mã nguồn', icon: Code2 },
} as const;

export default function QuestionContentEditor({ question, disabled = false, onChange }: Props) {
  const blocks = normalizeQuestionContentBlocks(question.content, question.content_blocks);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const commit = (next: QuestionContentBlock[]) => onChange(withQuestionContentBlocks(question, next));
  const update = (index: number, nextBlock: QuestionContentBlock) => commit(blocks.map((block, blockIndex) => blockIndex === index ? nextBlock : block));
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  };
  const add = (type: QuestionContentBlock['type']) => {
    const block: QuestionContentBlock = type === 'text'
      ? { id: newId('text'), type, text: '' }
      : type === 'image'
        ? { id: newId('image'), type, url: '', alt: '' }
        : { id: newId('code'), type, language: 'javascript', code: '' };
    commit([...blocks, block]);
  };

  if (disabled) return <QuestionContentRenderer content={question.content} blocks={question.content_blocks} className="rounded-2xl bg-white p-4 border border-slate-200/80" />;

  const addButton = (type: QuestionContentBlock['type']) => {
    const { label, icon: Icon } = BLOCK_META[type];
    return <button key={type} type="button" onClick={() => add(type)} className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-[11px] font-bold text-slate-600 flex items-center gap-1.5 transition-colors"><Plus className="w-3 h-3 text-slate-400" /><Icon className="w-3.5 h-3.5" /> {label}</button>;
  };

  return <section className="space-y-3">
    <SubHeading action={<div className="flex flex-wrap gap-1.5">{(['text', 'image', 'code'] as const).map(addButton)}</div>}>Nội dung câu hỏi</SubHeading>

    {blocks.length === 0 && <button type="button" onClick={() => add('text')} className="w-full py-8 border-2 border-dashed border-slate-200 rounded-2xl text-xs font-bold text-slate-500 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/40 transition-colors"><Plus className="w-5 h-5 mx-auto mb-1" />Thêm nội dung câu hỏi</button>}
    {blocks.map((block, index) => {
      const { label, icon: Icon } = BLOCK_META[block.type];
      return <div key={block.id} className="rounded-2xl border border-slate-200/80 bg-white focus-within:border-brand-300 focus-within:ring-2 focus-within:ring-brand-500/10 transition-shadow">
        <div className="flex items-center justify-between gap-2 px-3 pt-2">
          <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400"><Icon className="w-3.5 h-3.5" /> {label}{blocks.length > 1 && ` ${index + 1}`}</span>
          <div className="flex items-center">
            <button type="button" disabled={index === 0} onClick={() => move(index, -1)} className={iconBtn} aria-label="Đưa khối lên"><ArrowUp className="w-3.5 h-3.5" /></button>
            <button type="button" disabled={index === blocks.length - 1} onClick={() => move(index, 1)} className={iconBtn} aria-label="Đưa khối xuống"><ArrowDown className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => commit(blocks.filter((_, blockIndex) => blockIndex !== index))} className={iconBtnDanger} aria-label="Xóa khối"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        </div>
        <div className="p-3 pt-2">
          {block.type === 'text' && <textarea rows={3} autoFocus={!block.text} value={block.text} onChange={(event) => update(index, { ...block, text: event.target.value })} placeholder="Nhập nội dung câu hỏi..." className={`${fieldClass} resize-y leading-relaxed`} />}
          {block.type === 'image' && <div className="space-y-2">
            {block.url && <div className="rounded-xl border border-slate-200 bg-slate-50 p-2"><img src={block.url} alt={block.alt || 'Xem trước'} className="max-h-56 mx-auto rounded-lg object-contain" /></div>}
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <input type="url" value={block.url} onChange={(event) => update(index, { ...block, url: event.target.value })} placeholder="Dán URL ảnh (https://...) hoặc tải ảnh lên" className={compactFieldClass} />
              <label className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5">{uploadingId === block.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />} Tải ảnh<input type="file" accept="image/*" className="hidden" disabled={uploadingId === block.id} onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 10 * 1024 * 1024) { setError('Ảnh không được vượt quá 10 MB.'); return; } setUploadingId(block.id); setError(''); try { const uploaded = await uploadFileApi(file, { folder: 'quiz-content', type: 'image' }); update(index, { ...block, url: uploaded.secure_url || uploaded.url, alt: block.alt || file.name }); } catch (uploadError: any) { setError(uploadError.message || 'Không thể tải ảnh.'); } finally { setUploadingId(null); } }} /></label>
            </div>
            <input value={block.alt || ''} onChange={(event) => update(index, { ...block, alt: event.target.value })} placeholder="Mô tả ảnh (hỗ trợ người dùng đọc màn hình)" className={compactFieldClass} />
          </div>}
          {block.type === 'code' && <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5">
              <select aria-label="Ngôn ngữ của đoạn mã" value={block.language} onChange={(event) => update(index, { ...block, language: event.target.value })} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/40">
                {CODE_LANGUAGES.some(([value]) => value === block.language) ? null : <option value={block.language}>{block.language}</option>}
                {CODE_LANGUAGES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
              <span className="text-[10px] font-semibold text-slate-500">Giữ nguyên thụt lề và xuống dòng</span>
            </div>
            <textarea rows={8} value={block.code} onChange={(event) => update(index, { ...block, code: event.target.value })} placeholder="Dán đoạn mã dùng trong đề bài..." spellCheck={false} className="block w-full resize-y bg-transparent p-3 font-mono text-xs leading-relaxed text-emerald-300 placeholder:text-slate-600 focus:outline-none" />
          </div>}
        </div>
      </div>;
    })}
    {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
  </section>;
}
