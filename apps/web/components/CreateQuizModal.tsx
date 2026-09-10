'use client';

import React, { useState, useRef } from 'react';
import { 
  X, 
  HelpCircle, 
  Sparkles, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  Loader2, 
  Bot, 
  FileSpreadsheet,
  Download,
  UploadCloud,
  FileText,
  AlertCircle,
  FileCheck,
  ArrowRight,
  Shuffle,
  RotateCcw,
  Calendar
} from 'lucide-react';
import { fetchApi } from '../lib/api';
import { useModal } from '../lib/modal-context';

export interface QuestionDraft {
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
  const { showAlert } = useModal();
  // Modes: 'manual' (Soạn thủ công), 'import' (Import từ file CSV/JSON/TXT), 'ai' (AI Studio Preview)
  const [activeTab, setActiveTab] = useState<'manual' | 'import' | 'ai'>('manual');

  // Common Quiz Info
  const [title, setTitle] = useState('');
  const [timeLimit, setTimeLimit] = useState(15);
  const [passPercentage, setPassPercentage] = useState(60);
  const [quizType, setQuizType] = useState<'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL'>('REGULAR');
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [allowRetake, setAllowRetake] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState(0); // 0 = unlimited

  // Manual Form States
  const [questions, setQuestions] = useState<QuestionDraft[]>([
    {
      content: '',
      options: ['', '', '', ''],
      correct_answer: 'A',
      explanation: ''
    }
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // File Import States
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [parsedPreviewQuestions, setParsedPreviewQuestions] = useState<QuestionDraft[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI Mockup States
  const [aiSelectedDoc, setAiSelectedDoc] = useState('all');
  const [aiQuestionCount, setAiQuestionCount] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState('MEDIUM');

  if (!isOpen) return null;

  // -------------------------------------------------------------
  // MANUAL QUESTION HANDLERS
  // -------------------------------------------------------------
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

  // -------------------------------------------------------------
  // TEMPLATE DOWNLOADS
  // -------------------------------------------------------------
  const handleDownloadCsvTemplate = () => {
    const csvContent =
      '\uFEFF"CauHoi","PhuongAnA","PhuongAnB","PhuongAnC","PhuongAnD","DapAnDung","GiaiThich"\n' +
      '"Kiến trúc Microservices là gì?","Một hệ thống gồm nhiều dịch vụ nhỏ độc lập","Một khối ứng dụng duy nhất monolithic","Một loại cơ sở dữ liệu NoSQL","Một giao thức mạng LAN","A","Microservices chia nhỏ ứng dụng thành các dịch vụ độc lập."\n' +
      '"Giao thức nào phổ biến nhất trong REST API?","HTTP / HTTPS","FTP","SMTP","Telnet","A","REST API sử dụng HTTP/HTTPS làm nền tảng truyền tải dữ liệu."\n' +
      '"Trong cơ sở dữ liệu quan hệ, khóa chính (Primary Key) dùng để làm gì?","Định danh duy nhất từng bản ghi","Tăng dung lượng lưu trữ","Mã hóa dữ liệu","Kết nối mạng nội bộ","A","Khóa chính xác định tính duy nhất của từng dòng trong bảng."';

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mau_de_trac_nghiem.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonTemplate = () => {
    const templateData = [
      {
        content: 'Kiến trúc Microservices là gì?',
        options: [
          'Một hệ thống gồm nhiều dịch vụ nhỏ độc lập',
          'Một khối ứng dụng duy nhất monolithic',
          'Một loại cơ sở dữ liệu NoSQL',
          'Một giao thức mạng LAN'
        ],
        correct_answer: 'A',
        explanation: 'Microservices chia nhỏ ứng dụng thành các dịch vụ độc lập.'
      },
      {
        content: 'Giao thức nào phổ biến nhất trong REST API?',
        options: [
          'HTTP / HTTPS',
          'FTP',
          'SMTP',
          'Telnet'
        ],
        correct_answer: 'A',
        explanation: 'REST API sử dụng HTTP/HTTPS làm nền tảng truyền tải dữ liệu.'
      }
    ];

    const blob = new Blob([JSON.stringify(templateData, null, 2)], {
      type: 'application/json;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mau_de_trac_nghiem.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  // -------------------------------------------------------------
  // FILE PARSING LOGIC (CSV, JSON, TXT)
  // -------------------------------------------------------------
  const parseCsvLine = (text: string, delimiter: string = ','): string[] => {
    const result: string[] = [];
    let cur = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const nextChar = text[i + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          cur += '"';
          i++; // skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += char;
      }
    }
    result.push(cur.trim());
    return result;
  };

  const [isQuizFileDragging, setIsQuizFileDragging] = useState(false);

  const processQuizFile = (file: File) => {
    setImportFileName(file.name);
    setImportError(null);
    setImportStatus(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        if (!text || !text.trim()) {
          setImportError('Tệp tải lên rỗng, vui lòng kiểm tra lại.');
          return;
        }

        let parsedQuestions: QuestionDraft[] = [];

        // 1. Check if JSON
        if (file.name.endsWith('.json') || text.trim().startsWith('[') || text.trim().startsWith('{')) {
          try {
            const rawJson = JSON.parse(text);
            const list = Array.isArray(rawJson) ? rawJson : rawJson.questions || [];
            parsedQuestions = list.map((item: any) => ({
              content: item.content || item.question || item.CauHoi || '',
              options: Array.isArray(item.options)
                ? item.options.map(String)
                : [
                    item.optionA || item.PhuongAnA || item.a || '',
                    item.optionB || item.PhuongAnB || item.b || '',
                    item.optionC || item.PhuongAnC || item.c || '',
                    item.optionD || item.PhuongAnD || item.d || '',
                  ],
              correct_answer: (item.correct_answer || item.correctAnswer || item.DapAnDung || item.answer || 'A').toUpperCase().trim(),
              explanation: item.explanation || item.GiaiThich || ''
            }));
          } catch (jsonErr: any) {
            setImportError('Định dạng JSON không hợp lệ: ' + jsonErr.message);
            return;
          }
        } else {
          // 2. CSV / TSV / TXT parsing
          const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
          if (lines.length === 0) {
            setImportError('Tệp không chứa dữ liệu câu hỏi.');
            return;
          }

          // Detect delimiter: comma, semicolon, or tab
          const firstLine = lines[0];
          const delimiter = firstLine.includes(';') ? ';' : firstLine.includes('\t') ? '\t' : ',';

          // Check if first line is a header
          const firstCols = parseCsvLine(firstLine, delimiter);
          const hasHeader = firstCols.some(c => 
            /cauhoi|question|noidung|tiêu đề|đáp án/i.test(c.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))
          );

          const dataLines = hasHeader ? lines.slice(1) : lines;

          for (let i = 0; i < dataLines.length; i++) {
            const cols = parseCsvLine(dataLines[i], delimiter);
            if (cols.length >= 5) {
              const content = cols[0];
              const optA = cols[1] || '';
              const optB = cols[2] || '';
              const optC = cols[3] || '';
              const optD = cols[4] || '';
              let correct = (cols[5] || 'A').toUpperCase().trim();
              if (!['A', 'B', 'C', 'D'].includes(correct)) {
                // If it contains the text or letter
                if (correct.startsWith('A')) correct = 'A';
                else if (correct.startsWith('B')) correct = 'B';
                else if (correct.startsWith('C')) correct = 'C';
                else if (correct.startsWith('D')) correct = 'D';
                else correct = 'A';
              }
              const explanation = cols[6] || '';

              if (content.trim()) {
                parsedQuestions.push({
                  content: content.replace(/^"|"$/g, ''),
                  options: [
                    optA.replace(/^"|"$/g, ''),
                    optB.replace(/^"|"$/g, ''),
                    optC.replace(/^"|"$/g, ''),
                    optD.replace(/^"|"$/g, '')
                  ],
                  correct_answer: correct,
                  explanation: explanation.replace(/^"|"$/g, '')
                });
              }
            }
          }
        }

        if (parsedQuestions.length === 0) {
          setImportError('Không tìm thấy câu hỏi hợp lệ trong tệp. Hãy kiểm tra lại định dạng tệp mẫu.');
          return;
        }

        // Success: update preview and questions
        setParsedPreviewQuestions(parsedQuestions);
        setQuestions(parsedQuestions);
        setImportStatus(`Đã đọc và nhận diện thành công ${parsedQuestions.length} câu hỏi từ tệp "${file.name}".`);
      } catch (err: any) {
        setImportError('Lỗi khi đọc tệp: ' + err.message);
      }
    };

    reader.readAsText(file, 'UTF-8');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processQuizFile(file);
  };

  const handleQuizFileDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsQuizFileDragging(true);
  };

  const handleQuizFileDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsQuizFileDragging(false);
    }
  };

  const handleQuizFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsQuizFileDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processQuizFile(file);
  };

