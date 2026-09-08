'use client';

import React, { useState, useEffect } from 'react';
import { X, PlayCircle, Video, FileText, AlertCircle } from 'lucide-react';
import { fetchApi } from '../lib/api';

interface LessonModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: string;
  lesson?: {
    id: string;
    title: string;
    summary?: string | null;
    video_url?: string | null;
    content?: string | null;
    order_index?: number;
    is_preview?: boolean;
  } | null;
  onSuccess: () => void;
}

export default function LessonModal({
  isOpen,
  onClose,
  courseId,
  lesson,
  onSuccess,
}: LessonModalProps) {
  const isEditing = Boolean(lesson);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [content, setContent] = useState('');
  const [orderIndex, setOrderIndex] = useState(1);
  const [isPreview, setIsPreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (lesson) {
      setTitle(lesson.title || '');
      setSummary(lesson.summary || '');
      setVideoUrl(lesson.video_url || '');
      setContent(lesson.content || '');
      setOrderIndex(lesson.order_index || 1);
      setIsPreview(Boolean(lesson.is_preview));
    } else {
      setTitle('');
      setSummary('');
      setVideoUrl('');
      setContent('');
      setOrderIndex(1);
      setIsPreview(false);
    }
    setError(null);
  }, [lesson, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề bài học.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      if (isEditing && lesson) {
        const res = await fetchApi(`/lessons/${lesson.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: title.trim(),
            summary: summary.trim() || null,
            video_url: videoUrl.trim() || null,
            content: content.trim() || null,
            order_index: Number(orderIndex),
            is_preview: isPreview,
          }),
        });

        if (res.success) {
          onSuccess();
          onClose();
        } else {
          setError(res.message || 'Không thể cập nhật bài học.');
        }
      } else {
        const res = await fetchApi(`/lessons/course/${courseId}`, {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            summary: summary.trim() || undefined,
            video_url: videoUrl.trim() || undefined,
            content: content.trim() || undefined,
            order_index: Number(orderIndex),
            is_preview: isPreview,
          }),
        });

        if (res.success) {
          onSuccess();
          onClose();
        } else {
          setError(res.message || 'Không thể tạo bài học.');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Đã có lỗi xảy ra.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
              <PlayCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">
                {isEditing ? 'Chỉnh Sửa Bài Học' : 'Thêm Bài Học Mới'}
              </h3>
              <p className="text-xs text-slate-500">Quản lý nội dung bài giảng chi tiết của khóa học</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3.5 bg-rose-50 text-rose-700 text-xs font-semibold rounded-2xl border border-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Tiêu đề bài học <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: Bài 01: Giới thiệu kiến trúc Clean Architecture"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Thứ tự hiển thị</label>
              <input
                type="number"
                min="1"
                value={orderIndex}
                onChange={(e) => setOrderIndex(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
              />
            </div>

            <div className="flex items-center pt-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPreview}
                  onChange={(e) => setIsPreview(e.target.checked)}
                  className="rounded text-brand-600 focus:ring-brand-500 w-4 h-4"
                />
                <span className="font-bold text-slate-700 text-xs">Học viên được học thử</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Tóm tắt ngắn gọn</label>
            <input
              type="text"
              placeholder="Tóm tắt 1-2 câu về mục tiêu bài học..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-brand-600" />
              Đường dẫn Video bài giảng (YouTube, Vimeo, Cloudinary, MP4...)
            </label>
            <input
              type="url"
              placeholder="https://www.youtube.com/watch?v=... hoặc link video"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-brand-600" />
              Nội dung chi tiết bài học
            </label>
            <textarea
              rows={4}
              placeholder="Nội dung lý thuyết, bài tập hoặc mã nguồn của bài học..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50 flex items-center gap-1.5"
            >
              {loading ? 'Đang lưu...' : isEditing ? 'Lưu Thay Đổi' : 'Thêm Bài Học'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
