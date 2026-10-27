'use client';

import React, { useState, useEffect, useRef } from 'react';
import { sanitizeLessonHtml } from '../lib/safe-html';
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
  Film,
  Sparkles,
  Eye,
  Settings,
  BookOpen,
  ArrowRight,
  HelpCircle,
  Bookmark
} from 'lucide-react';
import { fetchApi, uploadFileApi } from '../lib/api';
import RichTextEditor from './RichTextEditor';
import LessonTopicPicker from './lesson/LessonTopicPicker';
import AiSummaryAssistant from './lesson/AiSummaryAssistant';
import AiMarkdown from './ai/AiMarkdown';
import { useModal } from '../lib/modal-context';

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
  const { showAlert, showConfirm } = useModal();
  const isEditing = Boolean(lesson);

  const draftKey = `lms_draft_lesson_${courseId}_${lesson?.id || 'new'}`;
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);

  const [activeTab, setActiveTab] = useState<'content' | 'video' | 'preview'>('content');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  // null = chưa biết các chủ đề đã gắn (đang tải), khi đó không gửi topic_ids lúc lưu.
  const [topicIds, setTopicIds] = useState<string[] | null>(null);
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
  const [isVideoDragging, setIsVideoDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize data and check draft
  useEffect(() => {
    if (!isOpen) return;

    let initialTitle = '';
    let initialSummary = '';
    let initialVideoUrl = '';
    let initialContent = '';
    let initialOrderIndex = 1;
    let initialIsPreview = false;
    let initialVideoMode: 'link' | 'upload' = 'link';
    let initialUploadedFileName: string | null = null;

    if (lesson) {
      initialTitle = lesson.title || '';
      initialSummary = lesson.summary || '';
      initialVideoUrl = lesson.video_url || '';
      initialContent = lesson.content || '';
      initialOrderIndex = lesson.order_index || 1;
      initialIsPreview = Boolean(lesson.is_preview);
      if (lesson.video_url && (lesson.video_url.includes('res.cloudinary.com') || lesson.video_url.endsWith('.mp4'))) {
        initialVideoMode = 'upload';
        initialUploadedFileName = 'Video bài giảng đã tải lên';
      }
    }

    // Check if there is a saved draft in localStorage
    let loadedFromDraft = false;
    try {
      const rawDraft = localStorage.getItem(draftKey);
      if (rawDraft) {
        const draft = JSON.parse(rawDraft);
        if (draft && (draft.title || draft.content || draft.summary || draft.videoUrl)) {
          setTitle(draft.title || '');
          setSummary(draft.summary || '');
          setVideoUrl(draft.videoUrl || '');
          setContent(draft.content || '');
          setOrderIndex(draft.orderIndex || 1);
          setIsPreview(Boolean(draft.isPreview));
          setVideoMode(draft.videoMode || 'link');
          setUploadedFileName(draft.uploadedFileName || null);
          setDraftSavedAt(draft.savedAt || Date.now());
          loadedFromDraft = true;
        }
      }
    } catch (e) {
      console.warn('Could not read lesson draft from localStorage:', e);
    }

    if (!loadedFromDraft) {
      setTitle(initialTitle);
      setSummary(initialSummary);
      setVideoUrl(initialVideoUrl);
      setContent(initialContent);
      setOrderIndex(initialOrderIndex);
      setIsPreview(initialIsPreview);
      setVideoMode(initialVideoMode);
      setUploadedFileName(initialUploadedFileName);
      setDraftSavedAt(null);

      setTopicIds(lesson && lesson.id ? null : []);
      if (lesson && lesson.id) {
        fetchApi(`/lessons/${lesson.id}`).then((res) => {
          if (res.success && res.data?.lesson) {
            const l = res.data.lesson;
            setTopicIds((l.topics ?? []).map((item: { topic_id: string }) => item.topic_id));
            if (l.title) setTitle(l.title);
            if (l.summary) setSummary(l.summary);
            if (l.video_url) setVideoUrl(l.video_url);
            if (l.content) setContent(l.content);
            if (l.order_index) setOrderIndex(l.order_index);
            if (typeof l.is_preview === 'boolean') setIsPreview(l.is_preview);
            if (l.video_url && (l.video_url.includes('res.cloudinary.com') || l.video_url.endsWith('.mp4'))) {
              setVideoMode('upload');
              setUploadedFileName('Video bài giảng đã tải lên');
            }
          }
        }).catch(console.error);
      }
    }

    setActiveTab('content');
    setError(null);
    setVideoUploadError(null);
  }, [lesson, isOpen, draftKey]);

  // Handle explicit save draft
  const handleSaveDraft = (silent = false) => {
    const hasAnyContent = Boolean(title.trim() || content.trim() || summary.trim() || videoUrl.trim());
    if (!hasAnyContent) {
      if (!silent) {
        showAlert('Chưa có nội dung để lưu bản nháp.', 'warning');
      }
      return;
    }

    const draftData = {
      title,
      summary,
      videoUrl,
      content,
      orderIndex,
      isPreview,
      videoMode,
      uploadedFileName,
      savedAt: Date.now()
    };

    try {
      localStorage.setItem(draftKey, JSON.stringify(draftData));
      setDraftSavedAt(draftData.savedAt);
      if (!silent) {
        showAlert('Đã lưu bản nháp bài học thành công!', 'success');
      }
    } catch (err) {
      console.warn('Lỗi khi lưu draft:', err);
    }
  };

  // Handle discard / delete draft
  const handleDiscardDraft = async () => {
    const confirmed = await showConfirm('Bạn có chắc chắn muốn xóa bản nháp này và tải lại nội dung mặc định?');
    if (!confirmed) return;

    try {
      localStorage.removeItem(draftKey);
      setDraftSavedAt(null);
      if (lesson) {
        setTitle(lesson.title || '');
        setSummary(lesson.summary || '');
        setVideoUrl(lesson.video_url || '');
        setContent(lesson.content || '');
        setOrderIndex(lesson.order_index || 1);
        setIsPreview(Boolean(lesson.is_preview));
        if (lesson.video_url && (lesson.video_url.includes('res.cloudinary.com') || lesson.video_url.endsWith('.mp4'))) {
          setVideoMode('upload');
          setUploadedFileName('Video bài giảng đã tải lên');
        } else {
          setVideoMode('link');
          setUploadedFileName(null);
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
      showAlert('Đã xóa bản nháp bài học.', 'info');
    } catch (err) {
      console.error(err);
    }
  };

  // Handle auto-save draft when closing
  const handleCloseModal = () => {
    const hasAnyContent = Boolean(title.trim() || content.trim() || summary.trim() || videoUrl.trim());
    if (hasAnyContent) {
      try {
        const draftData = {
          title,
          summary,
          videoUrl,
          content,
          orderIndex,
          isPreview,
          videoMode,
          uploadedFileName,
          savedAt: Date.now()
        };
        localStorage.setItem(draftKey, JSON.stringify(draftData));
        showAlert('Đã tự động lưu bản nháp bài học của bạn.', 'info');
      } catch (err) {
        console.warn('Auto-save error:', err);
      }
    }
    onClose();
  };

  if (!isOpen) return null;

  const processVideoFile = async (file: File) => {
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
      setVideoUploadError(err.message || 'Lỗi khi tải tệp video lên.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processVideoFile(file);
  };

  const handleVideoDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploadingVideo) {
      setIsVideoDragging(true);
    }
  };

  const handleVideoDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsVideoDragging(false);
    }
  };

  const handleVideoDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsVideoDragging(false);
    if (uploadingVideo) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) processVideoFile(file);
  };

  const handleRemoveUploadedVideo = async () => {
    const confirmed = await showConfirm('Bạn có chắc chắn muốn gỡ video bài giảng này không?');
    if (!confirmed) return;
    setVideoUrl('');
    setUploadedFileName(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!title.trim()) {
      const msg = 'Vui lòng nhập tiêu đề bài học.';
      setError(msg);
      showAlert(msg, 'warning');
      setActiveTab('content');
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
            ...(topicIds !== null ? { topic_ids: topicIds } : {}),
          }),
        });

        if (res.success) {
          try {
            localStorage.removeItem(draftKey);
            setDraftSavedAt(null);
          } catch (e) {}
          showAlert('Cập nhật bài học thành công!', 'success');
          onSuccess();
          onClose();
        } else {
          const msg = res.message || 'Không thể cập nhật bài học.';
          setError(msg);
          showAlert(msg, 'error');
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
            ...(topicIds?.length ? { topic_ids: topicIds } : {}),
          }),
        });

        if (res.success) {
          try {
            localStorage.removeItem(draftKey);
            setDraftSavedAt(null);
          } catch (e) {}
          showAlert('Tạo bài học mới thành công!', 'success');
          onSuccess();
          onClose();
        } else {
          const msg = res.message || 'Không thể tạo bài học.';
          setError(msg);
          showAlert(msg, 'error');
        }
      }
    } catch (err: any) {
      const msg = err.message || 'Đã có lỗi xảy ra khi lưu bài học.';
      setError(msg);
      showAlert(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
    >
      <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* MODAL HEADER */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-50 via-slate-100/70 to-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200 shadow-2xs">
              <PlayCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  {isEditing ? 'Chỉnh Sửa Bài Học & Giáo Án' : 'Thêm Bài Học & Giáo Án Mới'}
                </h3>
                {isPreview && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Học thử
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Soạn thảo giáo án chi tiết dạng văn bản Word và cấu hình bài giảng video
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-1.5 self-stretch sm:self-auto bg-slate-200/70 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setActiveTab('content')}
              className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'content'
                  ? 'bg-white text-brand-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Soạn Thảo Giáo Án</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'video'
                  ? 'bg-white text-brand-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Video & Cài Đặt</span>
              {videoUrl && <span className="w-2 h-2 rounded-full bg-brand-600" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'preview'
                  ? 'bg-white text-brand-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Xem Trước</span>
            </button>

            <button
              type="button"
              onClick={handleCloseModal}
              className="p-1.5 text-slate-500 hover:text-slate-700 rounded-xl hover:bg-slate-200/70 transition-colors ml-1"
              title="Đóng (tự động lưu nháp)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* DRAFT NOTIFICATION BANNER */}
        {draftSavedAt && (
          <div className="mx-6 mt-3 px-4 py-2 bg-amber-50 text-amber-900 text-xs rounded-2xl border border-amber-200 flex flex-wrap items-center justify-between gap-2 shadow-2xs animate-in fade-in">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Bản nháp đang mở:</strong> Đã khôi phục nội dung lưu lúc{' '}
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

        {/* ERROR NOTIFICATION */}
        {error && (
          <div className="mx-6 mt-4 p-3.5 bg-rose-50 text-rose-700 text-xs font-semibold rounded-2xl border border-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* MODAL BODY */}
        <div className="flex-1 overflow-y-auto flex flex-col">
          {/* TAB 1: RICH TEXT EDITOR & LESSON META */}
          {activeTab === 'content' && (
            <div className="p-6 space-y-4 flex-1 flex flex-col">
              {/* Row 1: Title & Order Index & Preview */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8">
                  <label className="block font-bold text-slate-700 text-xs mb-1.5">
                    Tiêu đề bài học <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="VD: Bài 01: Giới thiệu kiến trúc Clean Architecture & Domain-Driven Design"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-sm font-bold bg-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block font-bold text-slate-700 text-xs mb-1.5">
                    Thứ tự bài học
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={orderIndex}
                    onChange={(e) => setOrderIndex(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-bold text-center bg-white"
                  />
                </div>

                <div className="md:col-span-2 flex items-center pt-5">
                  <label className="flex items-center gap-2 cursor-pointer select-none px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 hover:bg-slate-100 transition-colors w-full">
                    <input
                      type="checkbox"
                      checked={isPreview}
                      onChange={(e) => setIsPreview(e.target.checked)}
                      className="rounded text-brand-600 focus:ring-brand-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="font-bold text-slate-700 text-xs">Học thử</span>
                  </label>
                </div>
              </div>

              {/* Row 2: Tóm tắt (tự viết hoặc tạo bằng AI rồi duyệt) */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-700 text-xs">
                  Tóm tắt bài học (Tùy chọn, hiển thị cho sinh viên)
                </label>
                <textarea
                  placeholder="Tóm tắt mục tiêu và ý chính của bài học. Có thể dùng gạch đầu dòng '- '..."
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={summary.includes('\n') ? 5 : 2}
                  className="w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs bg-white leading-relaxed"
                />
                <AiSummaryAssistant lessonId={lesson?.id} onApplied={setSummary} />
              </div>

              {/* Chủ đề kiến thức (Adaptive Learning) */}
              <LessonTopicPicker courseId={courseId} lessonId={lesson?.id} value={topicIds} onChange={setTopicIds} />

              {/* Row 3: Word-Style Rich Text Editor */}
              <div className="flex-1 flex flex-col space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 text-xs flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-brand-600" />
                    <span>Nội dung chi tiết & Giáo trình bài học (Word Rich Text Editor)</span>
                  </label>
                  <span className="text-xs text-slate-500 font-medium hidden sm:inline">
                    Được hiển thị trực tiếp cho học viên trong lớp học trực tuyến
                  </span>
                </div>

                <RichTextEditor
                  value={content}
                  onChange={setContent}
                  placeholder="Bắt đầu soạn thảo nội dung giáo án tại đây. Bạn có thể chèn tiêu đề H1/H2, bảng so sánh, hộp lưu ý ghi chú, khối mã nguồn code, hình ảnh hoặc danh sách..."
                  minHeight="340px"
                />
              </div>
            </div>
          )}

          {/* TAB 2: VIDEO SETTINGS */}
          {activeTab === 'video' && (
            <div className="p-6 space-y-5 max-w-2xl mx-auto w-full">
              <div className="text-center space-y-1 pb-2">
                <h4 className="text-base font-bold text-slate-900">Cấu Hình Video Bài Giảng</h4>
                <p className="text-xs text-slate-500">
                  Liên kết video YouTube, đường dẫn trực tiếp tới tệp video, hoặc tải lên tệp video bài học (.mp4, .mov, .webm)
                </p>
              </div>

              <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                Sinh viên xem video bằng trình phát <strong>không cho tua</strong> (chỉ phát/dừng và chỉnh âm lượng) và phải xem
                tối thiểu <strong>50% thời lượng</strong> mới hoàn thành được bài học.
              </p>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                {/* Toggle Mode */}
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-slate-800 text-xs flex items-center gap-2">
                    <Video className="w-4 h-4 text-brand-600" />
                    Nguồn video phát
                  </label>

                  <div className="flex bg-slate-200/80 p-0.5 rounded-xl text-xs">
                    <button
                      type="button"
                      onClick={() => setVideoMode('link')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        videoMode === 'link'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Liên kết ngoài (YouTube/URL)
                    </button>
                    <button
                      type="button"
                      onClick={() => setVideoMode('upload')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        videoMode === 'upload'
                          ? 'bg-brand-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      Tải tệp video lên
                    </button>
                  </div>
                </div>

                {videoUploadError && (
                  <div className="p-3 bg-rose-50 text-rose-700 text-xs font-semibold rounded-xl border border-rose-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {videoUploadError}
                  </div>
                )}

                {/* Mode 1: External Link */}
                {videoMode === 'link' && (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Đường dẫn URL Video
                    </label>
                    <input
                      type="url"
                      placeholder="https://www.youtube.com/watch?v=... hoặc link trực tiếp tới tệp .mp4"
                      value={videoUrl}
                      onChange={(e) => setVideoUrl(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                    />
                    <p className="text-xs text-slate-500">
                      Hỗ trợ YouTube và link trực tiếp tới tệp video (.mp4, .webm). Link trang xem video khác (VD: Vimeo) sẽ không phát được.
                    </p>
                  </div>
                )}

                {/* Mode 2: Direct File Upload */}
                {videoMode === 'upload' && (
                  <div className="space-y-3">
                    {videoUrl && (videoUrl.includes('cloudinary.com') || uploadedFileName) ? (
                      <div className="p-4 bg-white border border-emerald-200 rounded-2xl space-y-3 shadow-2xs">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                              <Film className="w-5 h-5" />
                            </div>
                            <div>
                              <p className="font-bold text-slate-900 text-xs line-clamp-1">
                                {uploadedFileName || 'Tệp video đã tải lên thành công'}
                              </p>
                              <span className="text-xs text-emerald-600 font-bold flex items-center gap-1 mt-0.5">
                                <CheckCircle2 className="w-3 h-3" /> Đã sẵn sàng phát trong bài học
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={handleRemoveUploadedVideo}
                            className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                            title="Xóa và chọn video khác"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Quick Preview Player */}
                        <div className="rounded-xl overflow-hidden border border-slate-200 bg-black/90 aspect-video">
                          <video
                            src={videoUrl}
                            controls
                            className="w-full h-full object-contain mx-auto"
                          />
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => !uploadingVideo && fileInputRef.current?.click()}
                        onDragOver={handleVideoDragOver}
                        onDragEnter={handleVideoDragOver}
                        onDragLeave={handleVideoDragLeave}
                        onDrop={handleVideoDrop}
                        className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                          uploadingVideo
                            ? 'border-brand-300 bg-brand-50/50 cursor-not-allowed'
                            : isVideoDragging
                            ? 'border-brand-600 bg-brand-50 scale-[1.01] ring-4 ring-brand-500/10'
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
                          <div className="flex flex-col items-center gap-2 py-3">
                            <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
                            <span className="font-bold text-brand-700 text-xs">
                              Đang tải video lên máy chủ an toàn...
                            </span>
                            <span className="text-xs text-slate-500">
                              Vui lòng giữ cửa sổ này trong khi video được xử lý
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-2 py-2">
                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center border transition-colors mb-1 ${
                              isVideoDragging ? 'bg-brand-600 text-white border-brand-600' : 'bg-brand-50 text-brand-600 border-brand-200'
                            }`}>
                              <UploadCloud className="w-6 h-6" />
                            </div>
                            <span className="font-bold text-slate-800 text-sm">
                              {isVideoDragging ? 'Thả tệp video vào đây ngay...' : 'Nhấp vào đây hoặc kéo thả tệp Video từ máy tính'}
                            </span>
                            <span className="text-xs text-slate-500">
                              Hỗ trợ định dạng MP4, WebM, MOV (Tối đa 100MB)
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Additional Options Box */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3 text-xs">
                <div className="flex items-center gap-2 text-slate-800 font-bold">
                  <Settings className="w-4 h-4 text-slate-500" />
                  <span>Quyền truy cập & Hiển thị</span>
                </div>
                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isPreview}
                      onChange={(e) => setIsPreview(e.target.checked)}
                      className="rounded text-brand-600 focus:ring-brand-500 w-4 h-4 mt-0.5"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block">
                        Đánh dấu đây là bài học học thử miễn phí (Free Preview)
                      </span>
                      <span className="text-xs text-slate-500 block">
                        Sinh viên chưa đăng ký khóa học vẫn có thể xem video và đọc giáo trình của bài học này.
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: STUDENT LIVE PREVIEW */}
          {activeTab === 'preview' && (
            <div className="p-6 overflow-y-auto max-w-4xl mx-auto w-full space-y-6">
              <div className="p-4 rounded-2xl bg-brand-50/70 border border-brand-200/80 text-xs text-brand-900 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>Giao diện mô phỏng phòng học trực tuyến của sinh viên</span>
                </div>
                <span className="font-bold text-brand-700 text-xs px-2.5 py-0.5 rounded-full bg-white border border-brand-200">
                  Bài số {orderIndex}
                </span>
              </div>

              {/* Video Player Preview */}
              {videoUrl && (
                <div className="rounded-3xl overflow-hidden shadow-md border border-slate-200 bg-black aspect-video max-h-[420px] mx-auto">
                  {videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be') ? (
                    <iframe
                      src={(() => {
                        let id = '';
                        if (videoUrl.includes('youtu.be/')) id = videoUrl.split('youtu.be/')[1]?.split('?')[0];
                        else if (videoUrl.includes('v=')) id = videoUrl.split('v=')[1]?.split('&')[0];
                        return `https://www.youtube.com/embed/${id}`;
                      })()}
                      className="w-full h-full"
                      allowFullScreen
                    />
                  ) : (
                    <video src={videoUrl} controls className="w-full h-full object-contain mx-auto" />
                  )}
                </div>
              )}

              {/* Lesson Body Preview */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs space-y-4">
                <div className="space-y-1">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                    {title || 'Tiêu đề bài học chưa đặt'}
                  </h1>
                  {summary && (
                    <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-100 text-brand-900 text-xs font-medium">
                      <p className="mb-1">📌 <strong>Tóm tắt:</strong></p>
                      <AiMarkdown text={summary} />
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100">
                  {content ? (
                    <div
                      className="lesson-content-body prose prose-slate max-w-none text-slate-800 text-sm leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(content) }}
                    />
                  ) : (
                    <p className="text-slate-500 italic text-xs">
                      Chưa có nội dung giáo án chi tiết. Vui lòng chuyển sang tab "Soạn Thảo Giáo Án" để viết bài học.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MODAL FOOTER */}
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span className="font-bold text-slate-700">Khóa học:</span>
              <span className="truncate max-w-[280px]">Mã ID: {courseId}</span>
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={handleCloseModal}
                className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-200/80 font-bold text-xs transition-colors"
              >
                Hủy bỏ
              </button>

              <button
                type="button"
                onClick={() => handleSaveDraft(false)}
                disabled={loading || uploadingVideo}
                className="px-4 py-2.5 rounded-xl border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 font-bold text-xs transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                title="Lưu tạm bản nháp vào trình duyệt để tiếp tục sau"
              >
                <Bookmark className="w-4 h-4 text-amber-600" />
                <span>Lưu Bản Nháp</span>
              </button>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={loading || uploadingVideo}
                className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang lưu bài học...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isEditing ? 'Lưu Thay Đổi Bài Học' : 'Hoàn Tất & Thêm Bài Học'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
