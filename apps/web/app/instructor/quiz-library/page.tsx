'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BookCopy, Download, Eye, FileUp, Link2, Loader2, Plus, Search } from 'lucide-react';
import { API_BASE_URL, fetchApi, uploadQuizTemplateXmlApi } from '../../../lib/api';
import { useAuth } from '../../../lib/auth-context';
import { useModal } from '../../../lib/modal-context';

export default function QuizTemplateLibraryPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { showAlert } = useModal();
  const [scope, setScope] = useState<'available' | 'mine' | 'shared'>('available');
  const [search, setSearch] = useState('');
  const [templates, setTemplates] = useState<any[]>([]);
  const [sharedLinkTemplate, setSharedLinkTemplate] = useState<any | null>(null);
  const [shareTokens, setShareTokens] = useState<Record<string, string>>({});
  const [courses, setCourses] = useState<any[]>([]);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedQuiz, setSelectedQuiz] = useState('');
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState<'PRIVATE' | 'RESTRICTED' | 'PUBLIC'>('PRIVATE');
  const [targetCourses, setTargetCourses] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadSubject, setUploadSubject] = useState('');
  const [uploadVisibility, setUploadVisibility] = useState<'PRIVATE' | 'RESTRICTED' | 'PUBLIC'>('PUBLIC');

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const response = await fetchApi(`/quiz-templates?scope=${scope}&search=${encodeURIComponent(search)}`);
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

  useEffect(() => { if (user) loadTemplates(); }, [scope, user]);
  const filtered = useMemo(() => sharedLinkTemplate && !templates.some((template) => template.id === sharedLinkTemplate.id) ? [sharedLinkTemplate, ...templates] : templates, [templates, sharedLinkTemplate]);

  const createTemplate = async () => {
    if (!selectedQuiz || title.trim().length < 3) return showAlert('Hãy chọn quiz và nhập tên đề mẫu.', 'warning');
    setBusy('create');
    try {
      await fetchApi('/quiz-templates', { method: 'POST', body: JSON.stringify({ quiz_id: selectedQuiz, title: title.trim(), visibility, tags: [] }) });
      setShowCreate(false); setTitle(''); setSelectedQuiz(''); await loadTemplates();
      showAlert('Đã lưu đề và ma trận XML vào ngân hàng chia sẻ.', 'success');
    } catch (error: any) { showAlert(error.message, 'error'); } finally { setBusy(null); }
  };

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

  const importXml = async () => {
    if (!uploadFile) return showAlert('Hãy chọn một tệp XML.', 'warning');
    setBusy('upload');
    try {
      await uploadQuizTemplateXmlApi(uploadFile, {
        title: uploadTitle.trim() || undefined,
        subject: uploadSubject.trim() || undefined,
        visibility: uploadVisibility,
      });
      setShowUpload(false);
      setUploadFile(null);
      setUploadTitle('');
      setUploadSubject('');
      await loadTemplates();
      showAlert('Đã kiểm tra và chia sẻ gói đề XML vào ngân hàng.', 'success');
    } catch (error: any) {
      showAlert(error.message || 'Không thể tải XML lên ngân hàng.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return <div className="max-w-7xl mx-auto px-4 py-10 space-y-6">
    <div className="flex flex-col sm:flex-row gap-4 justify-between border-b pb-6">
      <div><Link href="/instructor" className="text-xs font-bold text-slate-500 flex items-center gap-1 mb-3"><ArrowLeft className="w-4 h-4" /> Instructor Studio</Link><h1 className="text-3xl font-black text-slate-900">Ngân hàng ma trận & đề XML</h1><p className="text-sm text-slate-500 mt-1">Chia sẻ, tải XML hoặc sao chép đề hoàn chỉnh gồm ma trận, câu hỏi và đáp án.</p></div>
      <div className="flex flex-wrap gap-2 self-start">
        <input ref={uploadInputRef} type="file" accept=".xml,application/xml,text/xml" className="hidden" onChange={(event) => { const file = event.target.files?.[0] || null; if (!file) return; setUploadFile(file); setUploadTitle(file.name.replace(/\.xml$/i, '')); setShowUpload(true); event.target.value = ''; }} />
        <button onClick={() => uploadInputRef.current?.click()} className="px-5 py-3 rounded-xl border border-brand-200 bg-white text-brand-700 font-bold flex items-center gap-2"><FileUp className="w-4 h-4" /> Tải XML lên chia sẻ</button>
        <button onClick={() => setShowCreate(true)} className="px-5 py-3 rounded-xl bg-brand-600 text-white font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Lưu quiz vào ngân hàng</button>
      </div>
    </div>
    <div className="flex flex-col md:flex-row gap-3 justify-between">
      <div className="flex gap-2">{([['available', 'Khám phá'], ['mine', 'Của tôi'], ['shared', 'Được chia sẻ']] as const).map(([value, label]) => <button key={value} onClick={() => setScope(value)} className={`px-4 py-2 rounded-xl text-xs font-bold ${scope === value ? 'bg-slate-900 text-white' : 'border bg-white text-slate-600'}`}>{label}</button>)}</div>
      <form onSubmit={(event) => { event.preventDefault(); loadTemplates(); }} className="flex"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tên đề, môn học, tác giả..." className="w-72 px-4 py-2 border rounded-l-xl text-sm" /><button className="px-4 bg-slate-900 text-white rounded-r-xl"><Search className="w-4 h-4" /></button></form>
    </div>
    {loading ? <div className="py-20 text-center"><Loader2 className="w-7 h-7 animate-spin mx-auto" /></div> : filtered.length === 0 ? <div className="py-20 text-center border-2 border-dashed rounded-3xl text-slate-500">Chưa có đề phù hợp.</div> : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">{filtered.map((template) => { const latest = template.versions?.[0]; return <article key={template.id} className="bg-white border rounded-3xl p-5 shadow-sm space-y-4"><div className="flex justify-between"><span className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-black">{template.visibility}</span><span className="text-[11px] text-slate-400">v{latest?.version || template.current_version}</span></div><div><h2 className="font-black text-slate-900">{template.title}</h2><p className="text-xs text-slate-500 mt-1">{template.subject || 'Chưa phân loại'} · {template.owner?.full_name}</p></div><div className="grid grid-cols-3 gap-2 text-center text-xs"><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{latest?.question_count || 0}</strong>Câu</div><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{latest?.total_points || 0}</strong>Điểm</div><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{template.download_count}</strong>Lượt tải</div></div><select value={targetCourses[template.id] || courses[0]?.id || ''} onChange={(event) => setTargetCourses((current) => ({ ...current, [template.id]: event.target.value }))} className="w-full px-3 py-2 border rounded-xl text-xs bg-white">{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select><div className="grid grid-cols-3 gap-2"><button onClick={() => copyTemplate(template)} className="p-2 rounded-xl bg-brand-600 text-white text-xs font-bold flex justify-center gap-1"><BookCopy className="w-4 h-4" /> Dùng</button><button onClick={() => downloadTemplate(template)} className="p-2 rounded-xl border text-xs font-bold flex justify-center gap-1"><Download className="w-4 h-4" /> XML</button>{template.owner?.id === user?.id ? <button onClick={() => createShareLink(template)} className="p-2 rounded-xl border text-xs font-bold flex justify-center gap-1"><Link2 className="w-4 h-4" /> Link</button> : <span className="p-2 text-center text-xs text-slate-400"><Eye className="w-4 h-4 inline" /></span>}</div></article>; })}</div>}
    {showCreate && <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"><div className="bg-white w-full max-w-lg rounded-3xl p-6 space-y-4"><h2 className="text-xl font-black">Lưu quiz thành đề XML</h2><label className="block text-xs font-bold">Quiz nguồn<select value={selectedQuiz} onChange={(event) => { setSelectedQuiz(event.target.value); const selected = quizzes.find((quiz) => quiz.id === event.target.value); if (selected && !title) setTitle(selected.title); }} className="mt-1 w-full p-3 border rounded-xl bg-white"><option value="">-- Chọn quiz --</option>{quizzes.map((quiz) => <option key={quiz.id} value={quiz.id}>{quiz.courseTitle} · {quiz.title}</option>)}</select></label><label className="block text-xs font-bold">Tên đề mẫu<input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-xs font-bold">Quyền chia sẻ<select value={visibility} onChange={(event) => setVisibility(event.target.value as any)} className="mt-1 w-full p-3 border rounded-xl bg-white"><option value="PRIVATE">Riêng tư</option><option value="RESTRICTED">Theo link/danh sách</option><option value="PUBLIC">Mọi giảng viên</option></select></label><div className="flex justify-end gap-2"><button onClick={() => setShowCreate(false)} className="px-4 py-2">Hủy</button><button disabled={busy === 'create'} onClick={createTemplate} className="px-5 py-2 bg-brand-600 text-white rounded-xl font-bold">{busy === 'create' ? 'Đang lưu...' : 'Lưu XML'}</button></div></div></div>}
    {showUpload && <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"><div className="bg-white w-full max-w-lg rounded-3xl p-6 space-y-4"><div><h2 className="text-xl font-black">Chia sẻ gói đề XML</h2><p className="mt-1 text-xs text-slate-500">Hệ thống sẽ kiểm tra ma trận, câu hỏi và đáp án trước khi đưa lên ngân hàng.</p></div><div className="rounded-xl border bg-slate-50 p-3 text-xs font-bold text-slate-700">{uploadFile?.name}</div><label className="block text-xs font-bold">Tên đề<input value={uploadTitle} onChange={(event) => setUploadTitle(event.target.value)} placeholder="Lấy từ metadata XML nếu để trống" className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-xs font-bold">Môn học<input value={uploadSubject} onChange={(event) => setUploadSubject(event.target.value)} placeholder="Lấy từ metadata XML nếu để trống" className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-xs font-bold">Quyền chia sẻ<select value={uploadVisibility} onChange={(event) => setUploadVisibility(event.target.value as typeof uploadVisibility)} className="mt-1 w-full p-3 border rounded-xl bg-white"><option value="PUBLIC">Mọi giảng viên</option><option value="RESTRICTED">Theo link/danh sách</option><option value="PRIVATE">Riêng tư</option></select></label><div className="flex justify-end gap-2"><button onClick={() => setShowUpload(false)} className="px-4 py-2">Hủy</button><button disabled={busy === 'upload'} onClick={importXml} className="px-5 py-2 bg-brand-600 text-white rounded-xl font-bold flex items-center gap-2">{busy === 'upload' && <Loader2 className="w-4 h-4 animate-spin" />}{busy === 'upload' ? 'Đang kiểm tra...' : 'Tải lên & chia sẻ'}</button></div></div></div>}
  </div>;
}
