'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BookCopy, Download, Eye, FileUp, Link2, Loader2, Plus, Search } from 'lucide-react';
import { API_BASE_URL, fetchApi } from '../../../lib/api';
import { useAuth } from '../../../lib/auth-context';
import { useModal } from '../../../lib/modal-context';
import { QuizTemplateImportDialog, QuizTemplateSaveDialog, TemplateVisibility } from '../../../components/QuizTemplateDialogs';

export default function QuizTemplateLibraryPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { showAlert } = useModal();
  const [scope, setScope] = useState<'available' | 'mine' | 'shared'>('available');
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState('');
  const [sort, setSort] = useState('UPDATED_DESC');
  const [templates, setTemplates] = useState<any[]>([]);
  const [sharedLinkTemplate, setSharedLinkTemplate] = useState<any | null>(null);
  const [shareTokens, setShareTokens] = useState<Record<string, string>>({});
  const [courses, setCourses] = useState<any[]>([]);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [targetCourses, setTargetCourses] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ scope, search, sort });
      if (visibility) params.set('visibility', visibility);
      const response = await fetchApi(`/quiz-templates?${params.toString()}`);
      setTemplates(response.data.templates || []);
    } catch (error: any) {
      showAlert(error.message || 'Không thể tải ngân hàng đề.', 'error');
    } finally { setLoading(false); }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user || !['INSTRUCTOR', 'ADMIN'].includes(user.role)) { router.replace('/'); return; }
    fetchApi('/courses/instructor/my-created').then(async (response) => {
      const owned = response.data.courses || [];
      setCourses(owned);
      const details = await Promise.all(owned.map((course: any) => fetchApi(`/courses/${course.id}`).catch(() => null)));
      setQuizzes(details.flatMap((detail, index) => (detail?.data?.course?.quizzes || []).map((quiz: any) => ({ ...quiz, courseId: owned[index].id, courseTitle: owned[index].title }))));
    }).catch(() => undefined);
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    const token = new URLSearchParams(window.location.search).get('share');
    if (!token) return;
    fetchApi(`/quiz-templates/shared/${encodeURIComponent(token)}`).then((response) => {
      const template = response.data.template;
      setSharedLinkTemplate(template);
      setShareTokens((current) => ({ ...current, [template.id]: token }));
    }).catch((error: any) => showAlert(error.message || 'Link chia sẻ không hợp lệ hoặc đã hết hạn.', 'error'));
  }, [user, showAlert]);

  useEffect(() => { if (user) loadTemplates(); }, [scope, visibility, sort, user]);
  const filtered = useMemo(() => sharedLinkTemplate && !templates.some((template) => template.id === sharedLinkTemplate.id) ? [sharedLinkTemplate, ...templates] : templates, [templates, sharedLinkTemplate]);

  const downloadTemplate = async (template: any) => {
    setBusy(`download-${template.id}`);
    try {
      const token = localStorage.getItem('lms_token');
      const shareToken = shareTokens[template.id];
      const response = await fetch(`${API_BASE_URL}/quiz-templates/${template.id}/download${shareToken ? `?shareToken=${encodeURIComponent(shareToken)}` : ''}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!response.ok) throw new Error('Không thể tải XML.');
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a');
      link.href = url; link.download = `${template.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.xml`; link.click(); URL.revokeObjectURL(url);
    } catch (error: any) { showAlert(error.message, 'error'); } finally { setBusy(null); }
  };

  const copyTemplate = async (template: any) => {
    const courseId = targetCourses[template.id] || courses[0]?.id;
    if (!courseId) return showAlert('Bạn cần có ít nhất một khóa học để sao chép đề.', 'warning');
    setBusy(`copy-${template.id}`);
    try {
      const response = await fetchApi(`/quiz-templates/${template.id}/copy`, { method: 'POST', body: JSON.stringify({ course_id: courseId, share_token: shareTokens[template.id] }) });
      showAlert('Đã tạo quiz nháp độc lập từ đề mẫu.', 'success');
      router.push(`/courses/${courseId}?tab=quizzes`);
    } catch (error: any) { showAlert(error.message, 'error'); } finally { setBusy(null); }
  };

  const createShareLink = async (template: any) => {
    try {
      const response = await fetchApi(`/quiz-templates/${template.id}/share-link`, { method: 'POST', body: '{}' });
      const url = `${window.location.origin}/instructor/quiz-library?share=${response.data.token}`;
      await navigator.clipboard.writeText(url);
      showAlert('Đã sao chép link chia sẻ dành cho giảng viên.', 'success');
    } catch (error: any) { showAlert(error.message, 'error'); }
  };

  const updateVisibility = async (templateId: string, visibility: TemplateVisibility) => {
    try {
      await fetchApi(`/quiz-templates/${templateId}`, { method: 'PATCH', body: JSON.stringify({ visibility }) });
      setTemplates((current) => current.map((template) => template.id === templateId ? { ...template, visibility } : template));
      showAlert(visibility === 'PUBLIC' ? 'Đề đã được công khai.' : 'Đã cập nhật quyền chia sẻ đề.', 'success');
    } catch (error: any) { showAlert(error.message || 'Không thể cập nhật quyền chia sẻ.', 'error'); }
  };

  return <div className="max-w-7xl mx-auto px-4 py-10 space-y-6">
    <div className="flex flex-col sm:flex-row gap-4 justify-between border-b pb-6">
      <div><Link href="/instructor" className="text-xs font-bold text-slate-500 flex items-center gap-1 mb-3"><ArrowLeft className="w-4 h-4" /> Instructor Studio</Link><h1 className="text-3xl font-black text-slate-900">Ngân hàng ma trận & đề XML</h1><p className="text-sm text-slate-500 mt-1">Chia sẻ, tải XML hoặc sao chép đề hoàn chỉnh gồm ma trận, câu hỏi và đáp án.</p></div>
      <div className="flex flex-wrap gap-2 self-start">
        <input ref={uploadInputRef} type="file" accept=".xml,application/xml,text/xml" className="hidden" onChange={(event) => { const file = event.target.files?.[0] || null; if (!file) return; setUploadFile(file); setShowUpload(true); event.target.value = ''; }} />
        <button onClick={() => uploadInputRef.current?.click()} className="px-5 py-3 rounded-xl border border-brand-200 bg-white text-brand-700 font-bold flex items-center gap-2"><FileUp className="w-4 h-4" /> Tải XML lên chia sẻ</button>
        <button onClick={() => setShowCreate(true)} className="px-5 py-3 rounded-xl bg-brand-600 text-white font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Lưu quiz vào ngân hàng</button>
      </div>
    </div>
    <div className="flex flex-col md:flex-row gap-3 justify-between">
      <div className="flex gap-2">{([['available', 'Khám phá'], ['mine', 'Của tôi'], ['shared', 'Được chia sẻ']] as const).map(([value, label]) => <button key={value} onClick={() => setScope(value)} className={`px-4 py-2 rounded-xl text-xs font-bold ${scope === value ? 'bg-slate-900 text-white' : 'border bg-white text-slate-600'}`}>{label}</button>)}</div>
      <form onSubmit={(event) => { event.preventDefault(); loadTemplates(); }} className="flex flex-wrap gap-2 justify-end"><select aria-label="Quyền chia sẻ" value={visibility} onChange={(event) => setVisibility(event.target.value)} className="px-3 py-2 border rounded-xl bg-white text-sm"><option value="">Mọi quyền chia sẻ</option><option value="PRIVATE">Riêng tư</option><option value="RESTRICTED">Theo link</option><option value="PUBLIC">Công khai</option></select><select aria-label="Sắp xếp đề" value={sort} onChange={(event) => setSort(event.target.value)} className="px-3 py-2 border rounded-xl bg-white text-sm"><option value="UPDATED_DESC">Mới cập nhật</option><option value="CREATED_DESC">Mới tạo</option><option value="TITLE_ASC">Theo tiêu đề</option></select><div className="flex"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tên đề, môn học, tác giả..." className="w-64 px-4 py-2 border rounded-l-xl text-sm" /><button className="px-4 bg-slate-900 text-white rounded-r-xl" aria-label="Tìm đề"><Search className="w-4 h-4" /></button></div></form>
    </div>
    {loading ? <div className="py-20 text-center"><Loader2 className="w-7 h-7 animate-spin mx-auto" /></div> : filtered.length === 0 ? <div className="py-20 text-center border-2 border-dashed rounded-3xl text-slate-500">Chưa có đề phù hợp.</div> : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">{filtered.map((template) => { const latest = template.versions?.[0]; const isOwner = template.owner?.id === user?.id || user?.role === 'ADMIN'; return <article key={template.id} className="bg-white border rounded-3xl p-5 shadow-sm space-y-4"><div className="flex justify-between">{isOwner ? <select aria-label={`Quyền chia sẻ ${template.title}`} value={template.visibility} onChange={(event) => void updateVisibility(template.id, event.target.value as TemplateVisibility)} className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-black border border-indigo-100"><option value="PRIVATE">Riêng tư</option><option value="RESTRICTED">Theo link</option><option value="PUBLIC">Công khai</option></select> : <span className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-black">{template.visibility}</span>}<span className="text-[11px] text-slate-400">v{latest?.version || template.current_version}</span></div><div><h2 className="font-black text-slate-900">{template.title}</h2><p className="text-xs text-slate-500 mt-1">{template.subject || 'Chưa phân loại'} · {template.owner?.full_name}</p></div><div className="grid grid-cols-3 gap-2 text-center text-xs"><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{latest?.question_count || 0}</strong>Câu</div><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{latest?.total_points || 0}</strong>Điểm</div><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{template.download_count}</strong>Lượt tải</div></div><select value={targetCourses[template.id] || courses[0]?.id || ''} onChange={(event) => setTargetCourses((current) => ({ ...current, [template.id]: event.target.value }))} className="w-full px-3 py-2 border rounded-xl text-xs bg-white">{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select><div className="grid grid-cols-3 gap-2"><button onClick={() => copyTemplate(template)} className="p-2 rounded-xl bg-brand-600 text-white text-xs font-bold flex justify-center gap-1"><BookCopy className="w-4 h-4" /> Dùng</button><button onClick={() => downloadTemplate(template)} className="p-2 rounded-xl border text-xs font-bold flex justify-center gap-1"><Download className="w-4 h-4" /> XML</button>{isOwner ? <button onClick={() => createShareLink(template)} className="p-2 rounded-xl border text-xs font-bold flex justify-center gap-1"><Link2 className="w-4 h-4" /> Link</button> : <span className="p-2 text-center text-xs text-slate-400"><Eye className="w-4 h-4 inline" /></span>}</div></article>; })}</div>}
    <QuizTemplateSaveDialog open={showCreate} onClose={() => setShowCreate(false)} sources={quizzes.map((quiz) => ({ id: quiz.id, title: quiz.title, label: `${quiz.courseTitle} · ${quiz.title}` }))} onSaved={async () => { await loadTemplates(); showAlert('Đã lưu đề XML vào ngân hàng.', 'success'); }} onError={(message) => showAlert(message, 'error')} />
    <QuizTemplateImportDialog open={showUpload} file={uploadFile} onClose={() => { setShowUpload(false); setUploadFile(null); }} onImported={async () => { await loadTemplates(); showAlert('Đã import đề XML vào ngân hàng.', 'success'); }} onError={(message) => showAlert(message, 'error')} />
  </div>;
}
