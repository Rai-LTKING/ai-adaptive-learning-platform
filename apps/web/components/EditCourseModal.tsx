'use client';

import React, { useState, useEffect } from 'react';
import { X, Save, Loader2, BookOpen, Sparkles, Lock, Globe, Bot } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { fetchApi } from '../lib/api';
import MediaUploadInput from './MediaUploadInput';
import { InfoTip, Switch } from './ui';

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
              <h3 className="text-base font-bold text-slate-900">Sửa khóa học</h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-200/60 transition-colors"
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
              <label className="block font-bold text-slate-700 mb-1.5">Mã học phần</label>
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
                <option value="BEGINNER">Cơ bản</option>
                <option value="INTERMEDIATE">Trung cấp</option>
                <option value="ADVANCED">Nâng cao</option>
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
              placeholder="Mục tiêu và chuẩn đầu ra"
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
              placeholder="https://…"
            />
          </div>

          <div className="rounded-card border border-slate-200 px-4 py-1 divide-y divide-slate-100">
            <Switch
              checked={isPrivate}
              onChange={setIsPrivate}
              label={<span className="inline-flex items-center gap-1.5">{isPrivate ? <Lock className="w-4 h-4 text-slate-500" aria-hidden /> : <Globe className="w-4 h-4 text-slate-500" aria-hidden />} Riêng tư</span>}
              info={<InfoTip label="Khóa học riêng tư">Không hiện ở trang chủ và tìm kiếm; sinh viên chỉ vào được khi giảng viên thêm vào lớp.</InfoTip>}
            />
            <Switch
              checked={aiEnabled}
              onChange={setAiEnabled}
              label={<span className="inline-flex items-center gap-1.5"><Bot className="w-4 h-4 text-slate-500" aria-hidden /> AI Tutor</span>}
              info={<InfoTip label="AI Tutor">Sinh viên hỏi AI; câu trả lời chỉ dựa trên tài liệu của khóa và có trích dẫn. Tắt khi cần, ví dụ tuần thi.</InfoTip>}
            />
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
