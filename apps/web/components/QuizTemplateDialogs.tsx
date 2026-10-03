'use client';

import React, { useEffect, useState } from 'react';
import { BookCopy, FileUp, Loader2, X } from 'lucide-react';
import { fetchApi, uploadQuizTemplateXmlApi } from '../lib/api';
import { btnPrimary, Field, fieldClass } from './quiz-builder/ui';

export type TemplateVisibility = 'PRIVATE' | 'RESTRICTED' | 'PUBLIC';

interface QuizSource {
  id: string;
  label: string;
  title: string;
}

const VISIBILITY_OPTIONS: ReadonlyArray<[TemplateVisibility, string]> = [
  ['PRIVATE', 'Riêng tư – chỉ mình tôi'],
  ['RESTRICTED', 'Theo link/danh sách'],
  ['PUBLIC', 'Công khai cho giảng viên'],
];

function DialogShell({ title, description, icon: Icon, onClose, children, footer }: { title: string; description: string; icon: typeof BookCopy; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label={title} className="bg-white w-full max-w-lg rounded-3xl border border-slate-200/80 shadow-xl overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-6 pt-6">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 shrink-0 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center"><Icon className="w-5 h-5" /></span>
          <div><h2 className="text-lg font-black text-slate-900">{title}</h2><p className="mt-0.5 text-xs text-slate-500">{description}</p></div>
        </div>
        <button type="button" onClick={onClose} aria-label="Đóng" className="w-8 h-8 rounded-xl grid place-items-center text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="w-4 h-4" /></button>
      </div>
      <div className="px-6 py-5 space-y-4">{children}</div>
      <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4">{footer}</div>
    </div>
  </div>;
}

export function QuizTemplateSaveDialog({ open, onClose, quizId, defaultTitle, sources = [], onSaved, onError }: {
  open: boolean;
  onClose: () => void;
  quizId?: string;
  defaultTitle?: string;
  sources?: QuizSource[];
  onSaved?: (template: any, updated: boolean) => void | Promise<void>;
  onError?: (message: string) => void;
}) {
  const [selectedQuiz, setSelectedQuiz] = useState(quizId || '');
  const [title, setTitle] = useState(defaultTitle || '');
  const [visibility, setVisibility] = useState<TemplateVisibility>('PRIVATE');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedQuiz(quizId || '');
    setTitle(defaultTitle || sources.find((source) => source.id === quizId)?.title || '');
    setVisibility('PRIVATE');
  }, [open, quizId, defaultTitle]);
  if (!open) return null;

  const save = async () => {
    if (!selectedQuiz || title.trim().length < 3) return onError?.('Hãy chọn quiz và nhập tên đề ít nhất 3 ký tự.');
    setBusy(true);
    try {
      const response = await fetchApi('/quiz-templates', {
        method: 'POST',
        body: JSON.stringify({ quiz_id: selectedQuiz, title: title.trim(), visibility, tags: [] }),
      });
      await onSaved?.(response.data.template, Boolean(response.data.updated));
      onClose();
    } catch (error: any) {
      onError?.(error.message || 'Không thể lưu đề vào ngân hàng XML.');
    } finally {
      setBusy(false);
    }
  };

  return <DialogShell title="Lưu vào ngân hàng đề XML" description="Nếu quiz đã được lưu trước đó, thao tác này sẽ tạo version XML mới thay vì tạo bản trùng." icon={BookCopy} onClose={onClose} footer={<>
    <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-2xl text-xs font-bold text-slate-600 hover:bg-slate-100">Hủy</button>
    <button type="button" disabled={busy} onClick={() => void save()} className={btnPrimary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? 'Đang lưu...' : 'Lưu đề'}</button>
  </>}>
    {sources.length > 0 && <Field label="Quiz nguồn"><select value={selectedQuiz} onChange={(event) => { setSelectedQuiz(event.target.value); const selected = sources.find((source) => source.id === event.target.value); if (selected) setTitle(selected.title); }} className={fieldClass}><option value="">-- Chọn quiz --</option>{sources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}</select></Field>}
    <Field label="Tên đề"><input value={title} onChange={(event) => setTitle(event.target.value)} className={fieldClass} /></Field>
    <Field label="Quyền chia sẻ"><select value={visibility} onChange={(event) => setVisibility(event.target.value as TemplateVisibility)} className={fieldClass}>{VISIBILITY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
  </DialogShell>;
}

export function QuizTemplateImportDialog({ open, file, onClose, onImported, onError }: {
  open: boolean;
  file: File | null;
  onClose: () => void;
  onImported?: () => void | Promise<void>;
  onError?: (message: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [visibility, setVisibility] = useState<TemplateVisibility>('PRIVATE');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTitle(file?.name.replace(/\.xml$/i, '') || '');
    setSubject('');
    setVisibility('PRIVATE');
  }, [open, file]);
  if (!open) return null;
  const submit = async () => {
    if (!file) return onError?.('Hãy chọn một tệp XML.');
    setBusy(true);
    try {
      const normalizedTitle = title.trim();
      await uploadQuizTemplateXmlApi(file, { title: normalizedTitle.length >= 3 ? normalizedTitle : undefined, subject: subject.trim() || undefined, visibility });
      await onImported?.();
      onClose();
    } catch (error: any) {
      onError?.(error.message || 'Không thể import XML vào ngân hàng đề.');
    } finally { setBusy(false); }
  };
  return <DialogShell title="Import đề XML" description="Hệ thống kiểm tra schema, câu hỏi và đáp án trước khi lưu." icon={FileUp} onClose={onClose} footer={<>
    <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-2xl text-xs font-bold text-slate-600 hover:bg-slate-100">Hủy</button>
    <button type="button" disabled={busy} onClick={() => void submit()} className={btnPrimary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? 'Đang kiểm tra...' : 'Import XML'}</button>
  </>}>
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700 flex items-center gap-2"><FileUp className="w-4 h-4 text-brand-600" /><span className="truncate">{file?.name || 'Chưa chọn tệp'}</span></div>
    <Field label="Tên đề"><input value={title} onChange={(event) => setTitle(event.target.value)} className={fieldClass} /></Field>
    <Field label="Môn học"><input value={subject} onChange={(event) => setSubject(event.target.value)} className={fieldClass} /></Field>
    <Field label="Quyền chia sẻ"><select value={visibility} onChange={(event) => setVisibility(event.target.value as TemplateVisibility)} className={fieldClass}>{VISIBILITY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
  </DialogShell>;
}
