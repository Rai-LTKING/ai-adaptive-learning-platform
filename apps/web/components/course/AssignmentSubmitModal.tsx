'use client';

import React, { useRef, useState } from 'react';
import { safeHref } from '../../lib/safe-href';
import { AlertCircle, CalendarClock, ExternalLink, FileText, Info, Loader2, Paperclip, UploadCloud, X } from 'lucide-react';
import { fetchApi, uploadFileApi } from '../../lib/api';
import { useModal } from '../../lib/modal-context';
import { formatDateTime } from '../../lib/course-structure';
import SubmissionTimelineInfo from './SubmissionTimelineInfo';
import { useEscapeClose } from '../ui/Overlay';

interface AssignmentAttachment {
  url: string;
  name?: string;
}

export interface SubmittableAssignment {
  id: string;
  title: string;
  description?: string | null;
  due_date: string;
  max_score?: number;
  attachments?: AssignmentAttachment[] | null;
  my_submission?: {
    content?: string | null;
    file_url?: string | null;
    score?: number | null;
    submitted_at?: string | null;
    first_submitted_at?: string | null;
    last_edited_at?: string | null;
    edit_count?: number | null;
    graded_at?: string | null;
  } | null;
}

interface AssignmentSubmitModalProps {
  assignment: SubmittableAssignment;
  onClose: () => void;
  /** Gọi sau khi nộp / sửa thành công, kèm dữ liệu trả về từ API. */
  onSubmitted: (data: any) => void;
}

function fileNameFromUrl(url: string): string {
  if (!url) return '';
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
  } catch {
    return decodeURIComponent(url.split('/').pop()?.split('?')[0] || '');
  }
}

