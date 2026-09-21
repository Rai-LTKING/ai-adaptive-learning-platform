'use client';

import React, { useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw, Search } from 'lucide-react';
import { fetchApi } from '../lib/api';
import { normalizeQuestionDraft, QuestionDraft } from '../lib/quiz-types';

interface Props {
  courseId: string;
  onAdd: (questions: QuestionDraft[]) => void;
}

export default function QuestionBankPicker({ courseId, onAdd }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const response = await fetchApi(`/question-bank?course_id=${courseId}&search=${encodeURIComponent(search)}`);
      setItems(response.data.items || []);
    } catch (loadError: any) { setError(loadError.message || 'Không thể tải ngân hàng câu hỏi.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [courseId]);

  const addSelected = () => {
    const drafts = items.filter((item) => selected.has(item.id)).map((item) => {
      const revision = item.revisions?.[0] || {};
      return normalizeQuestionDraft({
        ...revision,
        content: revision.content || item.title,
        bank_revision_id: revision.id,
      });
    });
    onAdd(drafts);
    setSelected(new Set());
  };

  return <section className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
    <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
      <h4 className="font-black text-indigo-950 text-sm">Ngân hàng câu hỏi của khóa học</h4>
      <p className="mt-1 text-indigo-700">Chọn các phiên bản câu hỏi cần dùng. Câu hỏi được sao chép vào bản nháp để đề thi không thay đổi khi ngân hàng có phiên bản mới.</p>
    </div>
    <form onSubmit={(event) => { event.preventDefault(); load(); }} className="flex gap-2">
      <div className="relative flex-1"><Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tiêu đề câu hỏi..." className="w-full pl-9 pr-3 py-2.5 border rounded-xl" /></div>
      <button type="submit" className="px-4 py-2 border rounded-xl font-bold flex items-center gap-1"><RefreshCw className="w-4 h-4" /> Tải</button>
    </form>
    {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200">{error}</div>}
    {loading ? <div className="py-16 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-600" /></div> : items.length === 0 ? <div className="py-16 text-center border-2 border-dashed rounded-2xl text-slate-500">Ngân hàng chưa có câu hỏi phù hợp.</div> : <div className="space-y-2">{items.map((item) => {
      const revision = item.revisions?.[0]; const checked = selected.has(item.id);
      return <button type="button" key={item.id} onClick={() => setSelected((current) => { const next = new Set(current); checked ? next.delete(item.id) : next.add(item.id); return next; })} className={`w-full p-4 rounded-2xl border text-left flex gap-3 ${checked ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
        <span className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${checked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300'}`}>{checked && <Check className="w-3.5 h-3.5" />}</span>
        <span className="flex-1"><strong className="block text-slate-900">{item.title}</strong><span className="block mt-1 text-slate-500 line-clamp-2">{revision?.content}</span><span className="inline-flex gap-2 mt-2 text-[10px] font-bold text-indigo-700"><span>{revision?.type}</span><span>{revision?.difficulty || 'Chưa phân độ khó'}</span><span>v{revision?.version || item.current_version}</span></span></span>
      </button>;
    })}</div>}
    <div className="sticky bottom-0 bg-white border-t pt-4 flex items-center justify-between"><span className="font-bold text-slate-500">Đã chọn {selected.size} câu</span><button type="button" disabled={!selected.size} onClick={addSelected} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-40">Thêm vào đề đang soạn</button></div>
  </section>;
}
