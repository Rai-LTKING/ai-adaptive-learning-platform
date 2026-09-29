'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Code2, Image as ImageIcon, Loader2, Plus, Trash2, Type, UploadCloud } from 'lucide-react';
import { uploadFileApi } from '../lib/api';
import { normalizeQuestionContentBlocks, QuestionContentBlock, QuestionDraft, withQuestionContentBlocks } from '../lib/quiz-types';
import QuestionContentRenderer from './QuestionContentRenderer';

interface Props {
  question: QuestionDraft;
  disabled?: boolean;
  onChange: (question: QuestionDraft) => void;
}

const newId = (prefix: string) => `${prefix}-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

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

  if (disabled) return <QuestionContentRenderer content={question.content} blocks={question.content_blocks} className="rounded-2xl bg-white p-4 border" />;

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-[11px] font-black uppercase tracking-wide text-slate-500">Nội dung câu hỏi</span>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => add('text')} className="px-2.5 py-1.5 rounded-lg border bg-white text-[11px] font-bold flex items-center gap-1"><Type className="w-3.5 h-3.5" /> Văn bản</button>
        <button type="button" onClick={() => add('image')} className="px-2.5 py-1.5 rounded-lg border bg-white text-[11px] font-bold flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5" /> Ảnh</button>
        <button type="button" onClick={() => add('code')} className="px-2.5 py-1.5 rounded-lg border bg-white text-[11px] font-bold flex items-center gap-1"><Code2 className="w-3.5 h-3.5" /> Mã nguồn</button>
      </div>
    </div>

    {blocks.length === 0 && <button type="button" onClick={() => add('text')} className="w-full py-8 border-2 border-dashed rounded-2xl text-slate-500 hover:border-brand-300 hover:text-brand-700"><Plus className="w-5 h-5 mx-auto mb-1" />Thêm nội dung</button>}
    {blocks.map((block, index) => <div key={block.id} className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
      <div className="flex items-center justify-between"><span className="text-[10px] font-black uppercase text-slate-400">{block.type === 'text' ? 'Văn bản' : block.type === 'image' ? 'Hình ảnh' : 'Mã nguồn'}</span><div className="flex items-center gap-1"><button type="button" disabled={index === 0} onClick={() => move(index, -1)} className="p-1 text-slate-400 disabled:opacity-30" aria-label="Đưa khối lên"><ArrowUp className="w-3.5 h-3.5" /></button><button type="button" disabled={index === blocks.length - 1} onClick={() => move(index, 1)} className="p-1 text-slate-400 disabled:opacity-30" aria-label="Đưa khối xuống"><ArrowDown className="w-3.5 h-3.5" /></button><button type="button" onClick={() => commit(blocks.filter((_, blockIndex) => blockIndex !== index))} className="p-1 text-rose-500" aria-label="Xóa khối"><Trash2 className="w-3.5 h-3.5" /></button></div></div>
      {block.type === 'text' && <textarea rows={3} autoFocus={!block.text} value={block.text} onChange={(event) => update(index, { ...block, text: event.target.value })} placeholder="Nhập nội dung câu hỏi..." className="w-full resize-y px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200" />}
      {block.type === 'image' && <div className="space-y-2">{block.url && <img src={block.url} alt={block.alt || 'Xem trước'} className="max-h-56 rounded-xl border object-contain" />}<div className="grid sm:grid-cols-[1fr_auto] gap-2"><input type="url" value={block.url} onChange={(event) => update(index, { ...block, url: event.target.value })} placeholder="Dán URL ảnh hoặc tải ảnh lên" className="px-3 py-2 rounded-xl border text-xs" /><label className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5">{uploadingId === block.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />} Tải ảnh<input type="file" accept="image/*" className="hidden" disabled={uploadingId === block.id} onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 10 * 1024 * 1024) { setError('Ảnh không được vượt quá 10 MB.'); return; } setUploadingId(block.id); setError(''); try { const uploaded = await uploadFileApi(file, { folder: 'quiz-content', type: 'image' }); update(index, { ...block, url: uploaded.secure_url || uploaded.url, alt: block.alt || file.name }); } catch (uploadError: any) { setError(uploadError.message || 'Không thể tải ảnh.'); } finally { setUploadingId(null); } }} /></label></div><input value={block.alt || ''} onChange={(event) => update(index, { ...block, alt: event.target.value })} placeholder="Mô tả ảnh (hỗ trợ người dùng đọc màn hình)" className="w-full px-3 py-2 rounded-xl border text-xs" /></div>}
      {block.type === 'code' && <div className="space-y-2"><select value={block.language} onChange={(event) => update(index, { ...block, language: event.target.value })} className="px-3 py-2 rounded-xl border bg-white text-xs"><option value="javascript">JavaScript</option><option value="typescript">TypeScript</option><option value="java">Java</option><option value="python">Python</option><option value="cpp">C++</option><option value="csharp">C#</option><option value="go">Go</option><option value="sql">SQL</option><option value="text">Plain text</option></select><textarea rows={7} value={block.code} onChange={(event) => update(index, { ...block, code: event.target.value })} placeholder="Dán đoạn mã dùng trong đề bài..." spellCheck={false} className="w-full resize-y rounded-xl bg-slate-950 p-3 font-mono text-xs text-emerald-300 focus:outline-none focus:ring-2 focus:ring-brand-300" /></div>}
    </div>)}
    {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
  </div>;
}
