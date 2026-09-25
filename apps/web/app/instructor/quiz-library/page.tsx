'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BookCopy, Download, FileUp, Link2, Loader2, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { API_BASE_URL, fetchApi } from '../../../lib/api';
import { copiedQuizSetupPath } from '../../../lib/quiz-template-copy';
import { useAuth } from '../../../lib/auth-context';
import { useModal } from '../../../lib/modal-context';
import { QuizTemplateImportDialog, QuizTemplateSaveDialog, TemplateVisibility } from '../../../components/QuizTemplateDialogs';

type Scope = 'available' | 'mine' | 'shared' | 'removed';
type TemplateVersion = { version: number; question_count: number; total_points: number; created_at: string };
type Template = {
  id: string; title: string; description: string | null; subject: string | null; tags: string[];
  visibility: TemplateVisibility; status: string; current_version: number; download_count: number;
  owner: { id: string; full_name: string }; versions: TemplateVersion[];
};
type Course = { id: string; title: string };
type QuizSource = { id: string; title: string; courseTitle: string };

const visibilityLabels: Record<TemplateVisibility, string> = { PRIVATE: 'Riêng tư', RESTRICTED: 'Theo link', PUBLIC: 'Công khai' };
const scopes: [Scope, string][] = [['available', 'Khám phá'], ['mine', 'Của tôi'], ['shared', 'Được chia sẻ'], ['removed', 'Đã xóa']];
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.';

