'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  PlayCircle, 
  Video, 
  FileText, 
  AlertCircle, 
  UploadCloud, 
  Link2, 
  CheckCircle2, 
  Trash2, 
  Loader2,
  Film
} from 'lucide-react';
import { fetchApi, uploadFileApi } from '../lib/api';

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

  // Video source mode: 'link' (YouTube/external) or 'upload' (Direct file upload)
  const [videoMode, setVideoMode] = useState<'link' | 'upload'>('link');
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoUploadError, setVideoUploadError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (lesson) {
      setTitle(lesson.title || '');
      setSummary(lesson.summary || '');
      setVideoUrl(lesson.video_url || '');
      setContent(lesson.content || '');
      setOrderIndex(lesson.order_index || 1);
      setIsPreview(Boolean(lesson.is_preview));
      // Auto-detect upload mode if it's Cloudinary or direct video file
      if (lesson.video_url && (lesson.video_url.includes('res.cloudinary.com') || lesson.video_url.endsWith('.mp4'))) {
        setVideoMode('upload');
        setUploadedFileName('Video bài giảng đã tải lên');
      } else {
        setVideoMode('link');
      }
    } else {
      setTitle('');
      setSummary('');
      setVideoUrl('');
      setContent('');
      setOrderIndex(1);
      setIsPreview(false);
      setVideoMode('link');
      setUploadedFileName(null);
    }
    setError(null);
    setVideoUploadError(null);
  }, [lesson, isOpen]);

  if (!isOpen) return null;

  const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setVideoUploadError('Vui lòng chọn tệp video hợp lệ (.mp4, .mov, .webm, .mkv).');
      return;
    }

    if (file.size > 100 * 1024 * 1024) {
      setVideoUploadError('Dung lượng tệp vượt quá giới hạn 100MB.');
      return;
    }

    setUploadingVideo(true);
    setVideoUploadError(null);
    try {
      const uploadRes: any = await uploadFileApi(file, {
        type: 'video',
        folder: 'lessons',
      });
      const url = uploadRes?.url || uploadRes?.secure_url || uploadRes?.data?.url;
      if (url) {
        setVideoUrl(url);
        setUploadedFileName(file.name);
      } else {
        setVideoUploadError('Không lấy được URL video sau khi tải lên.');
      }
    } catch (err: any) {
      setVideoUploadError(err.message || 'Lỗi khi tải video lên máy chủ.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleRemoveUploadedVideo = () => {
    setVideoUrl('');
    setUploadedFileName(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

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
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150 max-h-[90vh] overflow-y-auto">
        {/* Header */}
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
          {/* Title */}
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

          {/* Order Index & Preview Switch */}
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
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isPreview}
                  onChange={(e) => setIsPreview(e.target.checked)}
                  className="rounded text-brand-600 focus:ring-brand-500 w-4 h-4"
                />
                <span className="font-bold text-slate-700 text-xs">Học viên được học thử (Preview)</span>
              </label>
            </div>
          </div>

          {/* Summary */}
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

          {/* ========================================================================= */}
          {/* VIDEO SECTION: DÙNG LINK HOẶC TẢI LÊN FILE */}
          {/* ========================================================================= */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <label className="block font-bold text-slate-800 flex items-center gap-1.5">
                <Video className="w-4 h-4 text-brand-600" />
                Video bài giảng
              </label>

              {/* Toggle Mode */}
              <div className="flex bg-slate-200/70 p-0.5 rounded-xl">
                <button
                  type="button"
                  onClick={() => setVideoMode('link')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                    videoMode === 'link'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Link2 className="w-3 h-3" />
                  Dùng liên kết ngoài
                </button>
                <button
                  type="button"
                  onClick={() => setVideoMode('upload')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
                    videoMode === 'upload'
                      ? 'bg-brand-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UploadCloud className="w-3 h-3" />
                  Tải tệp video lên
                </button>
              </div>
            </div>

            {videoUploadError && (
              <div className="p-2.5 bg-rose-50 text-rose-700 text-[11px] font-semibold rounded-xl border border-rose-200 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {videoUploadError}
              </div>
            )}

            {/* Mode 1: External Link */}
            {videoMode === 'link' && (
              <div className="space-y-1.5">
                <input
                  type="url"
                  placeholder="https://www.youtube.com/watch?v=... hoặc Vimeo, direct MP4 link"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                />
                <p className="text-[11px] text-slate-500">
                  Hỗ trợ link YouTube, Vimeo hoặc đường dẫn video trực tiếp định dạng .mp4, .webm.
                </p>
              </div>
            )}

            {/* Mode 2: Direct File Upload */}
            {videoMode === 'upload' && (
              <div className="space-y-2.5">
                {videoUrl && (videoUrl.includes('cloudinary.com') || uploadedFileName) ? (
                  <div className="p-3 bg-white border border-emerald-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                          <Film className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-bold text-slate-800 text-xs line-clamp-1">
                            {uploadedFileName || 'Tệp video đã tải lên'}
                          </p>
                          <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Sẵn sàng phát
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleRemoveUploadedVideo}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Xóa và chọn video khác"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Quick Preview Player */}
                    <div className="rounded-lg overflow-hidden border border-slate-200 bg-black/90">
                      <video
                        src={videoUrl}
                        controls
                        className="w-full max-h-44 object-contain mx-auto"
                      />
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => !uploadingVideo && fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-all ${
                      uploadingVideo
                        ? 'border-brand-300 bg-brand-50/50 cursor-not-allowed'
                        : 'border-slate-300 hover:border-brand-500 bg-white hover:bg-brand-50/30'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/x-matroska"
                      onChange={handleVideoFileChange}
                      className="hidden"
                      disabled={uploadingVideo}
                    />

                    {uploadingVideo ? (
                      <div className="flex flex-col items-center gap-2 py-2">
                        <Loader2 className="w-7 h-7 text-brand-600 animate-spin" />
                        <span className="font-bold text-brand-700 text-xs">
                          Đang tải video lên máy chủ (Cloudinary)...
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Vui lòng đợi vài giây trong khi video được xử lý
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 py-1">
                        <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200 mb-1">
                          <UploadCloud className="w-5 h-5" />
                        </div>
                        <span className="font-bold text-slate-800 text-xs">
                          Bấm vào đây để chọn tệp Video từ máy tính
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Hỗ trợ định dạng MP4, WebM, MOV (Tối đa 100MB)
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Content */}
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

          {/* Buttons */}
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
              disabled={loading || uploadingVideo}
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
