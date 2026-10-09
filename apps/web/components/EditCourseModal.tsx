'use client';

import React, { useState, useEffect } from 'react';
import { X, Save, Loader2, BookOpen, Sparkles, Lock, Globe, Bot } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { fetchApi } from '../lib/api';
import MediaUploadInput from './MediaUploadInput';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  course: any;
  onCourseUpdated: (updatedCourse: any) => void;
}

export default function EditCourseModal({
  isOpen,
  onClose,
  course,
  onCourseUpdated
}: Props) {
  const { token } = useAuth();
  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState<'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'>('BEGINNER');
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED' | 'ARCHIVED'>('PUBLISHED');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (course) {
      setTitle(course.title || '');
      setCourseCode(course.course_code || '');
      setDescription(course.description || '');
      setLevel(course.level || 'BEGINNER');
      setStatus(course.status || 'PUBLISHED');
      setThumbnailUrl(course.thumbnail_url || '');
      setIsPrivate(!!course.is_private);
      setAiEnabled(course.ai_enabled !== false);
      setStartDate(course.start_date ? course.start_date.slice(0, 10) : '');
      setEndDate(course.end_date ? course.end_date.slice(0, 10) : '');
    }
  }, [course]);

  if (!isOpen || !course) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Tiêu đề khóa học không được để trống.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const data = await fetchApi(`/courses/${course.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: title.trim(),
          course_code: courseCode.trim() || undefined,
          description: description.trim() || undefined,
          level,
          status,
          is_private: isPrivate,
          ai_enabled: aiEnabled,
          thumbnail_url: thumbnailUrl.trim() || undefined,
          start_date: startDate ? new Date(startDate).toISOString() : null,
          end_date: endDate ? new Date(endDate).toISOString() : null
        })
      });

      if (data.success && data.data) {
        onCourseUpdated(data.data.course);
        onClose();
      } else {
        setError(data.message || 'Lỗi khi cập nhật thông tin khóa học.');
      }
    } catch (err: any) {
      setError(err.message || 'Lỗi kết nối mạng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-slate-50 to-slate-100/70 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Chỉnh Sửa Thông Tin Khóa Học</h3>
              <p className="text-xs text-slate-500">Cập nhật giáo trình, thời gian và thông tin tổng quan</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs">
              {error}
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Tiêu đề khóa học *</label>
            <input
              type="text"
              required
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Mã học phần / Môn học</label>
              <input
                type="text"
                placeholder="VD: INT3306"
                value={courseCode}
                onChange={e => setCourseCode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Trình độ / Cấp độ</label>
              <select
                value={level}
                onChange={e => setLevel(e.target.value as any)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              >
                <option value="BEGINNER">Cơ bản (Beginner)</option>
                <option value="INTERMEDIATE">Trung cấp (Intermediate)</option>
                <option value="ADVANCED">Nâng cao (Advanced)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Ngày bắt đầu môn học</label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Ngày kết thúc môn học</label>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1.5">Mô tả khóa học</label>
            <textarea
              rows={4}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Giới thiệu mục tiêu môn học, đề cương và chuẩn đầu ra..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 leading-relaxed"
            />
          </div>

          <div>
            <MediaUploadInput
              label="Hình ảnh đại diện khóa học"
              type="image"
              folder="courses"
              value={thumbnailUrl}
              onChange={setThumbnailUrl}
              placeholder="Nhập đường dẫn ảnh hoặc bấm tải ảnh lên..."
            />
          </div>

          {/* Toggle Khóa học riêng tư */}
          <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                    isPrivate ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {isPrivate ? <Lock className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                </div>
                <div>
                  <span className="font-bold text-slate-800 text-xs block">
                    Khóa học riêng tư (Private Course)
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    {isPrivate
                      ? 'Chỉ học viên được giảng viên thêm vào danh sách lớp mới có thể xem và học.'
                      : 'Công khai hiển thị trên trang chủ và danh mục khóa học.'}
                  </span>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>
            {isPrivate && (
              <p className="text-[10px] text-amber-900 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 leading-relaxed">
                🔒 <strong>Khóa học riêng tư</strong>: Sẽ không xuất hiện tại trang chủ hoặc danh mục tìm kiếm. Sinh viên không thể tự đăng ký mà chỉ có thể tham gia khi được giảng viên thêm vào danh sách lớp.
              </p>
            )}
          </div>

          {/* Toggle AI Tutor */}
          <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                    aiEnabled ? 'bg-violet-100 text-violet-700' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-bold text-slate-800 text-xs block">AI Tutor cho sinh viên</span>
                  <span className="text-[11px] text-slate-500 block">
                    {aiEnabled
                      ? 'Sinh viên được hỏi AI Tutor; câu trả lời chỉ dựa trên tài liệu của khóa và có trích dẫn nguồn.'
                      : 'Đã tắt: sinh viên không dùng được AI Tutor trong khóa này (ví dụ trong tuần thi).'}
                  </span>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                <input
                  type="checkbox"
                  checked={aiEnabled}
                  onChange={(e) => setAiEnabled(e.target.checked)}
                  className="sr-only peer"
                  aria-label="Bật AI Tutor cho sinh viên"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-violet-600"></div>
              </label>
            </div>
          </div>

          {/* Actions */}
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
              disabled={saving}
              className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold shadow-md shadow-brand-500/20 flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Lưu Thay Đổi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