export default function AssignmentSubmitModal({ assignment, onClose, onSubmitted }: AssignmentSubmitModalProps) {
  // Esc để đóng (như mọi hộp thoại khác).
  useEscapeClose(true, onClose);
  const { showAlert } = useModal();
  const existing = assignment.my_submission || null;
  const hasSubmitted = Boolean(existing && (existing.content || existing.file_url));
  const isGraded = existing?.score !== null && existing?.score !== undefined;
  const isOverdue = new Date(assignment.due_date).getTime() < Date.now();

  const [content, setContent] = useState(existing?.content || '');
  const [fileUrl, setFileUrl] = useState(existing?.file_url || '');
  const [fileName, setFileName] = useState(existing?.file_url ? fileNameFromUrl(existing.file_url) || 'Tệp bài nộp đã đính kèm' : '');
  const [fileMode, setFileMode] = useState<'upload' | 'url'>('upload');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const attachments = Array.isArray(assignment.attachments) ? assignment.attachments.filter((item) => item?.url) : [];

  const uploadFile = async (file: File) => {
    setUploadError(null);
    if (file.size > 50 * 1024 * 1024) {
      setUploadError('Kích thước tệp không được vượt quá 50MB.');
      return;
    }
    setUploading(true);
    try {
      const res = await uploadFileApi(file, { folder: 'assignments' });
      const uploadedUrl = res?.secure_url || res?.url;
      if (uploadedUrl) {
        setFileUrl(uploadedUrl);
        setFileName(file.name);
      } else {
        setUploadError('Không nhận được đường dẫn tệp sau khi tải lên.');
      }
    } catch (err: any) {
      setUploadError(err.message || 'Không thể tải tệp lên.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!content.trim() && !fileUrl.trim()) {
      // Báo ngay dưới ô nhập thay vì mở thêm hộp thoại chồng lên hộp nộp bài.
      setFormError('Nhập bài làm hoặc đính kèm tệp trước khi nộp.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetchApi(`/assignments/${assignment.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ content: content.trim() || undefined, file_url: fileUrl.trim() || undefined }),
      });
      if (res.data?.unchanged) {
        showAlert(res.message || 'Bài nộp không có thay đổi.', 'info');
        return;
      }
      onSubmitted(res.data);
      onClose();
      showAlert({
        title: hasSubmitted ? 'Đã cập nhật bài nộp' : 'Đã nộp bài',
        message: res.message || 'Bài làm của bạn đã được ghi nhận.',
        type: 'success',
      });
    } catch (err: any) {
      showAlert(err.message || 'Nộp bài thất bại', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 animate-pop duration-150">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100">
          <div className="min-w-0">
            <p className="text-xs font-bold text-brand-600">{hasSubmitted ? 'Sửa bài đã nộp' : 'Nộp bài tập'}</p>
            <h3 className="text-base font-bold text-slate-900 leading-snug">{assignment.title}</h3>
            <p className={`mt-1 text-xs flex items-center gap-1 ${isOverdue ? 'text-rose-600 font-bold' : 'text-slate-500'}`}>
              <CalendarClock className="w-3.5 h-3.5" /> Hạn nộp: {formatDateTime(assignment.due_date)}{isOverdue && ' · đã quá hạn'}
              {assignment.max_score ? <span className="text-slate-500 font-normal"> · thang {assignment.max_score} điểm</span> : null}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {assignment.description && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-700 leading-relaxed whitespace-pre-line">
              {assignment.description}
            </div>
          )}
          {attachments.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-bold text-slate-700">Tài liệu đề bài</p>
              {attachments.map((item) => (
                <a key={item.url} href={safeHref(item.url)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:border-brand-300 hover:bg-brand-50/40 text-brand-700 font-semibold">
                  <Paperclip className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.name || fileNameFromUrl(item.url) || 'Tệp đính kèm'}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 ml-auto" />
                </a>
              ))}
            </div>
          )}

          {hasSubmitted && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
              <p className="font-bold flex items-center gap-1.5"><Info className="w-4 h-4" /> Bạn đã nộp bài này</p>
              <SubmissionTimelineInfo submission={existing} dueDate={assignment.due_date} />
              <p className="text-xs leading-relaxed">
                Nếu thay đổi và nộp lại, hệ thống ghi nhận là <strong>một lần sửa bài</strong> kèm thời gian; giảng viên sẽ thấy bài đã được sửa
                {isGraded ? ' (bài đã được chấm, sửa bây giờ giảng viên sẽ thấy là sửa sau khi chấm)' : ''}.
              </p>
            </div>
          )}

          <label className="block">
            <span className="block font-bold text-slate-700 mb-1.5">Bài làm</span>
            <textarea
              rows={4}
              placeholder="Nhập bài làm (hoặc đính kèm tệp bên dưới)"
              value={content}
              onChange={(event) => {
                setContent(event.target.value);
                if (formError) setFormError(null);
              }}
              aria-invalid={formError ? true : undefined}
              className={`w-full px-3.5 py-2.5 rounded-xl border focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs ${formError ? 'border-rose-300' : 'border-slate-200'}`}
            />
            {formError && (
              <span role="alert" className="mt-1 block text-xs font-semibold text-rose-600">
                {formError}
              </span>
            )}
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="block font-bold text-slate-700">Tệp bài nộp đính kèm</span>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
                {(['upload', 'url'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFileMode(mode)}
                    className={`px-2.5 py-1 rounded-md transition-ui ${fileMode === mode ? 'bg-white text-slate-900 shadow-2xs font-bold' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    {mode === 'upload' ? 'Tải tệp lên' : 'Dán link ngoài'}
                  </button>
                ))}
              </div>
            </div>

            {uploadError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {uploadError}
              </div>
            )}

            {fileMode === 'upload' ? (
              fileUrl ? (
                <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{fileName || 'Tệp bài nộp đã đính kèm'}</p>
                      <a href={safeHref(fileUrl)} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-700 hover:underline inline-flex items-center gap-1 mt-0.5">
                        <ExternalLink className="w-3 h-3" /> Xem tệp đã tải lên
                      </a>
                    </div>
                  </div>
                  <button type="button" onClick={() => { setFileUrl(''); setFileName(''); }} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100" title="Gỡ tệp">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => !uploading && fileInputRef.current?.click()}
                  onDragOver={(event) => { event.preventDefault(); if (!uploading) setDragging(true); }}
                  onDragLeave={(event) => { event.preventDefault(); if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    const file = event.dataTransfer?.files?.[0];
                    if (file && !uploading) void uploadFile(file);
                  }}
                  className={`border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-ui ${uploading ? 'border-brand-300 bg-brand-50/30 cursor-wait' : dragging ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-brand-400 hover:bg-slate-50/80'}`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    disabled={uploading}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void uploadFile(file);
                    }}
                  />
                  {uploading ? (
                    <>
                      <Loader2 className="w-7 h-7 text-brand-600 animate-spin" />
                      <span className="font-bold text-brand-700">Đang tải lên…</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-7 h-7 text-brand-600" />
                      <span className="font-bold text-slate-800">{dragging ? 'Thả tệp vào đây...' : 'Bấm để chọn tệp hoặc kéo thả vào đây'}</span>
                      <span className="text-xs text-slate-500">PDF, DOCX, ZIP, ảnh · tối đa 50MB</span>
                    </>
                  )}
                </div>
              )
            ) : (
              <div>
                <input
                  type="url"
                  placeholder="https://drive.google.com/... hoặc https://github.com/..."
                  value={fileUrl}
                  onChange={(event) => { setFileUrl(event.target.value); setFileName(''); }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 font-mono"
                />
                <p className="text-xs text-slate-500 mt-1">Liên kết</p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold">
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold shadow-md shadow-brand-500/20 disabled:opacity-50 flex items-center gap-1.5"
            >
              {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Đang gửi...</> : hasSubmitted ? 'Lưu bài đã sửa' : 'Xác nhận nộp bài'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
