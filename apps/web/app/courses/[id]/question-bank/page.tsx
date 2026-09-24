'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Archive, ArrowLeft, Check, ChevronLeft, ChevronRight, Edit3, Loader2, Plus, Search, X } from 'lucide-react';
import { fetchApi } from '../../../../lib/api';
import { useModal } from '../../../../lib/modal-context';
import { useAuth } from '../../../../lib/auth-context';
import { createEmptyQuestion, normalizeQuestionDraft, QUESTION_TYPE_OPTIONS, QuestionDraft, serializeQuestionDraft } from '../../../../lib/quiz-types';
import QuizQuestionEditorCard from '../../../../components/QuizQuestionEditorCard';
import QuestionContentRenderer from '../../../../components/QuestionContentRenderer';
import QuestionResponseInput from '../../../../components/QuestionResponseInput';

export default function CourseQuestionBankPage() {
  const { id: courseId } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showAlert, showConfirm } = useModal();
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<Array<string | null>>([null]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [type, setType] = useState(searchParams.get('type') || '');
  const [difficulty, setDifficulty] = useState(searchParams.get('difficulty') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'UPDATED_DESC');
  const [scope, setScope] = useState<'available' | 'mine' | 'shared'>((searchParams.get('scope') as 'available' | 'mine' | 'shared') || 'available');
  const [editor, setEditor] = useState<{ itemId?: string; title: string; question: QuestionDraft; versions?: any[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewValue, setPreviewValue] = useState<any>(null);

  const activeCursor = cursorStack[cursorStack.length - 1];
  const query = useMemo(() => {
    const params = new URLSearchParams({ course_id: courseId, limit: '24', sort, scope });
    if (search.trim()) params.set('search', search.trim());
    if (type) params.set('type', type);
    if (difficulty) params.set('difficulty', difficulty);
    if (activeCursor) params.set('cursor', activeCursor);
    return params;
  }, [courseId, search, type, difficulty, sort, scope, activeCursor]);

  const load = async () => {
    setLoading(true); setError('');
    try {
      const response = await fetchApi(`/question-bank?${query.toString()}`);
      setItems(response.data.items || []);
      setNextCursor(response.data.nextCursor || null);
      setSelected(new Set());
    } catch (loadError: any) { setError(loadError.message || 'Không thể tải ngân hàng câu hỏi.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [query.toString()]);

  const applyFilters = () => {
    const url = new URLSearchParams();
    if (search.trim()) url.set('search', search.trim());
    if (type) url.set('type', type);
    if (difficulty) url.set('difficulty', difficulty);
    if (sort !== 'UPDATED_DESC') url.set('sort', sort);
    if (scope !== 'available') url.set('scope', scope);
    setCursorStack([null]);
    router.replace(`/courses/${courseId}/question-bank${url.size ? `?${url}` : ''}`);
    load();
  };

  const changeScope = (value: 'available' | 'mine' | 'shared') => {
    setScope(value); setCursorStack([null]);
    const url = new URLSearchParams(searchParams.toString());
    value === 'available' ? url.delete('scope') : url.set('scope', value);
    router.replace(`/courses/${courseId}/question-bank${url.size ? `?${url}` : ''}`);
  };

  const openNew = () => setEditor({ title: '', question: createEmptyQuestion() });
  const openEdit = async (item: any) => {
    try {
      const response = await fetchApi(`/question-bank/${item.id}`);
      const versions = response.data.item.revisions || [];
      setEditor({ itemId: item.id, title: response.data.item.title, question: normalizeQuestionDraft(versions[0]), versions });
      setPreviewValue(null);
    } catch (editError: any) { showAlert(editError.message || 'Không thể mở câu hỏi.', 'error'); }
  };

  const save = async () => {
    if (!editor || editor.title.trim().length < 3) return showAlert('Tiêu đề câu hỏi cần ít nhất 3 ký tự.', 'warning');
    setSaving(true);
    try {
      await fetchApi(editor.itemId ? `/question-bank/${editor.itemId}` : '/question-bank', {
        method: editor.itemId ? 'PUT' : 'POST',
        body: JSON.stringify(editor.itemId
          ? { title: editor.title.trim(), question: serializeQuestionDraft(editor.question, 0) }
          : { course_id: courseId, title: editor.title.trim(), question: serializeQuestionDraft(editor.question, 0) }),
      });
      showAlert(editor.itemId ? 'Đã tạo phiên bản câu hỏi mới.' : 'Đã thêm câu hỏi vào ngân hàng.', 'success');
      setEditor(null); await load();
    } catch (saveError: any) { showAlert(saveError.message || 'Không thể lưu câu hỏi.', 'error'); }
    finally { setSaving(false); }
  };

  const archiveSelected = async () => {
    if (!selected.size || !await showConfirm(`Lưu trữ ${selected.size} câu hỏi đã chọn?`)) return;
    try {
      await fetchApi('/question-bank/bulk', { method: 'POST', body: JSON.stringify({ course_id: courseId, ids: Array.from(selected), action: 'ARCHIVE' }) });
      showAlert('Đã lưu trữ các câu hỏi đã chọn.', 'success'); await load();
    } catch (archiveError: any) { showAlert(archiveError.message || 'Không thể lưu trữ câu hỏi.', 'error'); }
  };

  return <main className="min-h-screen bg-slate-50">
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b"><div className="max-w-7xl mx-auto px-4 py-4 flex flex-wrap items-center gap-3"><Link href={`/courses/${courseId}`} className="p-2 rounded-xl hover:bg-slate-100" aria-label="Quay lại khóa học"><ArrowLeft className="w-5 h-5" /></Link><div className="flex-1"><h1 className="text-xl font-black text-slate-900">Ngân hàng câu hỏi</h1><p className="text-xs text-slate-500">Quản lý câu hỏi, phiên bản và phân loại trong khóa học</p></div><button type="button" onClick={openNew} className="px-4 py-2.5 rounded-xl bg-brand-600 text-white font-bold text-sm flex items-center gap-2"><Plus className="w-4 h-4" /> Tạo câu hỏi</button></div></header>
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap gap-2">{([['available', 'Tất cả'], ['mine', 'Của tôi'], ['shared', 'Được chia sẻ']] as const).map(([value, label]) => <button key={value} type="button" onClick={() => changeScope(value)} className={`px-4 py-2 rounded-xl text-xs font-bold ${scope === value ? 'bg-slate-900 text-white' : 'border bg-white text-slate-600'}`}>{label}</button>)}</div>
      <form onSubmit={(event) => { event.preventDefault(); applyFilters(); }} className="grid grid-cols-1 md:grid-cols-6 gap-2 bg-white p-4 rounded-2xl border"><div className="relative md:col-span-2"><Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tiêu đề hoặc nội dung..." className="w-full pl-9 pr-3 py-2.5 border rounded-xl text-sm" /></div><select value={type} onChange={(event) => setType(event.target.value)} className="px-3 py-2.5 border rounded-xl bg-white text-sm"><option value="">Mọi loại</option>{QUESTION_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><select value={difficulty} onChange={(event) => setDifficulty(event.target.value)} className="px-3 py-2.5 border rounded-xl bg-white text-sm"><option value="">Mọi độ khó</option><option value="EASY">Dễ</option><option value="MEDIUM">Trung bình</option><option value="HARD">Khó</option></select><select value={sort} onChange={(event) => setSort(event.target.value)} className="px-3 py-2.5 border rounded-xl bg-white text-sm"><option value="UPDATED_DESC">Mới cập nhật</option><option value="CREATED_DESC">Mới tạo</option><option value="TITLE_ASC">Theo tiêu đề</option></select><button className="px-4 py-2.5 border rounded-xl font-bold text-sm">Áp dụng</button></form>
      <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setSelected(new Set(items.filter((item) => user?.role === 'ADMIN' || item.owner?.id === user?.id).map((item) => item.id)))} className="px-3 py-2 text-xs font-bold border rounded-xl"><Check className="inline w-4 h-4" /> Chọn câu của tôi trên trang</button><button type="button" disabled={!selected.size} onClick={archiveSelected} className="px-3 py-2 text-xs font-bold border border-rose-200 text-rose-700 rounded-xl disabled:opacity-40"><Archive className="inline w-4 h-4" /> Lưu trữ ({selected.size})</button></div>
      {error && <div className="p-4 border border-rose-200 bg-rose-50 text-rose-700 rounded-2xl">{error}</div>}
      {loading ? <div className="py-24"><Loader2 className="w-8 h-8 animate-spin mx-auto text-brand-600" /></div> : items.length === 0 ? <div className="py-24 text-center border-2 border-dashed rounded-2xl text-slate-500">Chưa có câu hỏi phù hợp. Hãy tạo câu hỏi đầu tiên.</div> : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">{items.map((item) => { const revision = item.revisions?.[0] || {}; const checked = selected.has(item.id); const canManage = user?.role === 'ADMIN' || item.owner?.id === user?.id; return <article key={item.id} className={`p-4 rounded-2xl border bg-white ${checked ? 'ring-2 ring-brand-300 border-brand-500' : ''}`}><div className="flex gap-3">{canManage ? <button type="button" aria-label={`Chọn ${item.title}`} aria-pressed={checked} onClick={() => setSelected((current) => { const next = new Set(current); checked ? next.delete(item.id) : next.add(item.id); return next; })} className={`mt-0.5 w-5 h-5 rounded border shrink-0 ${checked ? 'bg-brand-600 text-white' : ''}`}>{checked && <Check className="w-4 h-4" />}</button> : <span className="mt-0.5 px-2 py-1 h-fit rounded-lg bg-sky-50 text-sky-700 text-[10px] font-bold">Chia sẻ</span>}<div className="min-w-0 flex-1"><h2 className="font-black text-slate-900 truncate">{item.title}</h2><p className="mt-1 text-sm text-slate-600 line-clamp-3">{revision.content}</p></div>{canManage && <button type="button" onClick={() => openEdit(item)} className="p-2 text-brand-700" aria-label={`Sửa ${item.title}`}><Edit3 className="w-4 h-4" /></button>}</div><div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold text-slate-500"><span className="px-2 py-1 bg-indigo-50 text-indigo-700 rounded-lg">{revision.type}</span><span>{revision.difficulty || 'Chưa phân độ khó'}</span><span>v{revision.version || item.current_version}</span><span>{item.owner?.full_name}</span></div></article>; })}</div>}
      <div className="flex justify-center gap-2"><button type="button" disabled={cursorStack.length === 1 || loading} onClick={() => setCursorStack((current) => current.slice(0, -1))} className="p-2 border rounded-xl disabled:opacity-40" aria-label="Trang trước"><ChevronLeft /></button><button type="button" disabled={!nextCursor || loading} onClick={() => setCursorStack((current) => [...current, nextCursor])} className="p-2 border rounded-xl disabled:opacity-40" aria-label="Trang sau"><ChevronRight /></button></div>
    </div>
    {editor && <div className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"><aside className="w-full max-w-4xl h-full bg-white overflow-y-auto shadow-2xl"><header className="sticky top-0 z-10 bg-white border-b p-4 flex items-center gap-3"><div className="flex-1"><h2 className="font-black text-lg">{editor.itemId ? 'Chỉnh sửa câu hỏi' : 'Tạo câu hỏi mới'}</h2><p className="text-xs text-slate-500">Mỗi lần lưu câu hỏi cũ sẽ tạo một phiên bản mới.</p></div><button type="button" onClick={() => setEditor(null)} className="p-2 rounded-xl hover:bg-slate-100" aria-label="Đóng"><X /></button></header><div className="p-4 sm:p-6 space-y-4"><label className="block text-xs font-bold">Tiêu đề trong ngân hàng<input value={editor.title} onChange={(event) => setEditor({ ...editor, title: event.target.value })} className="mt-1 w-full px-4 py-3 border rounded-xl text-sm" /></label><QuizQuestionEditorCard question={editor.question} index={0} totalQuestions={1} layout="create" onChange={(question) => setEditor({ ...editor, question })} onRemove={() => undefined} /><details className="border rounded-2xl"><summary className="p-4 cursor-pointer font-bold">Xem trước tương tác học viên</summary><div className="p-4 border-t space-y-4"><QuestionContentRenderer content={editor.question.content} blocks={editor.question.content_blocks} /><QuestionResponseInput question={toPreviewQuestion(editor.question)} value={previewValue} onChange={setPreviewValue} /></div></details>{editor.versions && <details className="border rounded-2xl"><summary className="p-4 cursor-pointer font-bold">Lịch sử {editor.versions.length} phiên bản</summary><div className="divide-y">{editor.versions.map((version) => <button type="button" key={version.id} onClick={() => setEditor({ ...editor, question: normalizeQuestionDraft(version) })} className="w-full p-3 text-left hover:bg-slate-50"><strong>Phiên bản {version.version}</strong><span className="ml-2 text-xs text-slate-500">{new Date(version.created_at).toLocaleString('vi-VN')}</span></button>)}</div></details>}<div className="sticky bottom-0 bg-white border-t py-4 flex justify-end gap-2"><button type="button" onClick={() => setEditor(null)} className="px-4 py-2.5 border rounded-xl font-bold">Hủy</button><button type="button" disabled={saving} onClick={save} className="px-5 py-2.5 bg-brand-600 text-white rounded-xl font-bold disabled:opacity-50">{saving ? 'Đang lưu...' : 'Lưu câu hỏi'}</button></div></div></aside></div>}
  </main>;
}

function toPreviewQuestion(question: QuestionDraft) {
  return {
    type: question.type,
    interactionConfig: question.interaction_config,
    answerKey: question.answer_key,
    content: question.content,
    options: question.options.map((option, index) => ({ id: option.id, originalLetter: option.id, displayLetter: String.fromCharCode(65 + index), rawText: option.text, cleanedText: option.text, imageUrl: option.imageUrl })),
  };
}
