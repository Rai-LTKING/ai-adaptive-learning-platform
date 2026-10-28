'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Star, UploadCloud } from 'lucide-react';
import { uploadFileApi } from '../lib/api';
import { notify } from '../lib/notify';

interface Option { id: string; originalLetter?: string; displayLetter: string; cleanedText: string; rawText: string; imageUrl?: string }
interface Props {
  question: any;
  value: any;
  onChange: (value: any) => void;
  disabled?: boolean;
}

export default function QuestionResponseInput({ question, value, onChange, disabled }: Props) {
  const [uploading, setUploading] = useState(false);
  const type = question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type;
  const options: Option[] = question.options || [];
  const config = question.interactionConfig || {};

  if (type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE' || type === 'IMAGE_CHOICE') {
    const multiple = type === 'MULTIPLE_CHOICE' || (type === 'IMAGE_CHOICE' && config.selectionMode === 'MULTIPLE');
    const selected: string[] = multiple ? value?.optionIds || [] : value?.optionId ? [value.optionId] : [];
    return <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{options.map((option) => {
      const checked = selected.includes(option.id);
      return <button key={option.id} type="button" role={multiple ? 'checkbox' : 'radio'} aria-checked={checked} disabled={disabled} onClick={() => onChange(multiple ? { optionIds: checked ? selected.filter((id) => id !== option.id) : [...selected, option.id] } : { optionId: option.id })} className={`p-3 rounded-2xl border text-left transition-ui duration-150 ${checked ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-200' : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-slate-50'}`}>
        {option.imageUrl && <img src={option.imageUrl} alt={option.cleanedText} className="w-full h-32 object-contain rounded-xl mb-2" />}
        <span className="font-bold text-sm">{option.displayLetter}. {option.cleanedText}</span>{checked && <Check className="inline w-4 h-4 ml-2 text-brand-600" />}
      </button>;
    })}</div>;
  }

  if (type === 'TRUE_FALSE' || type === 'YES_NO') {
    const choices = type === 'TRUE_FALSE' ? [['true', 'Đúng'], ['false', 'Sai']] : [['yes', 'Có'], ['no', 'Không']];
    return <div className="grid grid-cols-2 gap-3">{choices.map(([id, label]) => <button key={id} type="button" disabled={disabled} onClick={() => onChange({ value: id })} className={`p-4 rounded-2xl border font-bold transition-ui duration-150 ${value?.value === id ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-200' : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50'}`}>{label}</button>)}</div>;
  }

  if (type === 'SHORT_ANSWER' || type === 'ESSAY') {
    return <textarea rows={type === 'ESSAY' ? 8 : 2} disabled={disabled} value={value?.text || ''} onChange={(event) => onChange({ text: event.target.value })} placeholder={type === 'ESSAY' ? 'Nhập bài tự luận...' : 'Nhập câu trả lời...'} className="w-full px-4 py-3 rounded-2xl border border-slate-200 focus:ring-2 focus:ring-brand-200 outline-none" />;
  }

  if (type === 'FILL_BLANK') {
    const blanks = question.interactionConfig?.blanks || [{ id: 'blank-1', label: 'Chỗ trống 1' }];
    return <div className="space-y-2">{blanks.map((blank: any, index: number) => <label key={blank.id} className="block text-xs font-bold text-slate-600">{blank.label || `Chỗ trống ${index + 1}`}<input disabled={disabled} value={value?.blanks?.[blank.id] || ''} onChange={(event) => onChange({ blanks: { ...(value?.blanks || {}), [blank.id]: event.target.value } })} className="mt-1 w-full px-3 py-2 border rounded-xl font-normal" /></label>)}</div>;
  }

  if (type === 'NUMERIC') {
    return <div className="flex gap-2"><input type="number" step="any" disabled={disabled} value={value?.value ?? ''} onChange={(event) => onChange({ ...value, value: Number(event.target.value) })} className="flex-1 px-4 py-3 border rounded-2xl" placeholder="Nhập số" />{question.answerKey?.unit && <input disabled={disabled} value={value?.unit || ''} onChange={(event) => onChange({ ...value, unit: event.target.value })} className="w-28 px-3 py-3 border rounded-2xl" placeholder="Đơn vị" />}</div>;
  }

  if (type === 'DROPDOWN') {
    if (Array.isArray(config.blanks) && config.blanks.length > 0) {
      return <div className="space-y-3">{config.blanks.map((blank: any, index: number) => <label key={blank.id} className="block text-xs font-bold text-slate-600">{blank.label || `Lựa chọn ${index + 1}`}<select disabled={disabled} value={value?.selections?.[blank.id] || ''} onChange={(event) => onChange({ selections: { ...(value?.selections || {}), [blank.id]: event.target.value } })} className="mt-1 w-full px-4 py-3 border rounded-2xl bg-white"><option value="">-- Chọn đáp án --</option>{(blank.options || []).map((option: any) => <option key={option.id} value={option.id}>{option.text}</option>)}</select></label>)}</div>;
    }
    return <select disabled={disabled} value={value?.optionId || ''} onChange={(event) => onChange({ optionId: event.target.value })} className="w-full px-4 py-3 border rounded-2xl bg-white"><option value="">-- Chọn đáp án --</option>{options.map((option) => <option key={option.id} value={option.id}>{option.cleanedText}</option>)}</select>;
  }

  if (type === 'MATCHING') {
    const legacyPairs = config.pairs || [];
    const leftItems = config.leftItems || legacyPairs.map((pair: any) => ({ id: pair.leftId, text: pair.leftText }));
    const rightItems = config.rightItems || legacyPairs.map((pair: any) => ({ id: pair.rightId, text: pair.rightText }));
    const current = new Map<string, string>((value?.pairs || []).map((pair: any) => [String(pair.leftId), String(pair.rightId)]));
    return <div className="space-y-2">{leftItems.map((item: any) => <div key={item.id} className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center"><span className="p-3 bg-slate-50 rounded-xl font-semibold text-sm">{item.text}</span><select aria-label={`Ghép ${item.text}`} disabled={disabled} value={current.get(item.id) || ''} onChange={(event) => { current.set(item.id, event.target.value); onChange({ pairs: Array.from(current.entries()).map(([leftId, rightId]) => ({ leftId, rightId })) }); }} className="p-3 border rounded-xl bg-white"><option value="">-- Ghép với --</option>{rightItems.map((target: any) => <option key={target.id} value={target.id}>{target.text}</option>)}</select></div>)}</div>;
  }

  if (type === 'DRAG_DROP') {
    const items = config.items || [];
    const zones = config.zones || [];
    const current = new Map<string, string>((value?.placements || []).map((placement: any) => [String(placement.itemId), String(placement.zoneId)]));
    return <div className="space-y-2">{items.map((item: any) => <div key={item.id} className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center"><span className="p-3 bg-indigo-50 rounded-xl font-semibold text-sm">{item.text}</span><select aria-label={`Vùng thả cho ${item.text}`} disabled={disabled} value={current.get(item.id) || ''} onChange={(event) => { current.set(item.id, event.target.value); onChange({ placements: Array.from(current.entries()).map(([itemId, zoneId]) => ({ itemId, zoneId })) }); }} className="p-3 border rounded-xl bg-white"><option value="">-- Chọn vùng đích --</option>{zones.map((zone: any) => <option key={zone.id} value={zone.id}>{zone.text}</option>)}</select></div>)}</div>;
  }

  if (type === 'ORDERING') {
    const initial = (config.items || options.map((option) => ({ id: option.id, text: option.cleanedText })));
    const order: string[] = value?.order?.length ? value.order : initial.map((item: any) => item.id);
    const byId = new Map(initial.map((item: any) => [item.id, item.text]));
    const move = (index: number, delta: number) => { const next = [...order]; const target = index + delta; if (target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; onChange({ order: next }); };
    return <div className="space-y-2">{order.map((id, index) => <div key={id} className="flex items-center gap-2 p-3 border rounded-xl"><span className="w-6 font-bold">{index + 1}</span><span className="flex-1">{String(byId.get(id) || id)}</span><button type="button" disabled={disabled || index === 0} onClick={() => move(index, -1)}><ArrowUp className="w-4 h-4" /></button><button type="button" disabled={disabled || index === order.length - 1} onClick={() => move(index, 1)}><ArrowDown className="w-4 h-4" /></button></div>)}</div>;
  }

  if (type === 'RATING') {
    const min = Number(config.min ?? 1); const max = Number(config.max ?? 5);
    return <div className="flex gap-2 flex-wrap">{Array.from({ length: max - min + 1 }, (_, index) => min + index).map((rating) => <button key={rating} type="button" disabled={disabled} onClick={() => onChange({ value: rating })} className={`w-12 h-12 rounded-xl border font-bold ${value?.value === rating ? 'bg-amber-400 border-amber-500' : 'bg-white border-slate-200'}`}><span className="inline-flex items-center gap-0.5">{rating}<Star className="w-3.5 h-3.5" aria-hidden /></span></button>)}</div>;
  }

  if (type === 'LIKERT') {
    const levels = config.levels || ['Rất không đồng ý', 'Không đồng ý', 'Trung lập', 'Đồng ý', 'Rất đồng ý'];
    return <div className="space-y-4">{(config.statements || [{ id: 'statement-1', text: question.content }]).map((statement: any, index: number) => { const id = statement.id || `statement-${index + 1}`; const text = typeof statement === 'string' ? statement : statement.text; return <div key={id}><p className="text-sm font-semibold mb-2">{text}</p><div className="flex flex-wrap gap-2">{levels.map((level: any) => { const levelId = typeof level === 'string' ? level : level.id; const levelText = typeof level === 'string' ? level : level.text; return <button key={levelId} type="button" disabled={disabled} onClick={() => onChange({ responses: { ...(value?.responses || {}), [id]: levelId } })} className={`px-3 py-2 rounded-xl border text-xs transition-ui duration-150 ${value?.responses?.[id] === levelId ? 'bg-brand-50 border-brand-600' : 'border-slate-200 hover:border-brand-300'}`}>{levelText}</button>; })}</div></div>; })}</div>;
  }

  if (type === 'HOTSPOT') {
    const points = value?.points || (value?.point ? [value.point] : []);
    return <div><img src={config.imageUrl} alt={config.imageAlt || 'Ảnh chọn vùng trả lời'} className="max-w-full rounded-2xl border cursor-crosshair" onClick={(event) => { if (disabled) return; const rect = event.currentTarget.getBoundingClientRect(); const point = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }; onChange(config.selectionMode === 'MULTIPLE' ? { points: [...points, point] } : { point }); }} /><div className="mt-2 flex items-center justify-between text-xs text-slate-500"><span>{points.length ? `Đã chọn ${points.length} vị trí` : 'Nhấp vào vị trí trả lời trên hình.'}</span>{points.length > 0 && <button type="button" disabled={disabled} onClick={() => onChange({ points: [] })} className="font-bold text-rose-600">Xóa lựa chọn</button>}</div></div>;
  }

  if (type === 'CODE') {
    const languages = config.languages || [config.language || 'java'];
    const selectedLanguage = value?.language || languages[0] || 'java';
    return <div className="space-y-2"><select disabled={disabled} value={selectedLanguage} onChange={(event) => onChange({ ...value, language: event.target.value })} className="px-3 py-2 border rounded-xl bg-white">{languages.map((language: string) => <option key={language} value={language}>{language}</option>)}</select><textarea disabled={disabled} rows={12} value={value?.code ?? config.starterCode ?? ''} onChange={(event) => onChange({ ...value, code: event.target.value, language: selectedLanguage })} className="w-full p-4 bg-slate-950 text-emerald-300 rounded-2xl font-mono text-sm" placeholder="Viết code tại đây..." /></div>;
  }

  if (type === 'FILE_UPLOAD') {
    return <label className="flex flex-col items-center gap-2 p-6 border-2 border-dashed rounded-2xl cursor-pointer"><UploadCloud className="w-7 h-7 text-brand-600" /><span className="text-sm font-bold">{uploading ? 'Đang tải file...' : value?.fileName || 'Chọn file bài làm'}</span><span className="text-xs text-slate-500">Tối đa {config.maxSizeMb || 25} MB · {(config.allowedExtensions || []).join(', ')}</span><input type="file" disabled={disabled || uploading} className="hidden" accept={(config.allowedExtensions || []).map((ext: string) => `.${ext}`).join(',')} onChange={async (event) => {
      const file = event.target.files?.[0]; if (!file) return;
      const maxBytes = Number(config.maxSizeMb || 25) * 1024 * 1024;
      const extension = file.name.split('.').pop()?.toLowerCase() || '';
      const allowed = (config.allowedExtensions || []).map((item: string) => item.replace(/^\./, '').toLowerCase());
      if (file.size > maxBytes) { notify.error(`Tệp vượt quá ${config.maxSizeMb || 25} MB.`); event.target.value = ''; return; }
      if (allowed.length && !allowed.includes(extension)) { notify.error(`Không nhận tệp .${extension || '?'}.`); event.target.value = ''; return; }
      setUploading(true); try { const uploaded = await uploadFileApi(file, { folder: 'quiz-submissions' }); onChange({ fileUrl: uploaded.secure_url, fileName: file.name, mimeType: file.type, size: file.size }); } finally { setUploading(false); }
    }} /></label>;
  }

  return <input disabled={disabled} value={value?.text || ''} onChange={(event) => onChange({ text: event.target.value })} className="w-full px-4 py-3 border rounded-2xl" />;
}