  // -------------------------------------------------------------
  // SUBMIT HANDLER (APPLIES TO BOTH MANUAL & IMPORTED)
  // -------------------------------------------------------------
  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề bài kiểm tra.');
      return;
    }

    if (questions.length === 0) {
      setError('Đề thi chưa có câu hỏi nào. Vui lòng thêm câu hỏi hoặc import từ tệp.');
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

    if (startDate && dueDate) {
      const start = new Date(startDate);
      const due = new Date(dueDate);
      if (due <= start) {
        setError('Hạn chót làm bài kiểm tra phải sau thời điểm bắt đầu mở quiz.');
        return;
      }
    } else if (dueDate) {
      const selectedDue = new Date(dueDate);
      if (isNaN(selectedDue.getTime()) || selectedDue <= new Date()) {
        setError('Hạn chót làm bài kiểm tra phải lớn hơn thời điểm hiện tại.');
        return;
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
          quiz_type: quizType,
          start_date: startDate ? new Date(startDate).toISOString() : undefined,
          due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
          shuffle_options: shuffleOptions,
          allow_retake: allowRetake,
          max_attempts: allowRetake ? Number(maxAttempts) : 1,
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
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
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
            className={`flex-1 py-2.5 rounded-xl font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'manual'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <HelpCircle className="w-4 h-4 text-brand-600" />
            1. Soạn Đề Thủ Công ({questions.length} câu)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex-1 py-2.5 rounded-xl font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'import'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            2. Import Từ File (Excel/CSV/JSON)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`flex-1 py-2.5 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'ai'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            3. AI Tự Động Tạo (Tuần 9-11)
          </button>
        </div>

        {/* Global Error Banner */}
        {error && (
          <div className="mx-6 mt-4 p-3 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 1: MANUAL BUILDER */}
        {/* ========================================================================= */}
        {activeTab === 'manual' && (
          <form onSubmit={handleSubmitQuiz} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
            {/* Title & Basic Config */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Tiêu đề bài kiểm tra *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Kiểm Tra Trắc Nghiệm Chương 1: Kiến Trúc Microservices"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Thời gian làm bài (phút) *</label>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={timeLimit}
                    onChange={e => setTimeLimit(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Điểm đạt Pass (%) *</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={passPercentage}
                    onChange={e => setPassPercentage(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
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

              {/* Quiz Schedule (Start Time & Deadline) */}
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
                    Sau thời điểm này, hệ thống sẽ tự động đóng đề thi
                  </span>
                </div>
              </div>

              {/* Shuffle Options Toggle */}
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

              {/* Allow Retake & Max Attempts Toggle */}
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
                        Quy định học viên có thể làm lại bài kiểm tra này nhiều lần hay chỉ được làm đúng 1 lần duy nhất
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

            {/* Questions Section Header */}
            <div className="flex items-center justify-between pt-2">
              <div>
                <h4 className="font-black text-slate-900 text-sm">
                  Danh Sách Câu Hỏi ({questions.length})
                </h4>
                <p className="text-[11px] text-slate-500">
                  Tự nhập câu hỏi trực tiếp hoặc chuyển sang tab Import File để nạp hàng loạt.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('import')}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-xl border border-emerald-200 flex items-center gap-1.5 transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Import từ File
                </button>

                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="px-3 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold rounded-xl border border-brand-200 flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm câu hỏi
                </button>
              </div>
            </div>

            {/* Questions List */}
            <div className="space-y-4">
              {questions.map((q, qIdx) => (
                <div key={qIdx} className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-800 text-xs flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-brand-600 text-white flex items-center justify-center text-[10px]">
                        {qIdx + 1}
                      </span>
                      Câu hỏi {qIdx + 1}
                    </span>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(qIdx)}
                        className="text-rose-500 hover:text-rose-700 p-1 rounded-lg hover:bg-rose-50"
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
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 font-medium"
                    />
                  </div>

                  {/* Options */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Các đáp án lựa chọn & Chọn đáp án đúng:
                    </label>
                    {['A', 'B', 'C', 'D'].map((letter, optIdx) => (
                      <div key={letter} className="flex items-center gap-2">
                        <label className="flex items-center gap-1 cursor-pointer select-none">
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
                            q.correct_answer === letter ? 'border-emerald-400 font-bold bg-emerald-50/40' : 'border-slate-200'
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
                Lưu & Phát Hành Quiz ({questions.length} câu)
              </button>
            </div>
          </form>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: FILE IMPORT (CSV, EXCEL, JSON, TXT) */}
        {/* ========================================================================= */}
        {activeTab === 'import' && (
          <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
            {/* Common info input */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Tiêu đề bài kiểm tra *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Kiểm Tra Trắc Nghiệm - Nhập Từ File"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Thời gian làm bài (phút)</label>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={timeLimit}
                    onChange={e => setTimeLimit(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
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
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
              </div>

              {/* Quiz Type Selector */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Phân loại bài kiểm tra & Trọng số tính điểm *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setQuizType('PRACTICE')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      quizType === 'PRACTICE'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20 font-bold'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-semibold'
                    }`}
                  >
                    <div className="text-xs">Ôn tập</div>
                    <div className="text-[10px] text-emerald-600 font-bold">0% Điểm</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizType('REGULAR')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      quizType === 'REGULAR'
                        ? 'border-blue-500 bg-blue-50 text-blue-900 ring-2 ring-blue-500/20 font-bold'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-semibold'
                    }`}
                  >
                    <div className="text-xs">Thường kỳ</div>
                    <div className="text-[10px] text-blue-600 font-bold">20% Điểm</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizType('MIDTERM')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      quizType === 'MIDTERM'
                        ? 'border-purple-500 bg-purple-50 text-purple-900 ring-2 ring-purple-500/20 font-bold'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-semibold'
                    }`}
                  >
                    <div className="text-xs">Giữa kỳ</div>
                    <div className="text-[10px] text-purple-600 font-bold">30% Điểm</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizType('FINAL')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      quizType === 'FINAL'
                        ? 'border-rose-500 bg-rose-50 text-rose-900 ring-2 ring-rose-500/20 font-bold'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-semibold'
                    }`}
                  >
                    <div className="text-xs">Cuối kỳ</div>
                    <div className="text-[10px] text-rose-600 font-bold">50% Điểm</div>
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
                </div>
              </div>

              {/* Toggles */}
              <div className="pt-3 border-t border-slate-200/70 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shuffle className="w-4 h-4 text-indigo-600" />
                  <span className="font-bold text-slate-800 text-xs">Tráo đổi đáp án (Shuffle)</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shuffleOptions}
                    onChange={e => setShuffleOptions(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 shadow-inner"></div>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200/70 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-emerald-600" />
                  <div>
                    <span className="font-bold text-slate-800 text-xs block">Cho phép làm lại bài thi</span>
                    {allowRetake && (
                      <span className="text-[11px] text-slate-500 block">
                        {maxAttempts === 0 ? 'Không giới hạn số lần' : `Tối đa ${maxAttempts} lần`}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {allowRetake && (
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={maxAttempts}
                      onChange={e => setMaxAttempts(Number(e.target.value))}
                      placeholder="Số lần"
                      className="w-20 px-2 py-1 rounded-lg border border-slate-200 bg-white font-bold text-xs"
                    />
                  )}
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowRetake}
                      onChange={e => setAllowRetake(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600 shadow-inner"></div>
                  </label>
                </div>
              </div>
            </div>

            {/* Template Download Banner */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-brand-500/10 border border-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-emerald-900 text-xs flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  Mẫu định dạng chuẩn (CSV & JSON)
                </h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Tải mẫu đề về máy, điền câu hỏi và 4 đáp án (A, B, C, D) rồi tải lên hệ thống.
                </p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleDownloadCsvTemplate}
                  className="flex-1 sm:flex-initial px-3 py-1.5 bg-white text-emerald-700 border border-emerald-300 hover:bg-emerald-50 font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Tải mẫu CSV (Excel)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJsonTemplate}
                  className="flex-1 sm:flex-initial px-3 py-1.5 bg-white text-brand-700 border border-brand-300 hover:bg-brand-50 font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Tải mẫu JSON
                </button>
              </div>
            </div>

            {/* Upload Area */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleQuizFileDragOver}
                onDragEnter={handleQuizFileDragOver}
                onDragLeave={handleQuizFileDragLeave}
                onDrop={handleQuizFileDrop}
                className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all space-y-2 ${
                  isQuizFileDragging
                    ? 'border-emerald-600 bg-emerald-50 scale-[1.01] ring-4 ring-emerald-500/15'
                    : 'border-slate-300 hover:border-emerald-500 bg-slate-50/50 hover:bg-emerald-50/30'
                }`}
              >
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto border transition-colors ${
                  isQuizFileDragging ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-600 border-emerald-200'
                }`}>
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-bold text-slate-800 text-xs">
                    {isQuizFileDragging ? 'Thả file câu hỏi vào đây ngay...' : 'Bấm để chọn tệp CSV, Excel (CSV) hoặc JSON từ máy tính'}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Hỗ trợ kéo thả định dạng .csv, .json, .txt (Tự động nhận diện cột và đáp án)
                  </p>
                </div>
              </div>
            </div>

            {/* Import Error Message */}
            {importError && (
              <div className="p-3 bg-rose-50 text-rose-700 rounded-2xl border border-rose-200 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {importError}
              </div>
            )}

            {/* Import Success Notification */}
            {importStatus && (
              <div className="p-3.5 bg-emerald-50 text-emerald-800 rounded-2xl border border-emerald-200 text-xs font-semibold flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{importStatus}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('manual')}
                  className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[11px] font-bold hover:bg-emerald-700 flex items-center gap-1 transition-colors"
                >
                  Xem & Chỉnh sửa <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Parsed Preview Table / Cards */}
            {parsedPreviewQuestions.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-slate-900 text-sm">
                    Xem Trước Danh Sách Câu Hỏi Đã Import ({parsedPreviewQuestions.length})
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Bạn có thể chỉnh sửa chi tiết ở tab "Soạn Đề Thủ Công"
                  </span>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-2.5 pr-1">
                  {parsedPreviewQuestions.map((q, idx) => (
                    <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-slate-800 text-xs">
                          {idx + 1}. {q.content}
                        </p>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-mono font-bold text-[10px] shrink-0">
                          Đáp án đúng: {q.correct_answer}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                        {['A', 'B', 'C', 'D'].map((letter, optIdx) => (
                          <div
                            key={letter}
                            className={`p-1.5 rounded-lg border ${
                              q.correct_answer === letter
                                ? 'bg-emerald-50 border-emerald-300 font-bold text-emerald-800'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <span className="font-black mr-1">{letter}.</span>
                            {q.options[optIdx] || '(Trống)'}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Submit Action */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveTab('manual')}
                className="text-brand-600 hover:text-brand-700 font-bold text-xs flex items-center gap-1"
              >
                Chuyển sang chế độ chỉnh sửa thủ công
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSubmitQuiz}
                  disabled={saving || questions.length === 0}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-md shadow-emerald-500/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Lưu & Phát Hành Quiz ({questions.length} câu)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: AI QUIZ GENERATOR STUDIO PREVIEW */}
        {/* ========================================================================= */}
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-medium bg-white"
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
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-bold bg-white"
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
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-bold bg-white"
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 leading-relaxed text-slate-600 bg-white"
                />
              </div>
            </div>

            {/* Notice Footer */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Giao diện thử nghiệm trước • Chức năng AI RAG kích hoạt ở Tuần 9
              </span>
              <button
                type="button"
                onClick={() => showAlert('Giao diện sinh đề bằng AI đang trong chế độ thử nghiệm UI (Preview). Module AI RAG sẽ chính thức kết nối theo kế hoạch ở Tuần 9-11.', 'info')}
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
