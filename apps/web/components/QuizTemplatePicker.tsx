'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BookCopy, Loader2, Search } from 'lucide-react';
import { fetchApi } from '../lib/api';

interface QuizTemplateVersionSummary {
  version: number;
  question_count: number;
  total_points: number;
}

interface QuizTemplateSummary {
  id: string;
  title: string;
  subject?: string | null;
  visibility: 'PRIVATE' | 'RESTRICTED' | 'PUBLIC';
  current_version: number;
  owner?: { full_name?: string | null } | null;
  versions?: QuizTemplateVersionSummary[];
}

interface Props {
  onUse: (templateId: string) => Promise<void>;
}

export default function QuizTemplatePicker({ onUse }: Props) {
  const [scope, setScope] = useState<'available' | 'mine' | 'shared'>('available');
  const [visibility, setVisibility] = useState('');
  const [search, setSearch] = useState('');
  const [templates, setTemplates] = useState<QuizTemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ scope, sort: 'UPDATED_DESC' });
      if (visibility) params.set('visibility', visibility);
      if (search.trim()) params.set('search', search.trim());
      const response = await fetchApi(`/quiz-templates?${params.toString()}`);
      setTemplates(response.data.templates || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Không thể tải ngân hàng đề XML.');
    } finally {
      setLoading(false);
    }
  }, [scope, search, visibility]);

  useEffect(() => {
    void load();
  }, [scope, visibility, load]);

  const useTemplate = async (templateId: string) => {
    setBusyId(templateId);
    setError('');
    try {
      await onUse(templateId);
    } catch (useError) {
      setError(useError instanceof Error ? useError.message : 'Không thể dùng đề XML này.');
      setBusyId('');
    }
  };

  return <section className="p-4 sm:p-6 space-y-4 text-xs">
    <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
      <h4 className="font-black text-indigo-950 text-sm">Chọn nguyên bộ đề XML</h4>
      <p className="mt-1 text-indigo-700">Toàn bộ câu hỏi, đáp án và cấu hình chấm của đề được đưa vào quiz hiện tại. Các câu đang có sẽ được thay thế.</p>
    </div>
    <div className="flex flex-wrap gap-2">
      {([['available', 'Tất cả'], ['mine', 'Của tôi'], ['shared', 'Được chia sẻ']] as const).map(([value, label]) => <button key={value} type="button" onClick={() => setScope(value)} className={`px-3 py-2 rounded-xl font-bold ${scope === value ? 'bg-slate-900 text-white' : 'border bg-white text-slate-600'}`}>{label}</button>)}
    </div>
    <form onSubmit={(event) => { event.preventDefault(); void load(); }} className="flex flex-col sm:flex-row gap-2">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tên đề, môn học hoặc tác giả..." className="w-full pl-9 pr-3 py-2.5 border rounded-xl" />
      </div>
      <select aria-label="Quyền chia sẻ" value={visibility} onChange={(event) => setVisibility(event.target.value)} className="px-3 py-2.5 border rounded-xl bg-white">
        <option value="">Mọi quyền chia sẻ</option>
        <option value="PRIVATE">Riêng tư</option>
        <option value="RESTRICTED">Theo liên kết</option>
        <option value="PUBLIC">Công khai</option>
      </select>
      <button className="px-4 py-2.5 border rounded-xl font-bold">Tìm</button>
    </form>
    {error && <div role="alert" className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700">{error}</div>}
    {loading ? <div className="py-16 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-600" /></div> : templates.length === 0 ? <div className="py-16 text-center border-2 border-dashed rounded-2xl text-slate-500">Chưa có đề XML phù hợp.</div> : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
      {templates.map((template) => {
        const latest = template.versions?.[0];
        return <article key={template.id} className="rounded-2xl border bg-white p-4 space-y-3">
          <div className="flex justify-between gap-2"><span className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-black">{template.visibility}</span><span className="text-slate-400">v{latest?.version || template.current_version}</span></div>
          <div><h5 className="font-black text-sm text-slate-900 line-clamp-2">{template.title}</h5><p className="mt-1 text-slate-500">{template.subject || 'Chưa phân loại'} · {template.owner?.full_name || 'Không rõ tác giả'}</p></div>
          <div className="flex gap-3 text-slate-600"><span><strong>{latest?.question_count || 0}</strong> câu</span><span><strong>{latest?.total_points || 0}</strong> điểm</span></div>
          <button type="button" disabled={Boolean(busyId)} onClick={() => void useTemplate(template.id)} className="w-full px-4 py-2.5 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50">{busyId === template.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookCopy className="w-4 h-4" />} Dùng toàn bộ đề</button>
        </article>;
      })}
    </div>}
  </section>;
}
