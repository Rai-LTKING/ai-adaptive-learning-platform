'use client';

import React, { useState, useEffect } from 'react';
import { X, HelpCircle, AlertCircle, Clock, Percent, Shuffle } from 'lucide-react';
import { fetchApi } from '../lib/api';

interface EditQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: string;
  quiz?: {
    id: string;
    title: string;
    time_limit?: number;
    pass_percentage?: number;
    shuffle_options?: boolean;
  } | null;
  onSuccess: () => void;
}

export default function EditQuizModal({
  isOpen,
  onClose,
  courseId,
  quiz,
  onSuccess,
}: EditQuizModalProps) {
  const [title, setTitle] = useState('');
  const [timeLimit, setTimeLimit] = useState(15);
  const [passPercentage, setPassPercentage] = useState(60);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (quiz) {
      setTitle(quiz.title || '');
      setTimeLimit(quiz.time_limit || 15);
      setPassPercentage(quiz.pass_percentage || 60);
      setShuffleOptions(Boolean(quiz.shuffle_options));
    }
    setError(null);
  }, [quiz, isOpen]);

  if (!isOpen || !quiz) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề bài kiểm tra.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetchApi(`/courses/${courseId}/quizzes/${quiz.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: title.trim(),
          time_limit: Number(timeLimit),
          pass_percentage: Number(passPercentage),
          shuffle_options: shuffleOptions,
        }),
      });

      if (res.success) {
        onSuccess();
        onClose();
      } else {
        setError(res.message || 'Không thể cập nhật bài kiểm tra.');
      }
    } catch (err: any) {
      setError(err.message || 'Đã có lỗi xảy ra.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Chỉnh Sửa Bài Kiểm Tra (Quiz)</h3>
              <p className="text-xs text-slate-500">Cập nhật thông tin cấu hình đề thi</p>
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
              Tiêu đề bài kiểm tra <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="VD: Kiểm tra trắc nghiệm 15 phút"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                Thời gian (phút)
              </label>
              <input
                type="number"
                min="1"
                required
                value={timeLimit}
                onChange={(e) => setTimeLimit(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                <Percent className="w-3.5 h-3.5 text-amber-600" />
                Điểm đạt Pass (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                required
                value={passPercentage}
                onChange={(e) => setPassPercentage(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-xs font-semibold"
              />
            </div>
          </div>

          {/* Shuffle Options Toggle */}
          <div className="p-3.5 rounded-2xl bg-amber-50/50 border border-amber-200/60 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Shuffle className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-slate-800 text-xs block">
                  Tráo đổi đáp án (Shuffle)
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Đảo ngẫu nhiên thứ tự A, B, C, D khi làm bài
                </span>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-3">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
            </label>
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
              className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs shadow-md shadow-amber-500/20 transition-all disabled:opacity-50 flex items-center gap-1.5"
            >
              {loading ? 'Đang lưu...' : 'Lưu Thay Đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
