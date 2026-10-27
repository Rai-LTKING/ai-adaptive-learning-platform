'use client';

import React, { useState, useRef, useEffect } from 'react';
import { safeHref } from '../lib/safe-href';
import { localNowInput } from '../lib/datetime';
import {
  X,
  FileText,
  Calendar,
  Award,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ExternalLink,
  Bookmark,
  Sparkles,
} from 'lucide-react';
import { fetchApi, uploadFileApi } from '../lib/api';
import { useModal } from '../lib/modal-context';
import LessonPicker, { type LessonOption } from './course/LessonPicker';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  courseId: string;
  onAssignmentCreated: () => void;
  lessons?: LessonOption[];
  defaultLessonId?: string | null;
}

export type AssignmentType = 'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL';

export default function CreateAssignmentModal({
  isOpen,
  onClose,
  courseId,
  onAssignmentCreated,
  lessons = [],
  defaultLessonId = null,
}: Props) {
  const { showAlert, showConfirm } = useModal();
  const draftKey = `lms_draft_assignment_${courseId}_new`;
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignmentType, setAssignmentType] = useState<AssignmentType>('REGULAR');
  const [maxScore, setMaxScore] = useState(10);
  const [dueDate, setDueDate] = useState('');
  const [lessonId, setLessonId] = useState<string | null>(defaultLessonId);

  // Attachment upload states
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDraggingAttachment, setIsDraggingAttachment] = useState(false);
  const attachmentFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    try {
      const rawDraft = localStorage.getItem(draftKey);
      if (rawDraft) {
        const draft = JSON.parse(rawDraft);
        if (draft && (draft.title || draft.description || draft.attachmentUrl)) {
          if (draft.title !== undefined) setTitle(draft.title);
          if (draft.description !== undefined) setDescription(draft.description);
          if (draft.assignmentType !== undefined) setAssignmentType(draft.assignmentType);
          if (draft.maxScore !== undefined) setMaxScore(draft.maxScore);
          if (draft.dueDate !== undefined) setDueDate(draft.dueDate);
          if (draft.attachmentUrl !== undefined) setAttachmentUrl(draft.attachmentUrl);
          if (draft.attachmentName !== undefined) setAttachmentName(draft.attachmentName);
          setDraftSavedAt(draft.savedAt || Date.now());
        }
      }
    } catch (e) {
      console.warn('Error reading assignment draft:', e);
    }
  }, [isOpen, draftKey]);

  const handleSaveDraft = (silent = false) => {
    const hasAnyContent = Boolean(title.trim() || description.trim() || attachmentUrl);
    if (!hasAnyContent) {
      if (!silent) showAlert('Chưa có nội dung để lưu bản nháp bài tập.', 'warning');
      return;
    }

    const draftData = {
      title,
      description,
      assignmentType,
      maxScore,
      dueDate,
      attachmentUrl,
      attachmentName,
      savedAt: Date.now(),
    };

    try {
      localStorage.setItem(draftKey, JSON.stringify(draftData));
      setDraftSavedAt(draftData.savedAt);
      if (!silent) {
        showAlert('Đã lưu bản nháp bài tập thành công!', 'success');
      }
    } catch (err) {
      console.warn('Lỗi khi lưu nháp assignment:', err);
    }
  };

  const handleDiscardDraft = async () => {
    const confirmed = await showConfirm('Bạn có chắc chắn muốn xóa bản nháp bài tập này?');
    if (!confirmed) return;

    try {
      localStorage.removeItem(draftKey);
      setDraftSavedAt(null);
      setTitle('');
      setDescription('');
      setAssignmentType('REGULAR');
      setMaxScore(10);
      setDueDate('');
      setAttachmentUrl('');
      setAttachmentName('');
      setError(null);
      showAlert('Đã xóa bản nháp bài tập.', 'info');
    } catch (err) {
      console.error(err);
    }
  };

  const handleCloseModal = () => {
    const hasAnyContent = Boolean(title.trim() || description.trim() || attachmentUrl);
    if (hasAnyContent) {
      try {
        const draftData = {
          title,
          description,
          assignmentType,
          maxScore,
          dueDate,
          attachmentUrl,
          attachmentName,
          savedAt: Date.now(),
        };
        localStorage.setItem(draftKey, JSON.stringify(draftData));
        showAlert('Đã tự động lưu bản nháp bài tập của bạn.', 'info');
      } catch (err) {
        console.warn('Auto-save assignment draft error:', err);
      }
    }
    onClose();
  };

  if (!isOpen) return null;

  const handleUploadAttachment = async (file: File) => {
    if (!file) return;
    setUploadError(null);
    if (file.size > 50 * 1024 * 1024) {
      setUploadError('Tệp đính kèm không được vượt quá 50MB.');
      return;
    }
    setUploadingAttachment(true);
    try {
      const res = await uploadFileApi(file, { folder: 'assignments' });
      const uploadedUrl = res?.secure_url || res?.url;
      if (uploadedUrl) {
        setAttachmentUrl(uploadedUrl);
        setAttachmentName(file.name);
      }
    } catch (err: any) {
      setUploadError(err.message || 'Không thể tải tệp đính kèm lên.');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleAttachmentDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploadingAttachment) {
      setIsDraggingAttachment(true);
    }
  };

  const handleAttachmentDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDraggingAttachment(false);
    }
  };

  const handleAttachmentDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingAttachment(false);
    if (uploadingAttachment) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleUploadAttachment(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề bài tập.');
      return;
    }

    if (!dueDate) {
      setError('Vui lòng chọn thời hạn nộp bài.');
      return;
    }

    const selectedDue = new Date(dueDate);
    if (isNaN(selectedDue.getTime()) || selectedDue <= new Date()) {
      setError('Hạn nộp bài tập phải lớn hơn thời điểm hiện tại.');
      return;
    }

    // Default weight corresponding to the selected classification
    const calculatedWeight =
      assignmentType === 'PRACTICE'
        ? 0
        : assignmentType === 'MIDTERM'
        ? 30
        : assignmentType === 'FINAL'
        ? 50
        : 20;

    setSaving(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          assignment_type: assignmentType,
          lesson_id: lessonId,
          weight: calculatedWeight,
          max_score: Number(maxScore),
          due_date: selectedDue.toISOString(),
          attachments: attachmentUrl ? [{ url: attachmentUrl, name: attachmentName }] : undefined,
        }),
      });

      if (res.success) {
        try {
          localStorage.removeItem(draftKey);
          setDraftSavedAt(null);
        } catch (e) {}
        onAssignmentCreated();
        onClose();
      } else {
        setError(res.message || 'Lỗi khi tạo bài tập.');
      }
    } catch (err: any) {
      setError(err.message || 'Không thể tạo bài tập.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
    >
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-slate-50 to-slate-100/70 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Giao Bài Tập & Tạo Cột Điểm Mới</h3>
              <p className="text-xs text-slate-500">Tự động thiết lập hạn nộp trên Lịch học và đồng bộ vào Sổ điểm</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            className="p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-200/60 transition-colors"
            title="Đóng (tự động lưu nháp)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Draft Notice Banner */}
        {draftSavedAt && (
          <div className="mx-6 mt-3 px-4 py-2 bg-amber-50 text-amber-900 text-xs rounded-2xl border border-amber-200 flex flex-wrap items-center justify-between gap-2 shadow-2xs animate-in fade-in">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Bản nháp đang mở:</strong> Đã khôi phục nội dung bài tập lưu lúc{' '}
                {new Date(draftSavedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ngày ' + new Date(draftSavedAt).toLocaleDateString('vi-VN')}
              </span>
            </div>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="px-2.5 py-1 text-xs font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-100/60 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa bản nháp</span>
            </button>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2.5 text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-bold">{error}</span>
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Tiêu đề bài tập *
            </label>
            <input
              type="text"
              required
              placeholder="VD: Bài tập 02: Xây Dựng API Gateway & Xác Thực JWT"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs"
            />
          </div>

          {lessons.length > 0 && (
            <LessonPicker lessons={lessons} value={lessonId} onChange={setLessonId} hint="Gắn vào bài học để sinh viên thấy ngay trong bài; để trống nếu dùng chung cho cả khóa." />
          )}

          {/* Classification & Weight Selector (Matching Quiz) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-bold text-slate-700">
                Phân loại bài tập & Trọng số tính điểm *
              </label>
              <span className="text-xs text-slate-500 font-medium">
                Tự động gán vào Sổ điểm môn học
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Option 1: Practice */}
              <button
                type="button"
                onClick={() => setAssignmentType('PRACTICE')}
                className={`p-3 rounded-2xl border text-left transition-all ${
                  assignmentType === 'PRACTICE'
                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Ôn tập kiến thức
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    0% Điểm
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Luyện tập củng cố kiến thức, không tính vào điểm tổng kết môn học.
                </p>
              </button>

              {/* Option 2: Regular */}
              <button
                type="button"
                onClick={() => setAssignmentType('REGULAR')}
                className={`p-3 rounded-2xl border text-left transition-all ${
                  assignmentType === 'REGULAR'
                    ? 'border-blue-500 bg-blue-50/70 text-blue-900 ring-2 ring-blue-500/20 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-500" />
                    Điểm thường kỳ
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                    20% Điểm
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Lấy điểm trung bình các bài tập thường kỳ (chiếm 20% điểm môn học).
                </p>
              </button>

              {/* Option 3: Midterm */}
              <button
                type="button"
                onClick={() => setAssignmentType('MIDTERM')}
                className={`p-3 rounded-2xl border text-left transition-all ${
                  assignmentType === 'MIDTERM'
                    ? 'border-purple-500 bg-purple-50/70 text-purple-900 ring-2 ring-purple-500/20 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-purple-500" />
                    Điểm giữa kỳ
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                    30% Điểm
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Bài tập lớn hoặc đồ án giữa kỳ (chiếm 30% điểm môn học).
                </p>
              </button>

              {/* Option 4: Final */}
              <button
                type="button"
                onClick={() => setAssignmentType('FINAL')}
                className={`p-3 rounded-2xl border text-left transition-all ${
                  assignmentType === 'FINAL'
                    ? 'border-rose-500 bg-rose-50/70 text-rose-900 ring-2 ring-rose-500/20 shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    Điểm cuối kỳ
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                    50% Điểm
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Đồ án tốt nghiệp / Báo cáo kết thúc học phần (chiếm 50% điểm môn học).
                </p>
              </button>
            </div>
          </div>

          {/* Dates & Score scale */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-brand-600" />
                Hạn chót nộp bài *
              </label>
              <input
                type="datetime-local"
                min={localNowInput()}
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-brand-600" />
                Thang điểm tối đa *
              </label>
              <input
                type="number"
                min="1"
                max="100"
                required
                value={maxScore}
                onChange={(e) => setMaxScore(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Mô tả / Đề bài chi tiết
            </label>
            <textarea
              rows={3}
              placeholder="Nhập yêu cầu, hướng dẫn nộp bài hoặc các tiêu chí chấm điểm..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs leading-relaxed"
            />
          </div>

          {/* Attachments Section */}
          <div className="space-y-2">
            <label className="block font-bold text-slate-700">
              Tài liệu đề bài đính kèm (Tùy chọn)
            </label>

            {uploadError && (
              <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            {attachmentUrl ? (
              <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate text-xs">
                      {attachmentName || 'Tài liệu đính kèm'}
                    </p>
                    <a
                      href={safeHref(attachmentUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-emerald-700 hover:underline flex items-center gap-1 mt-0.5"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Xem tài liệu đã tải lên
                    </a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentUrl('');
                    setAttachmentName('');
                  }}
                  className="p-1.5 text-slate-500 hover:text-rose-600 rounded-xl hover:bg-rose-50 transition-colors shrink-0"
                  title="Xóa tệp"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div
                onClick={() => !uploadingAttachment && attachmentFileInputRef.current?.click()}
                onDragOver={handleAttachmentDragOver}
                onDragEnter={handleAttachmentDragOver}
                onDragLeave={handleAttachmentDragLeave}
                onDrop={handleAttachmentDrop}
                className={`border-2 border-dashed rounded-2xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  uploadingAttachment
                    ? 'border-brand-300 bg-brand-50/30 cursor-wait'
                    : isDraggingAttachment
                    ? 'border-brand-600 bg-brand-50 scale-[1.01] ring-4 ring-brand-500/10'
                    : 'border-slate-200 hover:border-brand-400 hover:bg-brand-50/30'
                }`}
              >
                <input
                  ref={attachmentFileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.docx,.doc,.zip,.rar,.png,.jpg,.jpeg,.pptx,.xlsx"
                  disabled={uploadingAttachment}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadAttachment(f);
                  }}
                />
                {uploadingAttachment ? (
                  <>
                    <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
                    <span className="font-bold text-brand-700 text-xs">Đang tải tài liệu lên Cloudinary...</span>
                  </>
                ) : (
                  <>
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                      isDraggingAttachment ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600'
                    }`}>
                      <UploadCloud className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-slate-700 text-xs">
                      {isDraggingAttachment ? 'Thả file đề bài vào đây ngay...' : 'Đính kèm file đề bài (PDF, DOCX, ZIP...)'}
                    </span>
                    <span className="text-xs text-slate-500">Bấm hoặc kéo thả tệp vào đây (Tối đa 50MB)</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleCloseModal}
              className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => handleSaveDraft(false)}
              disabled={saving || uploadingAttachment}
              className="px-4 py-2.5 rounded-xl border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 font-bold text-xs transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
              title="Lưu tạm bản nháp bài tập vào trình duyệt"
            >
              <Bookmark className="w-4 h-4 text-amber-600" />
              <span>Lưu Bản Nháp</span>
            </button>
            <button
              type="submit"
              disabled={saving || uploadingAttachment}
              className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 disabled:opacity-50 flex items-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang tạo và đồng bộ...
                </>
              ) : (
                'Giao Bài Tập & Đồng Bộ Sổ Điểm'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
