'use client';

import React from 'react';
import { 
  X, 
  HelpCircle, 
  Clock, 
  Award, 
  RotateCcw, 
  AlertTriangle, 
  ArrowRight, 
  Calendar, 
  Shuffle, 
  Play,
  ShieldAlert,
  Sparkles
} from 'lucide-react';

export interface QuizStartInfo {
  id: string;
  title: string;
  course_id?: string;
  time_limit?: number;
  pass_percentage?: number;
  quiz_type?: 'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL' | string;
  shuffle_options?: boolean;
  allow_retake?: boolean;
  max_attempts?: number;
  start_date?: string;
  due_date?: string;
  questions?: any[];
  question_count?: number;
  shuffle_questions?: boolean;
  _count?: { questions: number };
  courseTitle?: string;
}

interface QuizStartConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  quiz: QuizStartInfo | null;
  courseTitle?: string;
  confirmButtonText?: string;
}

export default function QuizStartConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  quiz,
  courseTitle,
  confirmButtonText = 'Bắt Đầu Làm Bài Ngay'
}: QuizStartConfirmModalProps) {
  if (!isOpen || !quiz) return null;

  const totalQuestions = quiz.question_count ?? quiz.questions?.length ?? quiz._count?.questions ?? 0;
  const timeLimit = quiz.time_limit || 15;
  const passPercentage = quiz.pass_percentage || 60;

  const getQuizTypeBadge = (type?: string) => {
    switch (type) {
      case 'FINAL':
        return { text: 'Thi Cuối Kỳ', bg: 'bg-rose-50 text-rose-700 border-rose-200' };
      case 'MIDTERM':
        return { text: 'Thi Giữa Kỳ', bg: 'bg-amber-50 text-amber-700 border-amber-200' };
      case 'PRACTICE':
        return { text: 'Bài Luyện Tập', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
      default:
        return { text: 'Kiểm Tra Thường Xuyên', bg: 'bg-blue-50 text-blue-700 border-blue-200' };
    }
  };

  const typeBadge = getQuizTypeBadge(quiz.quiz_type);

  return (
    <div 
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-slate-50 via-slate-100/70 to-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200 shadow-2xs">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">
                Xác Nhận Vào Làm Bài
              </h3>
              <p className="text-xs text-slate-500">
                Kiểm tra thông tin trước khi tính giờ làm bài
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 space-y-5">
          {/* Quiz Title & Course */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${typeBadge.bg}`}>
                {typeBadge.text}
              </span>
              {quiz.shuffle_options && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                  <Shuffle className="w-3 h-3" /> Đảo đáp án
                </span>
              )}
              {quiz.shuffle_questions && <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200"><Shuffle className="inline w-3 h-3" /> Đảo câu hỏi</span>}
            </div>
            <h4 className="text-base font-black text-slate-900 leading-snug">
              {quiz.title}
            </h4>
            {(courseTitle || quiz.courseTitle) && (
              <p className="text-xs text-slate-500">
                Khóa học: <span className="font-semibold text-slate-700">{courseTitle || quiz.courseTitle}</span>
              </p>
            )}
          </div>

          {/* Quick Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 bg-white border border-slate-200 rounded-2xl flex flex-col items-center text-center">
              <Clock className="w-5 h-5 text-amber-500 mb-1" />
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Thời gian</span>
              <span className="font-black text-slate-800 text-sm mt-0.5">{timeLimit} phút</span>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-2xl flex flex-col items-center text-center">
              <HelpCircle className="w-5 h-5 text-brand-600 mb-1" />
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Số câu hỏi</span>
              <span className="font-black text-slate-800 text-sm mt-0.5">
                {totalQuestions > 0 ? `${totalQuestions} câu` : 'Trắc nghiệm'}
              </span>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-2xl flex flex-col items-center text-center col-span-2 sm:col-span-1">
              <Award className="w-5 h-5 text-emerald-600 mb-1" />
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Điểm đạt</span>
              <span className="font-black text-slate-800 text-sm mt-0.5">{passPercentage}%</span>
            </div>
          </div>

          {/* Rules & Attempts Info */}
          <div className="space-y-1.5 text-xs bg-slate-50/70 p-3.5 rounded-2xl border border-slate-200/80 text-slate-600">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Số lần làm bài:</span>
              <span className="font-bold text-slate-800">
                {quiz.allow_retake 
                  ? (quiz.max_attempts && quiz.max_attempts > 0 ? `Tối đa ${quiz.max_attempts} lần` : 'Không giới hạn')
                  : 'Chỉ 1 lần duy nhất'}
              </span>
            </div>

            {quiz.due_date && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Hạn chót nộp bài:</span>
                <span className="font-bold text-rose-600">
                  {new Date(quiz.due_date).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} ngày {new Date(quiz.due_date).toLocaleDateString('vi-VN')}
                </span>
              </div>
            )}
          </div>

          {/* Important Warning Notice */}
          <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-900 text-xs space-y-1.5 shadow-2xs">
            <div className="flex items-center gap-2 font-black text-amber-800">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>Lưu ý quan trọng trước khi bắt đầu:</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-[11px] text-amber-800/90 leading-relaxed pl-1">
              <li>Đồng hồ đếm ngược sẽ bắt đầu chạy ngay khi bạn bấm xác nhận.</li>
              <li>Thời gian <strong>không thể tạm dừng</strong> sau khi bài thi đã bắt đầu.</li>
              <li>Hệ thống sẽ tự động thu bài khi hết giờ quy định.</li>
              <li>Vui lòng kiểm tra đường truyền Internet ổn định trước khi làm bài.</li>
            </ul>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-slate-600 hover:bg-slate-200/80 font-bold text-xs transition-colors"
          >
            Để sau / Quay lại
          </button>
          
          <button
            type="button"
            onClick={onConfirm}
            className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all flex items-center gap-2 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{confirmButtonText}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