export default function QuizTemplateLibraryPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { showAlert, showConfirm } = useModal();
  const [scope, setScope] = useState<Scope>('available');
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState('');
  const [sort, setSort] = useState('UPDATED_DESC');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [sharedLinkTemplate, setSharedLinkTemplate] = useState<Template | null>(null);
  const [shareTokens, setShareTokens] = useState<Record<string, string>>({});
  const [courses, setCourses] = useState<Course[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [coursesError, setCoursesError] = useState(false);
  const [quizzes, setQuizzes] = useState<QuizSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [usingTemplate, setUsingTemplate] = useState<Template | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [detail, setDetail] = useState<Template | null>(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: '', subject: '', description: '', tags: '' });
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ scope, search, sort });
      if (visibility) params.set('visibility', visibility);
      const response = await fetchApi(`/quiz-templates?${params}`);
      setTemplates(response.data.templates || []);
    } catch (error) {
      void showAlert(errorMessage(error), 'error');
    } finally {
      setLoading(false);
    }
  }, [scope, search, sort, visibility, showAlert]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !['INSTRUCTOR', 'ADMIN'].includes(user.role)) { router.replace('/'); return; }
    fetchApi('/courses/instructor/my-created').then(async (response) => {
      const owned: Course[] = response.data.courses || [];
      setCourses(owned);
      setCoursesLoading(false);
      const details = await Promise.all(owned.map((course) => fetchApi(`/courses/${course.id}`).catch(() => null)));
      setQuizzes(details.flatMap((item, index) => (item?.data?.course?.quizzes || []).map((quiz: { id: string; title: string }) => ({ ...quiz, courseTitle: owned[index].title }))));
    }).catch(() => setCoursesError(true)).finally(() => setCoursesLoading(false));
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    const token = new URLSearchParams(window.location.search).get('share');
    if (!token) return;
    fetchApi(`/quiz-templates/shared/${encodeURIComponent(token)}`).then((response) => {
      const template: Template = response.data.template;
      setSharedLinkTemplate(template);
      setShareTokens((current) => ({ ...current, [template.id]: token }));
    }).catch((error) => void showAlert(errorMessage(error), 'error'));
  }, [user, showAlert]);

  useEffect(() => { if (user) void loadTemplates(); }, [scope, visibility, sort, user]);
  const visibleTemplates = useMemo(() => scope === 'available' && sharedLinkTemplate && !templates.some((item) => item.id === sharedLinkTemplate.id)
    ? [sharedLinkTemplate, ...templates] : templates, [scope, sharedLinkTemplate, templates]);

  const openDetail = async (template: Template) => {
    setBusy(`detail-${template.id}`);
    try {
      const shareToken = shareTokens[template.id];
      const query = shareToken ? `?shareToken=${encodeURIComponent(shareToken)}` : '';
      const response = await fetchApi(`/quiz-templates/${template.id}${query}`);
      setDetail(response.data.template);
      setEditForm({ title: template.title, subject: template.subject || '', description: template.description || '', tags: template.tags.join(', ') });
      setEditing(false);
    } catch (error) { void showAlert(errorMessage(error), 'error'); }
    finally { setBusy(null); }
  };

  const downloadTemplate = async (template: Template, version?: number) => {
    setBusy(`download-${template.id}`);
    try {
      const params = new URLSearchParams();
      if (shareTokens[template.id]) params.set('shareToken', shareTokens[template.id]);
      if (version) params.set('version', String(version));
      const token = localStorage.getItem('lms_token');
      const response = await fetch(`${API_BASE_URL}/quiz-templates/${template.id}/download${params.size ? `?${params}` : ''}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!response.ok) throw new Error('Không thể tải XML.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${template.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}-v${version || template.current_version}.xml`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) { void showAlert(errorMessage(error), 'error'); }
    finally { setBusy(null); }
  };

  const copyTemplate = async (template: Template, courseId: string) => {
    if (!courseId) return;
    setBusy(`copy-${template.id}`);
    try {
      const response = await fetchApi(`/quiz-templates/${template.id}/copy`, { method: 'POST', body: JSON.stringify({ course_id: courseId, share_token: shareTokens[template.id] }) });
      router.push(copiedQuizSetupPath(courseId, response.data.quiz.id));
    } catch (error) { void showAlert(errorMessage(error), 'error'); }
    finally { setBusy(null); }
  };

  const createShareLink = async (template: Template) => {
    try {
      const response = await fetchApi(`/quiz-templates/${template.id}/share-link`, { method: 'POST', body: '{}' });
      await navigator.clipboard.writeText(`${window.location.origin}/instructor/quiz-library?share=${response.data.token}`);
      void showAlert('Đã sao chép link chia sẻ dành cho giảng viên.', 'success');
    } catch (error) { void showAlert(errorMessage(error), 'error'); }
  };

  const updateVisibility = async (template: Template, value: TemplateVisibility) => {
    try {
      await fetchApi(`/quiz-templates/${template.id}`, { method: 'PATCH', body: JSON.stringify({ visibility: value }) });
      setTemplates((items) => items.map((item) => item.id === template.id ? { ...item, visibility: value } : item));
      setDetail((item) => item?.id === template.id ? { ...item, visibility: value } : item);
      void showAlert('Đã cập nhật quyền chia sẻ đề.', 'success');
    } catch (error) { void showAlert(errorMessage(error), 'error'); }
  };

  const changeStatus = async (template: Template, action: 'remove' | 'restore') => {
    if (action === 'remove') {
      const confirmed = await showConfirm({ title: 'Xóa đề khỏi ngân hàng?', message: 'Đề sẽ không còn xuất hiện với người khác và link chia sẻ ngừng hoạt động. Quiz đã sao chép không bị ảnh hưởng. Bạn có thể khôi phục sau.', type: 'danger', confirmText: 'Chuyển vào Đã xóa' });
      if (!confirmed) return;
    }
    setBusy(`${action}-${template.id}`);
    try {
      await fetchApi(`/quiz-templates/${template.id}${action === 'restore' ? '/restore' : ''}`, { method: action === 'restore' ? 'POST' : 'DELETE' });
      setTemplates((items) => items.filter((item) => item.id !== template.id));
      setSharedLinkTemplate((item) => item?.id === template.id ? null : item);
      setDetail(null);
      void showAlert(action === 'remove' ? 'Đã chuyển đề vào mục Đã xóa.' : 'Đã khôi phục đề.', 'success');
    } catch (error) { void showAlert(errorMessage(error), 'error'); }
    finally { setBusy(null); }
  };

  const saveMetadata = async (event: FormEvent) => {
    event.preventDefault();
    if (!detail) return;
    setBusy(`edit-${detail.id}`);
    try {
      const tags = editForm.tags.split(',').map((tag) => tag.trim()).filter(Boolean);
      const response = await fetchApi(`/quiz-templates/${detail.id}`, { method: 'PATCH', body: JSON.stringify({ title: editForm.title, subject: editForm.subject, description: editForm.description, tags }) });
      setDetail((item) => item ? { ...item, ...response.data.template } : null);
      setTemplates((items) => items.map((item) => item.id === detail.id ? { ...item, ...response.data.template } : item));
      setEditing(false);
      void showAlert('Đã cập nhật thông tin đề.', 'success');
    } catch (error) { void showAlert(errorMessage(error), 'error'); }
    finally { setBusy(null); }
  };

  return <div className="max-w-7xl mx-auto px-4 py-10 space-y-6">
    <div className="flex flex-col sm:flex-row gap-4 justify-between border-b pb-6">
      <div><Link href="/instructor" className="text-xs font-bold text-slate-500 flex items-center gap-1 mb-3"><ArrowLeft className="w-4 h-4" /> Instructor Studio</Link><h1 className="text-3xl font-black text-slate-900">Ngân hàng đề XML</h1><p className="text-sm text-slate-500 mt-1">Lưu, quản lý phiên bản, chia sẻ và tái sử dụng trọn bộ quiz.</p></div>
      <div className="flex flex-wrap gap-2 self-start">
        <input ref={uploadInputRef} type="file" accept=".xml,application/xml,text/xml" className="hidden" onChange={(event) => { const file = event.target.files?.[0] || null; if (!file) return; setUploadFile(file); setShowUpload(true); event.target.value = ''; }} />
        <button onClick={() => uploadInputRef.current?.click()} className="px-5 py-3 rounded-xl border bg-white text-brand-700 font-bold flex items-center gap-2"><FileUp className="w-4 h-4" /> Import XML</button>
        <button onClick={() => setShowCreate(true)} className="px-5 py-3 rounded-xl bg-brand-600 text-white font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Lưu quiz vào ngân hàng</button>
      </div>
    </div>
    <div className="flex flex-col lg:flex-row gap-3 justify-between">
      <div className="flex flex-wrap gap-2">{scopes.map(([value, label]) => <button key={value} onClick={() => setScope(value)} aria-current={scope === value ? 'page' : undefined} className={`px-4 py-2 rounded-xl text-xs font-bold ${scope === value ? 'bg-slate-900 text-white' : 'border bg-white text-slate-600'}`}>{label}</button>)}</div>
      <form onSubmit={(event) => { event.preventDefault(); void loadTemplates(); }} className="flex flex-wrap gap-2">
        <select aria-label="Quyền chia sẻ" value={visibility} onChange={(event) => setVisibility(event.target.value)} className="px-3 py-2 border rounded-xl bg-white text-sm"><option value="">Mọi quyền chia sẻ</option>{Object.entries(visibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="Sắp xếp đề" value={sort} onChange={(event) => setSort(event.target.value)} className="px-3 py-2 border rounded-xl bg-white text-sm"><option value="UPDATED_DESC">Mới cập nhật</option><option value="CREATED_DESC">Mới tạo</option><option value="TITLE_ASC">Theo tiêu đề</option></select>
        <div className="flex"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tên đề, môn học, tác giả..." aria-label="Tìm đề" className="w-64 px-4 py-2 border rounded-l-xl text-sm" /><button className="px-4 bg-slate-900 text-white rounded-r-xl" aria-label="Tìm đề"><Search className="w-4 h-4" /></button></div>
      </form>
    </div>
    {loading ? <div className="py-20 text-center"><Loader2 className="w-7 h-7 animate-spin mx-auto" /></div> : visibleTemplates.length === 0 ? <div className="py-20 text-center border-2 border-dashed rounded-3xl text-slate-500">{scope === 'removed' ? 'Chưa có đề nào trong mục Đã xóa.' : 'Chưa có đề phù hợp.'}</div> : <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">{visibleTemplates.map((template) => {
      const latest = template.versions?.[0];
      const isOwner = template.owner?.id === user?.id || user?.role === 'ADMIN';
      const disabled = busy !== null;
      return <article key={template.id} className="bg-white border rounded-3xl p-5 shadow-sm space-y-4">
        <div className="flex justify-between gap-2">{isOwner && scope !== 'removed' ? <select aria-label={`Quyền chia sẻ ${template.title}`} value={template.visibility} onChange={(event) => void updateVisibility(template, event.target.value as TemplateVisibility)} className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold border border-indigo-100">{Object.entries(visibilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select> : <span className="px-2 py-1 rounded-lg bg-slate-50 text-slate-600 text-xs font-bold">{scope === 'removed' ? 'Đã xóa' : visibilityLabels[template.visibility]}</span>}<span className="text-xs text-slate-400">v{latest?.version || template.current_version}</span></div>
        <div><h2 className="font-black text-slate-900">{template.title}</h2><p className="text-xs text-slate-500 mt-1">{template.subject || 'Chưa phân loại'} · {template.owner?.full_name}</p></div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs"><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{latest?.question_count ?? 0}</strong>Câu</div><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{latest?.total_points ?? 0}</strong>Điểm</div><div className="bg-slate-50 p-2 rounded-xl"><strong className="block">{template.download_count}</strong>Lượt tải</div></div>
        {scope !== 'removed' && <div className="grid grid-cols-2 gap-2"><button disabled={disabled} onClick={() => { setSelectedCourseId(''); setUsingTemplate(template); }} className="p-2 rounded-xl bg-brand-600 text-white text-xs font-bold flex justify-center gap-1 disabled:opacity-50"><BookCopy className="w-4 h-4" /> Dùng đề</button><button disabled={disabled} onClick={() => void openDetail(template)} className="p-2 rounded-xl border text-xs font-bold disabled:opacity-50">Chi tiết · XML</button></div>}
        {isOwner && scope === 'removed' && <button disabled={disabled} onClick={() => void changeStatus(template, 'restore')} className="text-sm font-semibold text-emerald-700 flex items-center gap-1 disabled:opacity-50"><RotateCcw className="w-4 h-4" /> Khôi phục</button>}
      </article>;
    })}</div>}
    {detail && <div role="dialog" aria-modal="true" aria-labelledby="template-detail-title" className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null); }}><div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
      <div className="flex justify-between gap-3"><div><h2 id="template-detail-title" className="text-xl font-black">{detail.title}</h2><p className="text-sm text-slate-500">{detail.subject || 'Chưa phân loại'} · {detail.owner?.full_name}</p></div><button onClick={() => setDetail(null)} aria-label="Đóng chi tiết"><X className="w-5 h-5" /></button></div>
      {detail.description && <p className="text-sm text-slate-600 whitespace-pre-wrap">{detail.description}</p>}
      {detail.tags?.length > 0 && <div className="flex flex-wrap gap-1">{detail.tags.map((tag) => <span key={tag} className="px-2 py-1 rounded bg-slate-100 text-xs">{tag}</span>)}</div>}
      {(detail.owner?.id === user?.id || user?.role === 'ADMIN') && !editing && <div className="flex flex-wrap gap-4"><button onClick={() => setEditing(true)} className="flex items-center gap-1 text-sm text-indigo-700 font-semibold"><Pencil className="w-4 h-4" /> Sửa thông tin</button>{detail.visibility === 'RESTRICTED' && <button onClick={() => void createShareLink(detail)} className="flex items-center gap-1 text-sm text-indigo-700 font-semibold"><Link2 className="w-4 h-4" /> Sao chép link</button>}<button onClick={() => void changeStatus(detail, 'remove')} className="flex items-center gap-1 text-sm text-red-600 font-semibold"><Trash2 className="w-4 h-4" /> Xóa đề</button></div>}
      {detail.visibility === 'PRIVATE' && <p className="text-xs text-slate-500">Đề riêng tư chỉ chủ sở hữu được truy cập. Chuyển sang Theo link nếu muốn chia sẻ.</p>}
      {editing && <form onSubmit={(event) => void saveMetadata(event)} className="space-y-3 border rounded-xl p-4"><label className="block text-sm font-semibold">Tên đề<input required minLength={3} maxLength={200} value={editForm.title} onChange={(event) => setEditForm({ ...editForm, title: event.target.value })} className="block w-full border rounded-lg p-2 mt-1" /></label><label className="block text-sm font-semibold">Môn học<input maxLength={200} value={editForm.subject} onChange={(event) => setEditForm({ ...editForm, subject: event.target.value })} className="block w-full border rounded-lg p-2 mt-1" /></label><label className="block text-sm font-semibold">Mô tả<textarea maxLength={5000} value={editForm.description} onChange={(event) => setEditForm({ ...editForm, description: event.target.value })} className="block w-full border rounded-lg p-2 mt-1" /></label><label className="block text-sm font-semibold">Nhãn (ngăn bằng dấu phẩy)<input value={editForm.tags} onChange={(event) => setEditForm({ ...editForm, tags: event.target.value })} className="block w-full border rounded-lg p-2 mt-1" /></label><div className="flex gap-2"><button type="submit" disabled={busy !== null} className="px-3 py-2 rounded-lg bg-brand-600 text-white text-sm">Lưu thay đổi</button><button type="button" onClick={() => setEditing(false)} className="px-3 py-2 rounded-lg border text-sm">Hủy</button></div></form>}
      <div><h3 className="font-bold mb-2">Các phiên bản XML</h3><div className="space-y-2">{detail.versions?.map((version) => <div key={version.version} className="flex items-center justify-between border rounded-xl p-3 text-sm"><div><strong>Phiên bản {version.version}</strong><p className="text-xs text-slate-500">{version.question_count} câu · {version.total_points} điểm · {new Date(version.created_at).toLocaleDateString('vi-VN')}</p></div><button onClick={() => void downloadTemplate(detail, version.version)} disabled={busy !== null} className="flex items-center gap-1 text-indigo-700 font-semibold disabled:opacity-50"><Download className="w-4 h-4" /> Tải XML</button></div>)}</div></div>
    </div></div>}
    {usingTemplate && <div role="dialog" aria-modal="true" aria-labelledby="use-template-title" className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setUsingTemplate(null); }}><div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-5 shadow-xl">
      <div className="flex justify-between gap-3"><div><h2 id="use-template-title" className="text-xl font-black">Tạo quiz từ đề XML</h2><p className="text-sm text-slate-500 mt-1">{usingTemplate.title}</p></div><button type="button" disabled={Boolean(busy)} onClick={() => setUsingTemplate(null)} aria-label="Đóng chọn khóa học"><X className="w-5 h-5" /></button></div>
      <label className="block text-sm font-bold">Chọn khóa học<select autoFocus value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)} className="mt-2 block w-full rounded-xl border bg-white px-3 py-3"><option value="">-- Chọn khóa học --</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
      {coursesLoading ? <p className="text-sm text-slate-500">Đang tải khóa học...</p> : coursesError ? <p role="alert" className="text-sm text-red-700">Không thể tải danh sách khóa học. Vui lòng tải lại trang.</p> : courses.length === 0 ? <p className="text-sm text-amber-700">Bạn cần tạo khóa học trước khi dùng đề này.</p> : null}
      <p className="text-xs text-slate-500">Hệ thống sẽ tạo bản nháp độc lập và mở bước 1 · Thiết lập. Tên trùng trong khóa học sẽ được thêm số.</p>
      <div className="flex justify-end gap-2"><button type="button" disabled={Boolean(busy)} onClick={() => setUsingTemplate(null)} className="rounded-xl border px-4 py-2 text-sm font-bold">Hủy</button><button type="button" disabled={!selectedCourseId || Boolean(busy)} onClick={() => void copyTemplate(usingTemplate, selectedCourseId)} className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Đang tạo...' : 'Tiếp tục thiết lập'}</button></div>
    </div></div>}
    <QuizTemplateSaveDialog open={showCreate} onClose={() => setShowCreate(false)} sources={quizzes.map((quiz) => ({ id: quiz.id, title: quiz.title, label: `${quiz.courseTitle} · ${quiz.title}` }))} onSaved={async () => { await loadTemplates(); void showAlert('Đã lưu đề XML vào ngân hàng.', 'success'); }} onError={(message) => void showAlert(message, 'error')} />
    <QuizTemplateImportDialog open={showUpload} file={uploadFile} onClose={() => { setShowUpload(false); setUploadFile(null); }} onImported={async () => { await loadTemplates(); void showAlert('Đã import đề XML vào ngân hàng.', 'success'); }} onError={(message) => void showAlert(message, 'error')} />
  </div>;
}
