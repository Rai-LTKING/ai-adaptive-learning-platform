'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Loader2, RefreshCw, Search } from 'lucide-react';
import { fetchApi } from '../lib/api';
import { normalizeQuestionDraft, QUESTION_TYPE_OPTIONS, QuestionDraft } from '../lib/quiz-types';

interface Props {
  courseId: string;
  onAdd: (questions: QuestionDraft[]) => void;
}

export default function QuestionBankPicker({ courseId, onAdd }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [selected, setSelected] = useState<Map<string, any>>(new Map());
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [sort, setSort] = useState('UPDATED_DESC');
  const [scope, setScope] = useState<'available' | 'mine' | 'shared'>('available');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const queryString = useMemo(() => {
    const params = new URLSearchParams({ course_id: courseId, limit: '30', sort, scope });
    if (search.trim()) params.set('search', search.trim());
    if (type) params.set('type', type);
    if (difficulty) params.set('difficulty', difficulty);
    return params.toString();
  }, [courseId, search, type, difficulty, sort, scope]);

  const load = async (append = false) => {
    setLoading(true); setError('');
    try {
      const cursor = append && nextCursor ? `&cursor=${nextCursor}` : '';
      const response = await fetchApi(`/question-bank?${queryString}${cursor}`);
      setItems((current) => append ? [...current, ...(response.data.items || [])] : response.data.items || []);
      setNextCursor(response.data.nextCursor || null);
    } catch (loadError: any) {
      setError(loadError.message || 'Không thể tải ngân hàng câu hỏi.');
    } finally { setLoading(false); }
  };

  useEffect(() => { load(false); }, [courseId, type, difficulty, sort, scope]);

  const toggle = (item: any) => setSelected((current) => {
    const next = new Map(current);
    next.has(item.id) ? next.delete(item.id) : next.set(item.id, item);
    return next;
  });

  const addSelected = () => {
    const drafts = Array.from(selected.values()).map((item) => {
      const revision = item.revisions?.[0] || {};
      return normalizeQuestionDraft({ ...revision, content: revision.content || item.title, bank_revision_id: revision.id });
    });
    onAdd(drafts);
    setSelected(new Map());
  };

  return <section className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
    <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4"><h4 className="font-black text-indigo-950 text-sm">Ngân hàng câu hỏi của khóa học</h4><p className="mt-1 text-indigo-700">Lọc, xem trước và chọn nhiều câu. Quiz giữ một snapshot nên phiên bản ngân hàng mới không làm thay đổi đề đã soạn.</p></div>
    <div className="flex flex-wrap gap-2">{([['available', 'Tất cả'], ['mine', 'Của tôi'], ['shared', 'Được chia sẻ']] as const).map(([value, label]) => <button key={value} type="button" onClick={() => setScope(value)} className={`px-3 py-2 rounded-xl font-bold ${scope === value ? 'bg-slate-900 text-white' : 'border bg-white text-slate-600'}`}>{label}</button>)}</div>
    <form onSubmit={(event) => { event.preventDefault(); load(false); }} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
      <div className="relative sm:col-span-2"><Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm trong tiêu đề và nội dung..." className="w-full pl-9 pr-3 py-2.5 border rounded-xl" /></div>
      <select aria-label="Loại câu hỏi" value={type} onChange={(event) => setType(event.target.value)} className="px-3 py-2.5 border rounded-xl bg-white"><option value="">Mọi loại</option>{QUESTION_TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <select aria-label="Độ khó" value={difficulty} onChange={(event) => setDifficulty(event.target.value)} className="px-3 py-2.5 border rounded-xl bg-white"><option value="">Mọi độ khó</option><option value="EASY">Dễ</option><option value="MEDIUM">Trung bình</option><option value="HARD">Khó</option></select>
      <button type="submit" className="px-4 py-2 border rounded-xl font-bold flex items-center justify-center gap-1"><RefreshCw className="w-4 h-4" /> Tải</button>
    </form>
    <div className="flex items-center justify-between"><button type="button" onClick={() => setSelected(new Map(items.map((item) => [item.id, item])))} className="font-bold text-indigo-700">Chọn tất cả đang hiển thị</button><select aria-label="Sắp xếp" value={sort} onChange={(event) => setSort(event.target.value)} className="px-3 py-2 border rounded-xl bg-white"><option value="UPDATED_DESC">Mới cập nhật</option><option value="CREATED_DESC">Mới tạo</option><option value="TITLE_ASC">Theo tiêu đề</option></select></div>
    {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200">{error}</div>}
    {loading && items.length === 0 ? <div className="py-16 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-600" /></div> : items.length === 0 ? <div className="py-16 text-center border-2 border-dashed rounded-2xl text-slate-500">Không có câu hỏi phù hợp bộ lọc.</div> : <div className="grid lg:grid-cols-2 gap-2">{items.map((item) => {
      const revision = item.revisions?.[0]; const checked = selected.has(item.id);
      return <button type="button" key={item.id} onClick={() => toggle(item)} aria-pressed={checked} className={`w-full p-4 rounded-2xl border text-left flex gap-3 ${checked ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'}`}><span className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${checked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300'}`}>{checked && <Check className="w-3.5 h-3.5" />}</span><span className="min-w-0 flex-1"><strong className="block text-slate-900 truncate">{item.title}</strong><span className="block mt-1 text-slate-500 line-clamp-2">{revision?.content}</span><span className="flex flex-wrap gap-2 mt-2 text-[10px] font-bold text-indigo-700"><span>{revision?.type}</span><span>{revision?.difficulty || 'Chưa phân độ khó'}</span>{revision?.topic?.name && <span>{revision.topic.name}</span>}<span>v{revision?.version || item.current_version}</span></span></span></button>;
    })}</div>}
    {nextCursor && <button type="button" disabled={loading} onClick={() => load(true)} className="mx-auto px-4 py-2 border rounded-xl font-bold flex items-center gap-1 disabled:opacity-50">{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronDown className="w-4 h-4" />} Tải thêm</button>}
    <div className="sticky bottom-0 bg-white/95 backdrop-blur border-t pt-4 flex items-center justify-between"><span className="font-bold text-slate-500">Đã chọn {selected.size} câu</span><button type="button" disabled={!selected.size} onClick={addSelected} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-40">Thêm vào đề đang soạn</button></div>
  </section>;
}
