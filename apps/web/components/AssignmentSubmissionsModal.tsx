'use client';

import React, { useState, useEffect } from 'react';
import { safeHref } from '../lib/safe-href';
import { 
  X, 
  FileCheck, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  ExternalLink, 
  Award, 
  Save, 
  Loader2, 
  Search,
  FileText
} from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { useModal } from '../lib/modal-context';
import { downloadAttachmentApi, fetchApi } from '../lib/api';
import { submissionTimeline } from '../lib/course-structure';
import SubmissionTimelineInfo from './course/SubmissionTimelineInfo';
import { useEscapeClose } from './ui/Overlay';

interface StudentSubmission {
  student: {
    id: string;
    student_code: string | null;
    full_name: string;
    email: string;
    avatar_url: string | null;
  };
  has_submitted: boolean;
  submission: {
    id: string;
    content: string | null;
    file_url: string | null;
    submitted_at: string;
    first_submitted_at?: string | null;
    last_edited_at?: string | null;
    edit_count?: number | null;
    graded_at?: string | null;
    score: number | null;
    feedback: string | null;
    status: string;
  } | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  assignment: any;
  onGraded?: () => void;
}

export default function AssignmentSubmissionsModal({
  isOpen,
  onClose,
  assignment,
  onGraded
}: Props) {
  // Esc để đóng (như mọi hộp thoại khác).
  useEscapeClose(true, onClose);
  const { token } = useAuth();
  const { showAlert } = useModal();
  const [submissions, setSubmissions] = useState<StudentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'submitted' | 'graded' | 'pending' | 'edited'>('all');

  // Grading states per student: studentId -> { score, feedback, saving }
  const [gradingState, setGradingState] = useState<Record<string, { score: string; feedback: string; saving: boolean }>>({});
  // Lỗi nhập điểm theo từng sinh viên, hiện ngay dưới ô điểm.
  const [gradeErrors, setGradeErrors] = useState<Record<string, string>>({});
  const [gradeSuccessMsg, setGradeSuccessMsg] = useState<string | null>(null);

  const fetchSubmissions = async () => {
    if (!token || !assignment?.id) return;
    setLoading(true);
    try {
      const data = await fetchApi(`/assignments/${assignment.id}/submissions`);
      if (data.success && data.data) {
        setSubmissions(data.data.submissions || []);
        
        // Populate initial grade inputs
        const initialStates: Record<string, { score: string; feedback: string; saving: boolean }> = {};
        for (const sub of data.data.submissions || []) {
          initialStates[sub.student.id] = {
            score: sub.submission?.score !== null && sub.submission?.score !== undefined ? String(sub.submission.score) : '',
            feedback: sub.submission?.feedback || '',
            saving: false
          };
        }
        setGradingState(initialStates);
      }
    } catch (err) {
      console.error('Error fetching submissions', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && assignment?.id) {
      fetchSubmissions();
    }
  }, [isOpen, assignment?.id]);

  if (!isOpen || !assignment) return null;

  const handleScoreChange = (studentId: string, val: string) => {
    setGradingState(prev => {
      const existing = prev[studentId] || { score: '', feedback: '', saving: false };
      return {
        ...prev,
        [studentId]: {
          ...existing,
          score: val
        }
      };
    });
  };

  const handleFeedbackChange = (studentId: string, val: string) => {
    setGradingState(prev => {
      const existing = prev[studentId] || { score: '', feedback: '', saving: false };
      return {
        ...prev,
        [studentId]: {
          ...existing,
          feedback: val
        }
      };
    });
  };

  const handleSaveGrade = async (studentId: string) => {
    if (!token) return;
    const current = gradingState[studentId] || { score: '', feedback: '', saving: false };
    const rawScore = String(current.score ?? '').trim().replace(',', '.');
    if (rawScore === '') {
      setGradeErrors((prev) => ({ ...prev, [studentId]: 'Nhập điểm trước khi lưu.' }));
      return;
    }

    const numScore = parseFloat(rawScore);
    if (isNaN(numScore) || numScore < 0 || numScore > assignment.max_score) {
      setGradeErrors((prev) => ({ ...prev, [studentId]: `Điểm phải từ 0 đến ${assignment.max_score}.` }));
      return;
    }
    setGradeErrors((prev) => {
      const { [studentId]: _removed, ...rest } = prev;
      return rest;
    });

    setGradingState(prev => ({
      ...prev,
      [studentId]: { ...(prev[studentId] || { score: rawScore, feedback: '', saving: false }), saving: true }
    }));

    try {
      const data = await fetchApi(`/assignments/${assignment.id}/grade`, {
        method: 'POST',
        body: JSON.stringify({
          student_id: studentId,
          score: numScore,
          feedback: (current.feedback || '').trim() || undefined
        })
      });

      if (data.success) {
        setGradeSuccessMsg(`Đã cập nhật điểm thành công cho sinh viên.`);
        setTimeout(() => setGradeSuccessMsg(null), 3000);
        
        // Update local submission score
        setSubmissions(prev =>
          prev.map(s => {
            if (s.student.id === studentId) {
              return {
                ...s,
                submission: s.submission
                  ? { ...s.submission, score: numScore, feedback: current.feedback, status: 'GRADED', graded_at: new Date().toISOString() }
                  : {
                      id: 'new',
                      content: null,
                      file_url: null,
                      submitted_at: new Date().toISOString(),
                      score: numScore,
                      feedback: current.feedback,
                      status: 'GRADED'
                    }
              };
            }
            return s;
          })
        );

        if (onGraded) onGraded();
      } else {
        showAlert(data.message || 'Lỗi khi lưu điểm', 'error');
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi mạng khi lưu điểm', 'error');
    } finally {
      setGradingState(prev => ({
        ...prev,
        [studentId]: { ...prev[studentId], saving: false }
      }));
    }
  };

  const totalEnrolled = submissions.length;
  const submittedCount = submissions.filter(s => s.has_submitted).length;
  const gradedCount = submissions.filter(s => s.submission?.score !== null && s.submission?.score !== undefined).length;
  const pendingCount = submittedCount - gradedCount;
  const editedCount = submissions.filter(s => (s.submission?.edit_count || 0) > 0).length;

  const filteredList = submissions.filter(item => {
    const matchQuery =
      item.student.full_name.toLowerCase().includes(search.toLowerCase()) ||
      (item.student.student_code && item.student.student_code.toLowerCase().includes(search.toLowerCase())) ||
      item.student.email.toLowerCase().includes(search.toLowerCase());

    if (!matchQuery) return false;

    if (filter === 'submitted') return item.has_submitted;
    if (filter === 'graded') return item.submission?.score !== null && item.submission?.score !== undefined;
    if (filter === 'pending') return item.has_submitted && (item.submission?.score === null || item.submission?.score === undefined);
    if (filter === 'edited') return (item.submission?.edit_count || 0) > 0;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-pop duration-150">
        
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-slate-50 to-slate-100/70 border-b border-slate-200 flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-brand-50 text-brand-700 border border-brand-200">
                Thang {assignment.max_score} điểm
              </span>
              <span className="text-xs text-slate-500 font-medium">
                Hạn nộp: {new Date(assignment.due_date).toLocaleString('vi-VN')}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Quản Lý Bài Nộp & Chấm Điểm: {assignment.title}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50/70 border-b border-slate-200 text-xs">
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
            <p className="text-slate-500 font-medium">Tổng sĩ số lớp</p>
            <p className="text-base font-bold text-slate-900 mt-0.5">{totalEnrolled} học viên</p>
          </div>
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
            <p className="text-slate-500 font-medium">Đã nộp bài</p>
            <p className="text-base font-bold text-blue-600 mt-0.5">{submittedCount} bài</p>
          </div>
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
            <p className="text-slate-500 font-medium">Đã chấm điểm</p>
            <p className="text-base font-bold text-emerald-600 mt-0.5">{gradedCount} bài</p>
          </div>
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs">
            <p className="text-slate-500 font-medium">Chờ chấm điểm</p>
            <p className="text-base font-bold text-amber-600 mt-0.5">{pendingCount} bài</p>
          </div>
        </div>

        {/* Filters and Search Bar */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Tìm theo tên học viên, MSSV hoặc email..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                filter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Tất cả ({totalEnrolled})
            </button>
            <button
              onClick={() => setFilter('pending')}
              className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                filter === 'pending' ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
              }`}
            >
              Cần chấm ({pendingCount})
            </button>
            <button
              onClick={() => setFilter('graded')}
              className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                filter === 'graded' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              Đã chấm ({gradedCount})
            </button>
            <button
              onClick={() => setFilter('edited')}
              className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                filter === 'edited' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
              title="Sinh viên đã sửa bài sau lần nộp đầu tiên"
            >
              Đã sửa sau khi nộp ({editedCount})
            </button>
          </div>
        </div>

        {/* Success alert message */}
        {gradeSuccessMsg && (
          <div className="mx-4 mt-3 p-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{gradeSuccessMsg}</span>
          </div>
        )}

        {/* Submissions List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 divide-y divide-slate-100">
          {loading ? (
            <div className="py-20 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Đang tải danh sách bài nộp...
            </div>
          ) : filteredList.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-xs">
              Không tìm thấy học viên nào phù hợp với bộ lọc.
            </div>
          ) : (
            filteredList.map(item => {
              const sub = item.submission;
              const isSubmitted = item.has_submitted && !!sub;
              const isGraded = sub && sub.score !== null && sub.score !== undefined;
              const timeline = submissionTimeline(sub, assignment.due_date);
              const state = gradingState[item.student.id] || { score: '', feedback: '', saving: false };

              return (
                <div key={item.student.id} className="pt-4 first:pt-0 space-y-3">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={item.student.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.student.full_name)}`}
                        alt={item.student.full_name}
                        className="w-10 h-10 rounded-xl object-cover ring-2 ring-slate-100 shrink-0"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{item.student.full_name}</span>
                          {item.student.student_code && (
                            <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-slate-100 text-slate-700">
                              {item.student.student_code}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">{item.student.email}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {timeline.editCount > 0 && (
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          Đã sửa {timeline.editCount} lần
                        </span>
                      )}
                      {isGraded ? (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                          <Award className="w-3.5 h-3.5" />
                          Đã chấm: {sub.score}/{assignment.max_score} điểm
                        </span>
                      ) : isSubmitted ? (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Chờ chấm điểm
                        </span>
                      ) : (
                        <span className="px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
                          Chưa nộp bài
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Submission Content Box */}
                  {isSubmitted && (
                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 text-xs space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
                        <SubmissionTimelineInfo submission={sub} dueDate={assignment.due_date} showGradingWarning />
                        {sub.file_url && (() => {
                          const fileName = (() => {
                            try {
                              const base = new URL(sub.file_url).pathname.split('/').pop() || '';
                              return decodeURIComponent(base);
                            } catch {
                              return 'Mở tệp đính kèm bài làm';
                            }
                          })();

                          return (
                            <div className="flex items-center gap-2">
                              <a
                                href={safeHref(sub.file_url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-brand-600 font-bold hover:underline inline-flex items-center gap-1 max-w-[220px] truncate"
                                title={fileName}
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{fileName || 'Mở tệp đính kèm'}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              <button
                                type="button"
                                onClick={() => downloadAttachmentApi(sub.file_url!, fileName).catch((error) => showAlert(error instanceof Error ? error.message : 'Không tải được tệp.', 'error'))}
                                className="text-slate-600 hover:text-slate-900 bg-slate-200/80 hover:bg-slate-300/80 px-2 py-0.5 rounded text-xs font-semibold transition-colors shrink-0"
                                title={`Tải xuống ${fileName}`}
                              >
                                Tải về
                              </button>
                            </div>
                          );
                        })()}
                      </div>

                      {sub.content && (
                        <div className="text-slate-700 bg-white p-3 rounded-xl border border-slate-100 whitespace-pre-line leading-relaxed">
                          {sub.content}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Instructor Grading Input Row */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                    <div className="w-full sm:w-32">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max={assignment.max_score}
                        placeholder={`Điểm (0-${assignment.max_score})`}
                        value={state.score}
                        onChange={e => {
                          handleScoreChange(item.student.id, e.target.value);
                          if (gradeErrors[item.student.id]) setGradeErrors((prev) => ({ ...prev, [item.student.id]: '' }));
                        }}
                        aria-invalid={gradeErrors[item.student.id] ? true : undefined}
                        aria-label={`Điểm của ${item.student.full_name}`}
                        className={`w-full px-3 py-2 text-xs font-bold bg-white border rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${gradeErrors[item.student.id] ? 'border-rose-300' : 'border-slate-200'}`}
                      />
                      {gradeErrors[item.student.id] && (
                        <p role="alert" className="mt-1 text-[11px] font-semibold text-rose-600">{gradeErrors[item.student.id]}</p>
                      )}
                    </div>

                    <div className="flex-1">
                      <input
                        type="text"
                        placeholder="Nhận xét bài làm cho sinh viên (tùy chọn)..."
                        value={state.feedback}
                        onChange={e => handleFeedbackChange(item.student.id, e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSaveGrade(item.student.id)}
                      disabled={state.saving}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
                    >
                      {state.saving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Lưu Điểm
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-sm"
          >
            Hoàn tất & Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
