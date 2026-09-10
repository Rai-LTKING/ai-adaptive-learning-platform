'use client';

import React, { useState, useEffect } from 'react';
import { 
  X, 
  HelpCircle, 
  AlertCircle, 
  Clock, 
  Percent, 
  Shuffle, 
  Calendar, 
  RotateCcw, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  Loader2, 
  Layers, 
  SlidersHorizontal,
  Bookmark,
  Sparkles
} from 'lucide-react';
import { fetchApi } from '../lib/api';
import { useModal } from '../lib/modal-context';

export interface QuestionDraft {
  content: string;
  options: string[];
  correct_answer: string;
  explanation: string;
}

interface EditQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: string;
  quiz?: {
    id: string;
    title: string;
    time_limit?: number;
    pass_percentage?: number;
    quiz_type?: 'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL';
    shuffle_options?: boolean;
    allow_retake?: boolean;
    max_attempts?: number;
    start_date?: string;
    due_date?: string;
    questions?: any[];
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
  const { showAlert, showConfirm } = useModal();
  const draftKey = quiz ? `lms_draft_quiz_${courseId}_${quiz.id}` : '';
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);

  const [activeTab, setActiveTab] = useState<'config' | 'questions'>('config');

  // Common Quiz Info
  const [title, setTitle] = useState('');
  const [timeLimit, setTimeLimit] = useState(15);
  const [passPercentage, setPassPercentage] = useState(60);
  const [quizType, setQuizType] = useState<'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL'>('REGULAR');
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [allowRetake, setAllowRetake] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState(0);

  // Questions
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [loadingQuizDetails, setLoadingQuizDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !quiz) return;

    setTitle(quiz.title || '');
    setTimeLimit(quiz.time_limit || 15);
    setPassPercentage(quiz.pass_percentage || 60);
    setQuizType(quiz.quiz_type || 'REGULAR');
    setShuffleOptions(Boolean(quiz.shuffle_options));
    setAllowRetake(quiz.allow_retake !== undefined ? Boolean(quiz.allow_retake) : true);
    setMaxAttempts(quiz.max_attempts || 0);
    setStartDate(quiz.start_date ? new Date(quiz.start_date).toISOString().slice(0, 16) : '');
    setDueDate(quiz.due_date ? new Date(quiz.due_date).toISOString().slice(0, 16) : '');
    setError(null);
    setActiveTab('config');

    // Check if there is a saved draft for this quiz
    let loadedFromDraft = false;
    try {
      if (draftKey) {
        const rawDraft = localStorage.getItem(draftKey);
        if (rawDraft) {
          const draft = JSON.parse(rawDraft);
          if (draft && (draft.title || (Array.isArray(draft.questions) && draft.questions.length > 0))) {
            if (draft.title !== undefined) setTitle(draft.title);
            if (draft.timeLimit !== undefined) setTimeLimit(draft.timeLimit);
            if (draft.passPercentage !== undefined) setPassPercentage(draft.passPercentage);
            if (draft.quizType !== undefined) setQuizType(draft.quizType);
            if (draft.shuffleOptions !== undefined) setShuffleOptions(Boolean(draft.shuffleOptions));
            if (draft.allowRetake !== undefined) setAllowRetake(Boolean(draft.allowRetake));
            if (draft.maxAttempts !== undefined) setMaxAttempts(draft.maxAttempts);
            if (draft.startDate !== undefined) setStartDate(draft.startDate);
            if (draft.dueDate !== undefined) setDueDate(draft.dueDate);
            if (Array.isArray(draft.questions) && draft.questions.length > 0) {
              setQuestions(draft.questions);
            }
            setDraftSavedAt(draft.savedAt || Date.now());
            loadedFromDraft = true;
          }
        }
      }
    } catch (e) {
      console.warn('Error reading edit quiz draft:', e);
    }

    if (!loadedFromDraft) {
      setDraftSavedAt(null);
      // Fetch full quiz details with questions
      const fetchFullQuiz = async () => {
        setLoadingQuizDetails(true);
        try {
          const res = await fetchApi(`/quizzes/${quiz.id}`);
          if (res.success && res.data?.quiz) {
            const qz = res.data.quiz;
            setTitle(qz.title || '');
            setTimeLimit(qz.time_limit || 15);
            setPassPercentage(qz.pass_percentage || 60);
            setQuizType(qz.quiz_type || quiz.quiz_type || 'REGULAR');
            setShuffleOptions(Boolean(qz.shuffle_options));
            setAllowRetake(qz.allow_retake !== undefined ? Boolean(qz.allow_retake) : true);
            setMaxAttempts(qz.max_attempts || 0);
            setStartDate(qz.start_date ? new Date(qz.start_date).toISOString().slice(0, 16) : '');
            setDueDate(qz.due_date ? new Date(qz.due_date).toISOString().slice(0, 16) : '');

            if (Array.isArray(qz.questions) && qz.questions.length > 0) {
              setQuestions(
                qz.questions.map((q: any) => {
                  let parsedOpts: string[] = ['', '', '', ''];
                  if (Array.isArray(q.options)) {
                    parsedOpts = q.options;
                  } else if (typeof q.options === 'string') {
                    try {
                      parsedOpts = JSON.parse(q.options);
                    } catch {
                      parsedOpts = ['', '', '', ''];
                    }
                  }
                  while (parsedOpts.length < 4) parsedOpts.push('');

                  return {
                    content: q.content || '',
                    options: parsedOpts,
                    correct_answer: q.correct_answer || 'A',
                    explanation: q.explanation || '',
                  };
                })
              );
            } else {
              setQuestions([
                { content: '', options: ['', '', '', ''], correct_answer: 'A', explanation: '' }
              ]);
            }
          }
        } catch (err: any) {
          console.error('Lỗi khi tải chi tiết quiz:', err);
        } finally {
          setLoadingQuizDetails(false);
        }
      };

      fetchFullQuiz();
    }
  }, [quiz, isOpen, draftKey]);

  const handleSaveDraft = (silent = false) => {
    if (!quiz || !draftKey) return;
    const draftData = {
      title,
      timeLimit,
      passPercentage,
      quizType,
      shuffleOptions,
      startDate,
      dueDate,
      allowRetake,
      maxAttempts,
      questions,
      savedAt: Date.now(),
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(draftData));
      setDraftSavedAt(draftData.savedAt);
      if (!silent) {
        showAlert('Đã lưu bản nháp đề thi thành công!', 'success');
      }
    } catch (err) {
      console.warn('Lỗi khi lưu nháp edit quiz:', err);
    }
  };

  const handleDiscardDraft = async () => {
    const confirmed = await showConfirm('Bạn có chắc chắn muốn xóa bản nháp này và tải lại dữ liệu đề thi gốc?');
    if (!confirmed) return;

    try {
      if (draftKey) {
        localStorage.removeItem(draftKey);
      }
      setDraftSavedAt(null);

      // Re-fetch quiz detail from server
      if (quiz?.id) {
        setLoadingQuizDetails(true);
        const res = await fetchApi(`/quizzes/${quiz.id}`);
        if (res.success && res.data?.quiz) {
          const qz = res.data.quiz;
          setTitle(qz.title || '');
          setTimeLimit(qz.time_limit || 15);
          setPassPercentage(qz.pass_percentage || 60);
          setQuizType(qz.quiz_type || 'REGULAR');
          setShuffleOptions(Boolean(qz.shuffle_options));
          setAllowRetake(qz.allow_retake !== undefined ? Boolean(qz.allow_retake) : true);
          setMaxAttempts(qz.max_attempts || 0);
          setStartDate(qz.start_date ? new Date(qz.start_date).toISOString().slice(0, 16) : '');
          setDueDate(qz.due_date ? new Date(qz.due_date).toISOString().slice(0, 16) : '');

          if (Array.isArray(qz.questions) && qz.questions.length > 0) {
            setQuestions(
              qz.questions.map((q: any) => {
                let parsedOpts: string[] = ['', '', '', ''];
                if (Array.isArray(q.options)) {
                  parsedOpts = q.options;
                } else if (typeof q.options === 'string') {
                  try {
                    parsedOpts = JSON.parse(q.options);
                  } catch {
                    parsedOpts = ['', '', '', ''];
                  }
                }
                while (parsedOpts.length < 4) parsedOpts.push('');

                return {
                  content: q.content || '',
                  options: parsedOpts,
                  correct_answer: q.correct_answer || 'A',
                  explanation: q.explanation || '',
                };
              })
            );
          }
        }
        setLoadingQuizDetails(false);
      }
      showAlert('Đã xóa bản nháp đề thi và khôi phục đề thi gốc.', 'info');
    } catch (err) {
      console.error(err);
      setLoadingQuizDetails(false);
    }
  };

  const handleCloseModal = () => {
    if (quiz && draftKey) {
      const hasAnyContent = Boolean(title.trim() || questions.length > 0);
      if (hasAnyContent) {
        try {
          const draftData = {
            title,
            timeLimit,
            passPercentage,
            quizType,
            shuffleOptions,
            startDate,
            dueDate,
            allowRetake,
            maxAttempts,
            questions,
            savedAt: Date.now(),
          };
          localStorage.setItem(draftKey, JSON.stringify(draftData));
          showAlert('Đã tự động lưu bản nháp đề thi của bạn.', 'info');
        } catch (err) {
          console.warn('Auto-save edit quiz draft error:', err);
        }
      }
    }
    onClose();
  };

  if (!isOpen || !quiz) return null;

  // Question handlers
  const handleAddQuestion = () => {
    setQuestions(prev => [
      ...prev,
      {
        content: '',
        options: ['', '', '', ''],
        correct_answer: 'A',
        explanation: ''
      }
    ]);
  };

  const handleRemoveQuestion = (idx: number) => {
    if (questions.length === 1) {
      setError('Bài kiểm tra cần có tối thiểu 1 câu hỏi.');
      return;
    }
    setQuestions(prev => prev.filter((_, i) => i !== idx));
  };

  const handleQuestionChange = (idx: number, field: keyof QuestionDraft, val: any) => {
    setQuestions(prev =>
      prev.map((q, i) => (i === idx ? { ...q, [field]: val } : q))
    );
  };

  const handleOptionChange = (qIdx: number, optIdx: number, val: string) => {
    setQuestions(prev =>
      prev.map((q, i) => {
        if (i === qIdx) {
          const newOptions = [...q.options];
          newOptions[optIdx] = val;
          return { ...q, options: newOptions };
        }
        return q;
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề bài kiểm tra.');
      return;
    }

    if (startDate && dueDate) {
      const start = new Date(startDate);
      const due = new Date(dueDate);
      if (due <= start) {
        setError('Hạn chót làm bài kiểm tra phải sau thời điểm bắt đầu mở quiz.');
        return;
      }
    }

    // Validate questions
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.content.trim()) {
        setError(`Vui lòng nhập nội dung câu hỏi số ${i + 1}.`);
        setActiveTab('questions');
        return;
      }
      for (let j = 0; j < q.options.length; j++) {
        if (!q.options[j].trim()) {
          setError(`Câu hỏi số ${i + 1} có đáp án lựa chọn ${String.fromCharCode(65 + j)} đang để trống.`);
          setActiveTab('questions');
          return;
        }
      }
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetchApi(`/courses/${courseId}/quizzes/${quiz.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: title.trim(),
          time_limit: Number(timeLimit),
          pass_percentage: Number(passPercentage),
          quiz_type: quizType,
          start_date: startDate ? new Date(startDate).toISOString() : null,
          due_date: dueDate ? new Date(dueDate).toISOString() : null,
          shuffle_options: shuffleOptions,
          allow_retake: allowRetake,
          max_attempts: allowRetake ? Number(maxAttempts) : 1,
          questions: questions.map(q => ({
            content: q.content.trim(),
            options: q.options.map(opt => opt.trim()),
            correct_answer: q.correct_answer,
            explanation: q.explanation.trim() || undefined
          }))
        }),
      });

      if (res.success) {
        try {
          if (draftKey) {
            localStorage.removeItem(draftKey);
          }
          setDraftSavedAt(null);
        } catch (e) {}
        onSuccess();
        onClose();
      } else {
        setError(res.message || 'Không thể cập nhật bài kiểm tra.');
      }
    } catch (err: any) {
      setError(err.message || 'Đã có lỗi xảy ra.');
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
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in duration-150">
        
        {/* Modal Header */}
        <div className="p-5 bg-gradient-to-r from-slate-50 to-slate-100/70 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200 shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Chỉnh Sửa Bài Kiểm Tra (Quiz)</h3>
              <p className="text-xs text-slate-500">Cập nhật lịch thi, luật làm bài và nội dung ngân hàng câu hỏi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-200/60 transition-colors"
            title="Đóng (tự động lưu nháp)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-slate-200 bg-slate-50/60 p-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`flex items-center gap-2 py-2 px-4 rounded-xl font-bold transition-all ${
              activeTab === 'config'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 text-brand-600" />
            Cấu Hình & Lịch Thi
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('questions')}
            className={`flex items-center gap-2 py-2 px-4 rounded-xl font-bold transition-all ${
              activeTab === 'questions'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-4 h-4 text-amber-600" />
            Quản Lý Câu Hỏi ({questions.length})
          </button>
        </div>

        {/* Draft Notice Banner */}
        {draftSavedAt && (
          <div className="mx-6 mt-3 px-4 py-2 bg-amber-50 text-amber-900 text-xs rounded-2xl border border-amber-200 flex flex-wrap items-center justify-between gap-2 shadow-2xs animate-in fade-in">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Bản nháp đang mở:</strong> Đã khôi phục thay đổi lưu lúc{' '}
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

        {error && (
          <div className="mx-6 mt-4 p-3 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {loadingQuizDetails ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
            <Loader2 className="w-8 h-8 animate-spin text-brand-600" />
            <span className="text-xs font-bold">Đang tải chi tiết đề thi & câu hỏi...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
            {/* TAB 1: CONFIG */}
            {activeTab === 'config' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1.5">
                      Tiêu đề bài kiểm tra <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="VD: Kiểm tra trắc nghiệm 15 phút"
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        Thời gian làm bài (phút) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="180"
                        required
                        value={timeLimit}
                        onChange={e => setTimeLimit(Number(e.target.value))}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                        <Percent className="w-3.5 h-3.5 text-amber-600" />
                        Điểm đạt Pass (%) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        required
                        value={passPercentage}
                        onChange={e => setPassPercentage(Number(e.target.value))}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                      />
                    </div>
                  </div>

                  {/* Quiz Type Selector (4 Types) */}
                  <div>
                    <label className="block font-bold text-slate-700 mb-1.5">
                      Phân loại bài kiểm tra & Trọng số tính điểm *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setQuizType('PRACTICE')}
                        className={`p-3 rounded-2xl border text-left transition-all ${
                          quizType === 'PRACTICE'
                            ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 ring-2 ring-emerald-500/20 shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-xs flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Ôn tập kiến thức
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            0% Điểm
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          Luyện tập củng cố kiến thức, không tính vào điểm tổng kết môn học.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setQuizType('REGULAR')}
                        className={`p-3 rounded-2xl border text-left transition-all ${
                          quizType === 'REGULAR'
                            ? 'border-blue-500 bg-blue-50/70 text-blue-900 ring-2 ring-blue-500/20 shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-xs flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-blue-500" />
                            Điểm thường kỳ
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                            TB chiếm 20%
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          Nhiều cột điểm, hệ thống tự động tính trung bình cộng chiếm 20% tổng kết.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setQuizType('MIDTERM')}
                        className={`p-3 rounded-2xl border text-left transition-all ${
                          quizType === 'MIDTERM'
                            ? 'border-purple-500 bg-purple-50/70 text-purple-900 ring-2 ring-purple-500/20 shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-xs flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-purple-500" />
                            Kiểm tra giữa kỳ
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                            Duy nhất 1 bài (30%)
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          Đánh giá giữa kỳ quan trọng, chiếm 30% tổng kết môn (mỗi môn chỉ có 1 bài).
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setQuizType('FINAL')}
                        className={`p-3 rounded-2xl border text-left transition-all ${
                          quizType === 'FINAL'
                            ? 'border-rose-500 bg-rose-50/70 text-rose-900 ring-2 ring-rose-500/20 shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-xs flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-rose-500" />
                            Thi kết thúc học phần
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                            Duy nhất 1 bài (50%)
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                          Đánh giá cuối kỳ chiếm 50% tổng kết. Bắt buộc có điểm bài này để tổng kết môn.
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* Schedule */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-brand-600" />
                        Thời gian bắt đầu mở Quiz (Tùy chọn)
                      </label>
                      <input
                        type="datetime-local"
                        value={startDate}
                        onChange={e => setStartDate(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      />
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Trước thời điểm này, học viên chưa thể vào làm bài
                      </span>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-rose-500" />
                        Hạn chót kết thúc Quiz (Tùy chọn)
                      </label>
                      <input
                        type="datetime-local"
                        min={startDate || new Date().toISOString().slice(0, 16)}
                        value={dueDate}
                        onChange={e => setDueDate(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      />
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Sau thời điểm này, hệ thống sẽ tự động khóa đề thi
                      </span>
                    </div>
                  </div>

                  {/* Shuffle Toggle */}
                  <div className="pt-3 border-t border-slate-200/70 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-200/60 shrink-0">
                        <Shuffle className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-bold text-slate-800 text-xs block flex items-center gap-1.5">
                          Tráo đổi đáp án (Shuffle Answers)
                          {shuffleOptions && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700">BẬT</span>
                          )}
                        </span>
                        <span className="text-[11px] text-slate-500 block">
                          Tự động đảo ngẫu nhiên thứ tự các phương án A, B, C, D khi học viên vào làm bài để chống nhìn bài
                        </span>
                      </div>
                    </div>

                    <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-3">
                      <input
                        type="checkbox"
                        checked={shuffleOptions}
                        onChange={e => setShuffleOptions(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 shadow-inner"></div>
                    </label>
                  </div>

                  {/* Retake Toggle */}
                  <div className="pt-3 border-t border-slate-200/70 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200/60 shrink-0">
                          <RotateCcw className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-slate-800 text-xs block flex items-center gap-1.5">
                            Cho phép làm lại bài thi (Quiz Retake)
                            {allowRetake ? (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">CHO PHÉP</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-200 text-slate-700">CHỈ 1 LẦN</span>
                            )}
                          </span>
                          <span className="text-[11px] text-slate-500 block">
                            Quy định học viên có thể làm lại bài kiểm tra này hay chỉ được làm đúng 1 lần duy nhất
                          </span>
                        </div>
                      </div>

                      <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-3">
                        <input
                          type="checkbox"
                          checked={allowRetake}
                          onChange={e => setAllowRetake(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600 shadow-inner"></div>
                      </label>
                    </div>

                    {allowRetake && (
                      <div className="pl-10.5 pt-1 flex items-center gap-3">
                        <label className="font-bold text-slate-700 text-[11px] shrink-0">
                          Số lần làm bài tối đa:
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="10"
                          value={maxAttempts}
                          onChange={e => setMaxAttempts(Number(e.target.value))}
                          className="w-24 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                        <span className="text-[11px] text-slate-500">
                          {maxAttempts === 0 ? '(0 = Không giới hạn số lần làm bài)' : `(Tối đa ${maxAttempts} lần làm bài)`}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: QUESTIONS */}
            {activeTab === 'questions' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-black text-slate-900 text-sm">
                      Danh Sách Câu Hỏi ({questions.length})
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Chỉnh sửa trực tiếp nội dung câu hỏi, 4 phương án lựa chọn và đáp án đúng
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddQuestion}
                    className="px-3 py-1.5 bg-brand-50 text-brand-600 border border-brand-200 hover:bg-brand-100 rounded-xl font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm Câu Hỏi
                  </button>
                </div>

                <div className="space-y-4">
                  {questions.map((q, qIdx) => (
                    <div
                      key={qIdx}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition-colors space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="w-7 h-7 rounded-xl bg-brand-600 text-white font-black flex items-center justify-center text-xs shrink-0 shadow-xs">
                          {qIdx + 1}
                        </span>
                        <div className="flex-1">
                          <input
                            type="text"
                            required
                            placeholder={`Nội dung câu hỏi ${qIdx + 1}...`}
                            value={q.content}
                            onChange={e => handleQuestionChange(qIdx, 'content', e.target.value)}
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveQuestion(qIdx)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors shrink-0"
                          title="Xóa câu hỏi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Options Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pl-10">
                        {['A', 'B', 'C', 'D'].map((letter, optIdx) => (
                          <div key={letter} className="flex items-center gap-2">
                            <label className="flex items-center gap-1.5 cursor-pointer shrink-0">
                              <input
                                type="radio"
                                name={`correct_answer_${qIdx}`}
                                value={letter}
                                checked={q.correct_answer === letter}
                                onChange={() => handleQuestionChange(qIdx, 'correct_answer', letter)}
                                className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
                              />
                              <span
                                className={`w-5 h-5 rounded-md font-bold font-mono text-[11px] flex items-center justify-center ${
                                  q.correct_answer === letter
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {letter}
                              </span>
                            </label>
                            <input
                              type="text"
                              required
                              placeholder={`Lựa chọn ${letter}...`}
                              value={q.options[optIdx] || ''}
                              onChange={e => handleOptionChange(qIdx, optIdx, e.target.value)}
                              className={`flex-1 px-3 py-1.5 rounded-xl border text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                                q.correct_answer === letter
                                  ? 'border-emerald-400 font-bold bg-emerald-50/40'
                                  : 'border-slate-200'
                              }`}
                            />
                          </div>
                        ))}
                      </div>

                      {/* Explanation */}
                      <div className="pl-10">
                        <input
                          type="text"
                          placeholder="Giải thích lý do đáp án đúng (tùy chọn)..."
                          value={q.explanation}
                          onChange={e => handleQuestionChange(qIdx, 'explanation', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions Bottom Bar */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-100">
              <span className="text-[11px] text-slate-400">
                {questions.length} câu hỏi • Thời gian: {timeLimit} phút • Điểm đạt: {passPercentage}%
              </span>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveDraft(false)}
                  disabled={saving}
                  className="px-4 py-2.5 rounded-xl border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 font-bold text-xs transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                  title="Lưu tạm bản nháp đề thi vào trình duyệt"
                >
                  <Bookmark className="w-4 h-4 text-amber-600" />
                  <span>Lưu Bản Nháp</span>
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold shadow-md shadow-amber-500/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Lưu Thay Đổi Đề Thi
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
