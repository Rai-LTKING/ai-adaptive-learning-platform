'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BookCopy, Globe2, Library, Link2, Loader2, Lock, Search, UserRound } from 'lucide-react';
import { fetchApi } from '../lib/api';
import { Badge, btnPrimary, btnSecondary, compactFieldClass, Notice, PillTabs } from './quiz-builder/ui';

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
  disabledReason?: string;
}

const VISIBILITY = {
  PRIVATE: { label: 'Riêng tư', tone: 'slate', icon: Lock },
  RESTRICTED: { label: 'Theo liên kết', tone: 'amber', icon: Link2 },
  PUBLIC: { label: 'Công khai', tone: 'emerald', icon: Globe2 },
} as const;

export default function QuizTemplatePicker({ onUse, disabledReason }: Props) {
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

  return <section className="p-5 sm:p-6 space-y-4">
    <div className="flex items-start gap-3">
      <span className="w-10 h-10 shrink-0 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center"><Library className="w-5 h-5" /></span>
      <div>
        <h2 className="text-base font-black text-slate-900">Chọn nguyên bộ đề từ ngân hàng XML</h2>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed">Toàn bộ câu hỏi, đáp án, cấu hình chấm và ma trận của đề được đưa vào quiz hiện tại. <strong className="text-slate-700">Các câu đang có sẽ bị thay thế.</strong></p>
      </div>
    </div>
    {disabledReason && <Notice tone="amber" icon={Lock}>{disabledReason}</Notice>}
    <div className="flex flex-col xl:flex-row xl:items-center gap-3">
      <PillTabs value={scope} onChange={setScope} items={[{ value: 'available', label: 'Tất cả' }, { value: 'mine', label: 'Của tôi' }, { value: 'shared', label: 'Được chia sẻ' }]} />
      <form onSubmit={(event) => { event.preventDefault(); void load(); }} className="flex flex-1 flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tên đề, môn học hoặc tác giả..." className={`${compactFieldClass} pl-9 py-2.5`} />
        </div>
        <select aria-label="Quyền chia sẻ" value={visibility} onChange={(event) => setVisibility(event.target.value)} className={`${compactFieldClass} sm:w-48 py-2.5`}>
          <option value="">Mọi quyền chia sẻ</option>
          <option value="PRIVATE">Riêng tư</option>
          <option value="RESTRICTED">Theo liên kết</option>
          <option value="PUBLIC">Công khai</option>
        </select>
        <button className={btnSecondary}><Search className="w-4 h-4" /> Tìm</button>
      </form>
    </div>
    {error && <Notice tone="rose" role="alert">{error}</Notice>}
    {loading ? <div className="py-16 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-brand-600" /></div> : templates.length === 0 ? <div className="py-14 text-center border-2 border-dashed border-slate-200 rounded-3xl text-sm font-semibold text-slate-400">Chưa có đề XML phù hợp.<span className="block mt-1 text-xs font-normal">Có thể import đề tại trang Thư viện đề XML.</span></div> : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
      {templates.map((template) => {
        const latest = template.versions?.[0];
        const meta = VISIBILITY[template.visibility] || VISIBILITY.PRIVATE;
        const VisibilityIcon = meta.icon;
        return <article key={template.id} className="rounded-3xl border border-slate-200/80 bg-white p-4 flex flex-col gap-3 hover:border-brand-200 hover:shadow-sm transition-all">
          <div className="flex items-center justify-between gap-2"><Badge tone={meta.tone}><VisibilityIcon className="w-3 h-3" /> {meta.label}</Badge><span className="text-[11px] font-bold text-slate-400">v{latest?.version || template.current_version}</span></div>
          <div className="min-w-0"><h3 className="font-black text-sm text-slate-900 line-clamp-2">{template.title}</h3><p className="mt-1 text-[11px] text-slate-500 flex items-center gap-1 truncate"><UserRound className="w-3 h-3 shrink-0" />{template.subject || 'Chưa phân loại'} · {template.owner?.full_name || 'Không rõ tác giả'}</p></div>
          <div className="grid grid-cols-2 gap-2 text-center">
            <span className="rounded-xl bg-slate-50 py-2"><strong className="block text-sm font-black text-slate-900">{latest?.question_count || 0}</strong><span className="text-[10px] font-bold uppercase text-slate-400">câu</span></span>
            <span className="rounded-xl bg-slate-50 py-2"><strong className="block text-sm font-black text-slate-900">{latest?.total_points || 0}</strong><span className="text-[10px] font-bold uppercase text-slate-400">điểm</span></span>
          </div>
          <button type="button" disabled={Boolean(busyId) || Boolean(disabledReason)} onClick={() => void useTemplate(template.id)} className={`${btnPrimary} mt-auto w-full`}>{busyId === template.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookCopy className="w-4 h-4" />} Dùng toàn bộ đề</button>
        </article>;
      })}
    </div>}
  </section>;
}
