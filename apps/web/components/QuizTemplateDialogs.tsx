'use client';

import React, { useEffect, useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { fetchApi, uploadQuizTemplateXmlApi } from '../lib/api';

export type TemplateVisibility = 'PRIVATE' | 'RESTRICTED' | 'PUBLIC';

interface QuizSource {
  id: string;
  label: string;
  title: string;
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

  return <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"><div role="dialog" aria-modal="true" aria-label="Lưu vào ngân hàng đề XML" className="bg-white w-full max-w-lg rounded-3xl p-6 space-y-4"><h2 className="text-xl font-black">Lưu vào ngân hàng đề XML</h2>{sources.length > 0 && <label className="block text-xs font-bold">Quiz nguồn<select value={selectedQuiz} onChange={(event) => { setSelectedQuiz(event.target.value); const selected = sources.find((source) => source.id === event.target.value); if (selected) setTitle(selected.title); }} className="mt-1 w-full p-3 border rounded-xl bg-white"><option value="">-- Chọn quiz --</option>{sources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}</select></label>}<label className="block text-xs font-bold">Tên đề<input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-xs font-bold">Quyền chia sẻ<select value={visibility} onChange={(event) => setVisibility(event.target.value as TemplateVisibility)} className="mt-1 w-full p-3 border rounded-xl bg-white"><option value="PRIVATE">Riêng tư</option><option value="RESTRICTED">Theo link/danh sách</option><option value="PUBLIC">Công khai cho giảng viên</option></select></label><p className="text-xs text-slate-500">Nếu quiz đã được lưu trước đó, thao tác này sẽ tạo version XML mới thay vì tạo bản trùng.</p><div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="px-4 py-2">Hủy</button><button type="button" disabled={busy} onClick={() => void save()} className="px-5 py-2 bg-brand-600 text-white rounded-xl font-bold flex items-center gap-2 disabled:opacity-50">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? 'Đang lưu...' : 'Lưu đề'}</button></div></div></div>;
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
  return <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"><div role="dialog" aria-modal="true" aria-label="Import đề XML" className="bg-white w-full max-w-lg rounded-3xl p-6 space-y-4"><div><h2 className="text-xl font-black">Import đề XML</h2><p className="mt-1 text-xs text-slate-500">Hệ thống kiểm tra schema, câu hỏi và đáp án trước khi lưu.</p></div><div className="rounded-xl border bg-slate-50 p-3 text-xs font-bold text-slate-700 flex gap-2"><FileUp className="w-4 h-4" />{file?.name || 'Chưa chọn tệp'}</div><label className="block text-xs font-bold">Tên đề<input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-xs font-bold">Môn học<input value={subject} onChange={(event) => setSubject(event.target.value)} className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-xs font-bold">Quyền chia sẻ<select value={visibility} onChange={(event) => setVisibility(event.target.value as TemplateVisibility)} className="mt-1 w-full p-3 border rounded-xl bg-white"><option value="PRIVATE">Riêng tư</option><option value="RESTRICTED">Theo link/danh sách</option><option value="PUBLIC">Công khai cho giảng viên</option></select></label><div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="px-4 py-2">Hủy</button><button type="button" disabled={busy} onClick={() => void submit()} className="px-5 py-2 bg-brand-600 text-white rounded-xl font-bold flex items-center gap-2 disabled:opacity-50">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? 'Đang kiểm tra...' : 'Import XML'}</button></div></div></div>;
}
