'use client';

import React, { useState } from 'react';
import { 
  X, 
  HelpCircle, 
  Sparkles, 
  Plus, 
  Trash2, 
  Clock, 
  Award, 
  CheckCircle2, 
  Loader2, 
  Bot, 
  FileText,
  Sliders,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { fetchApi } from '../lib/api';

interface QuestionDraft {
  content: string;
  options: string[];
  correct_answer: string;
  explanation: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  courseId: string;
  onQuizCreated: () => void;
}

export default function CreateQuizModal({
  isOpen,
  onClose,
  courseId,
  onQuizCreated
}: Props) {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState<'manual' | 'ai'>('manual');

  // Manual Form States
  const [title, setTitle] = useState('');
  const [timeLimit, setTimeLimit] = useState(15);
  const [passPercentage, setPassPercentage] = useState(60);
  const [questions, setQuestions] = useState<QuestionDraft[]>([
    {
      content: '',
      options: ['Phương án A', 'Phương án B', 'Phương án C', 'Phương án D'],
      correct_answer: 'A',
      explanation: ''
    }
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // AI Mockup States
  const [aiSelectedDoc, setAiSelectedDoc] = useState('all');
  const [aiQuestionCount, setAiQuestionCount] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState('MEDIUM');

  if (!isOpen) return null;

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
      alert('Bài kiểm tra cần có tối thiểu 1 câu hỏi.');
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

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề bài kiểm tra.');
      return;
    }

    // Validate questions
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.content.trim()) {
        setError(`Câu hỏi số ${i + 1} chưa có nội dung.`);
        return;
      }
      for (let j = 0; j < q.options.length; j++) {
        if (!q.options[j].trim()) {
          setError(`Câu hỏi số ${i + 1} có đáp án lựa chọn trống.`);
          return;
        }
      }
    }

    setSaving(true);
    setError(null);
    try {
      const data = await fetchApi(`/courses/${courseId}/quizzes`, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          time_limit: Number(timeLimit),
          pass_percentage: Number(passPercentage),
          is_ai_generated: false,
          questions: questions.map(q => ({
            content: q.content.trim(),
            options: q.options.map(opt => opt.trim()),
            correct_answer: q.correct_answer,
            explanation: q.explanation.trim() || undefined
          }))
        })
      });

      if (data.success) {
        onQuizCreated();
        onClose();
      } else {
        setError(data.message || 'Lỗi khi tạo Quiz.');
      }
    } catch (err: any) {
      setError(err.message || 'Lỗi kết nối khi tạo bài kiểm tra.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-slate-50 to-slate-100/70 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Tạo Đề Kiểm Tra / Quiz</h3>
              <p className="text-xs text-slate-500">Tự động chấm điểm trắc nghiệm và đánh giá năng lực học viên</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50/50 p-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`flex-1 py-2 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'manual'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <HelpCircle className="w-4 h-4 text-brand-600" />
            Tự Soạn Đề Thủ Công
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`flex-1 py-2 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'ai'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            AI Tự Động Tạo Từ Giáo Trình
            <span className="text-[10px] bg-white/20 text-white px-1.5 py-0.2 rounded-full font-mono">
              Tuần 9-11
            </span>
          </button>
        </div>

        {/* Tab 1: Manual Builder */}
        {activeTab === 'manual' && (
          <form onSubmit={handleSubmitManual} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs">
                {error}
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1.5">Tiêu đề bài kiểm tra *</label>
              <input
                type="text"
                required
                placeholder="VD: Kiểm Tra Trắc Nghiệm Chương 1: Giới Thiệu Microservices"
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Thời gian làm bài (phút)</label>
                <input
                  type="number"
                  min="1"
                  max="180"
                  value={timeLimit}
                  onChange={e => setTimeLimit(Number(e.target.value))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Tỷ lệ % để đạt (Pass %)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={passPercentage}
                  onChange={e => setPassPercentage(Number(e.target.value))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            </div>

            {/* Questions List */}
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-900 text-sm">
                  Danh Sách Câu Hỏi ({questions.length})
                </h4>
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="px-3 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold rounded-xl border border-brand-200 flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm câu hỏi
                </button>
              </div>

              {questions.map((q, qIdx) => (
                <div key={qIdx} className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-800 text-xs">
                      Câu hỏi {qIdx + 1}
                    </span>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(qIdx)}
                        className="text-rose-500 hover:text-rose-700 p-1"
                        title="Xóa câu hỏi này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div>
                    <textarea
                      rows={2}
                      required
                      placeholder={`Nội dung câu hỏi ${qIdx + 1}...`}
                      value={q.content}
                      onChange={e => handleQuestionChange(qIdx, 'content', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                    />
                  </div>

                  {/* Options */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Các đáp án lựa chọn & Đánh dấu đáp án đúng:
                    </label>
                    {['A', 'B', 'C', 'D'].map((letter, optIdx) => (
                      <div key={letter} className="flex items-center gap-2">
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input
                            type="radio"
                            name={`correct-${qIdx}`}
                            checked={q.correct_answer === letter}
                            onChange={() => handleQuestionChange(qIdx, 'correct_answer', letter)}
                            className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span className="font-black text-slate-700 text-xs w-4 text-center">{letter}.</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder={`Lựa chọn ${letter}...`}
                          value={q.options[optIdx] || ''}
                          onChange={e => handleOptionChange(qIdx, optIdx, e.target.value)}
                          className={`flex-1 px-3 py-1.5 rounded-xl border text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                            q.correct_answer === letter ? 'border-emerald-400 font-bold bg-emerald-50/30' : 'border-slate-200'
                          }`}
                        />
                      </div>
                    ))}
                  </div>

                  <div>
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

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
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
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Lưu & Phát Hành Quiz
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: AI Quiz Generator Studio Preview */}
        {activeTab === 'ai' && (
          <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
            {/* Announcement Banner */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-500/10 via-indigo-500/10 to-brand-500/10 border border-purple-200 space-y-2">
              <div className="flex items-center gap-2 text-purple-800 font-black text-sm">
                <Bot className="w-5 h-5 text-purple-600" />
                <span>AI Automatic Question Generation (Preview Mode)</span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Module này sử dụng mô hình ngôn ngữ lớn (LLM) và kho tri thức Vector RAG (Qdrant) để tự động đọc tài liệu giáo trình của khóa học và sinh ra bộ đề thi trắc nghiệm kèm lời giải thích chi tiết.
              </p>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                <Sparkles className="w-3.5 h-3.5" />
                Lộ trình triển khai: Tuần 9 - 11 (AI Adaptive & Quiz Generation)
              </div>
            </div>

            {/* AI Config Controls Preview */}
            <div className="space-y-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Tài liệu học tập làm căn cứ sinh đề thi (Context Knowledge Base)
                </label>
                <select
                  value={aiSelectedDoc}
                  onChange={e => setAiSelectedDoc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-medium"
                >
                  <option value="all">Toàn bộ slide và tài liệu trong khóa học này</option>
                  <option value="doc1">Slide_BaiGiang_TongHop.pdf</option>
                  <option value="doc2">GiaoTrinh_KienTrucPhanMem.pdf</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Số lượng câu hỏi sinh tự động</label>
                  <select
                    value={aiQuestionCount}
                    onChange={e => setAiQuestionCount(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-bold"
                  >
                    <option value={5}>5 câu hỏi nhanh</option>
                    <option value={10}>10 câu hỏi tiêu chuẩn</option>
                    <option value={20}>20 câu hỏi toàn diện</option>
                    <option value={30}>30 câu hỏi đề thi kết thúc học phần</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Độ khó mong muốn</label>
                  <select
                    value={aiDifficulty}
                    onChange={e => setAiDifficulty(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-bold"
                  >
                    <option value="EASY">Cơ bản (Nhận biết)</option>
                    <option value="MEDIUM">Trung bình (Thông hiểu & Vận dụng)</option>
                    <option value="HARD">Nâng cao (Vận dụng cao & Tư duy phản biện)</option>
                    <option value="ADAPTIVE">Thích ứng tự động (Adaptive AI)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Chỉ dẫn chuyên biệt cho AI (Prompt Customization)</label>
                <textarea
                  rows={3}
                  defaultValue="Tập trung vào các câu hỏi phân biệt giữa kiến trúc Microservices và Monolithic, cùng với các kỹ thuật giao tiếp REST API và Message Broker..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 leading-relaxed text-slate-600"
                />
              </div>
            </div>

            {/* Notice Footer */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Giao diện thử nghiệm trước • Chức năng kích hoạt ở Tuần 9
              </span>
              <button
                type="button"
                onClick={() => alert('Giao diện sinh đề bằng AI đang trong chế độ thử nghiệm UI (Preview). Module AI RAG sẽ chính thức kết nối theo kế hoạch ở Tuần 9-11.')}
                className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-xl font-bold shadow-md shadow-purple-500/20 hover:opacity-95 transition-opacity flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                Chạy Thử Nghiệm AI Studio
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
