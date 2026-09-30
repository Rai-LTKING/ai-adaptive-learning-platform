'use client';

import React, { useState, useRef } from 'react';
import { X, Upload, Plus, FileText, Loader2, Link as LinkIcon, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { uploadFileApi, fetchApi } from '../lib/api';
import LessonPicker, { type LessonOption } from './course/LessonPicker';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  courseId: string;
  onMaterialAdded: () => void;
  lessons?: LessonOption[];
  defaultLessonId?: string | null;
}

export default function AddMaterialModal({
  isOpen,
  onClose,
  courseId,
  onMaterialAdded,
  lessons = [],
  defaultLessonId = null,
}: Props) {
  const { token } = useAuth();
  const [mode, setMode] = useState<'upload' | 'url'>('upload');
  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [fileType, setFileType] = useState('pdf');
  const [lessonId, setLessonId] = useState<string | null>(defaultLessonId);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const processFile = async (file: File) => {
    if (!fileName.trim()) {
      setFileName(file.name.replace(/\.[^/.]+$/, ''));
    }

    // Auto-detect file type
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'pdf') setFileType('pdf');
    else if (['pptx', 'ppt'].includes(ext || '')) setFileType('slide');
    else if (['docx', 'doc', 'txt'].includes(ext || '')) setFileType('doc');
    else if (['zip', 'rar', 'tar', 'gz'].includes(ext || '')) setFileType('source_code');
    else setFileType('other');

    setIsUploading(true);
    setError(null);
    try {
      const res = await uploadFileApi(file, { folder: 'materials', type: 'auto' });
      const uploadedUrl = res?.url || (res as any)?.data?.url;
      if (uploadedUrl) {
        setFileUrl(uploadedUrl);
      } else {
        setError('Không nhận được đường dẫn tệp sau khi tải lên.');
      }
    } catch (err: any) {
      setError(err.message || 'Lỗi khi tải tệp lên máy chủ.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileName.trim()) {
      setError('Vui lòng nhập tên tài liệu.');
      return;
    }
    if (!fileUrl.trim()) {
      setError('Vui lòng tải tệp lên hoặc nhập liên kết tệp.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetchApi(`/courses/${courseId}/materials`, {
        method: 'POST',
        body: JSON.stringify({
          file_name: fileName.trim(),
          file_url: fileUrl.trim(),
          file_type: fileType,
          lesson_id: lessonId,
        }),
      });

      if (res.success) {
        onMaterialAdded();
        onClose();
        setFileName('');
        setFileUrl('');
      } else {
        setError(res.message || 'Không thể thêm tài liệu.');
      }
    } catch (err: any) {
      setError(err.message || 'Lỗi mạng khi tải lên tài liệu.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Thêm Tài Liệu Môn Học</h3>
              <p className="text-xs text-slate-500">Tải lên slide, giáo trình PDF hoặc mã nguồn mẫu</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs">
            {error}
          </div>
        )}

        {/* Source Mode Toggle */}
        <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`flex-1 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              mode === 'upload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Tải Tệp Lên
          </button>
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`flex-1 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              mode === 'url' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LinkIcon className="w-3.5 h-3.5" />
            Nhập Đường Dẫn Tệp (URL)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Tên tài liệu / Tiêu đề *</label>
            <input
              type="text"
              required
              placeholder="VD: Slide Bài Giảng Tuần 01 - Tổng Quan Hệ Thống"
              value={fileName}
              onChange={e => setFileName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          {lessons.length > 0 && (
            <LessonPicker lessons={lessons} value={lessonId} onChange={setLessonId} hint="Gắn vào bài học để sinh viên thấy ngay trong bài; để trống nếu dùng chung cho cả khóa." />
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Loại tệp</label>
            <select
              value={fileType}
              onChange={e => setFileType(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              <option value="pdf">Tài liệu PDF (.pdf)</option>
              <option value="slide">Slide thuyết trình (.pptx, .pdf)</option>
              <option value="doc">Tài liệu văn bản (.docx, .txt)</option>
              <option value="source_code">Mã nguồn / Project mẫu (.zip, .rar)</option>
              <option value="other">Tài liệu khác</option>
            </select>
          </div>

          {mode === 'upload' ? (
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Chọn tệp tài liệu từ thiết bị *</label>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={handleFileSelect}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragEnter={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-brand-600 bg-brand-50/80 scale-[1.01] ring-4 ring-brand-500/10'
                    : 'border-slate-200 hover:border-brand-500 bg-slate-50/50 hover:bg-brand-50/20'
                }`}
              >
                {isUploading ? (
                  <div className="flex flex-col items-center justify-center gap-2 text-brand-600">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <span className="font-semibold text-xs">Đang tải tệp lên máy chủ...</span>
                  </div>
                ) : fileUrl ? (
                  <div className="flex flex-col items-center justify-center gap-1.5 text-emerald-600">
                    <CheckCircle2 className="w-7 h-7" />
                    <span className="font-bold text-xs">Đã tải tệp lên thành công!</span>
                    <span className="text-[11px] text-slate-500 font-mono truncate max-w-xs">{fileUrl}</span>
                    <span className="text-[10px] text-brand-600 underline mt-1">Bấm hoặc kéo thả để đổi tệp khác</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-1.5 text-slate-500">
                    <div className={`w-10 h-10 rounded-xl bg-white shadow-2xs border flex items-center justify-center transition-colors ${
                      isDragging ? 'border-brand-500 text-brand-600' : 'border-slate-200 text-slate-600'
                    }`}>
                      <FileText className="w-5 h-5" />
                    </div>
                    <span className="font-bold text-slate-700 text-xs">
                      {isDragging ? 'Thả tệp vào đây ngay...' : 'Bấm để chọn tệp tài liệu hoặc kéo thả vào đây'}
                    </span>
                    <span className="text-[10px] text-slate-400">PDF, Word (.docx), PowerPoint (.pptx), Zip</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Liên kết tệp trực tiếp (Google Drive / GitHub / URL) *</label>
              <input
                type="url"
                required
                placeholder="https://..."
                value={fileUrl}
                onChange={e => setFileUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving || isUploading || !fileUrl}
              className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold shadow-md shadow-brand-500/20 flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Thêm Tài Liệu
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
