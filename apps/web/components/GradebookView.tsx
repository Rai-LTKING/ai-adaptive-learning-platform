'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { fromLocalInput, toLocalInput } from '../lib/datetime';
import Link from 'next/link';
import { fetchApi } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { useModal } from '../lib/modal-context';
import GradeImportModal from './GradeImportModal';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Plus,
  X,
  AlertCircle,
  Search,
  Edit3,
  TrendingUp,
  FileSpreadsheet,
  HelpCircle,
  FileText,
  Percent,
  Pencil,
  Trash2,
  Sheet,
  MessageSquare,
} from 'lucide-react';
import { Card, Chip, EmptyState, Popover, ProgressRing, WeightBar, WeightChip } from './ui';

interface AssessmentItem {
  id: string;
  title: string;
  type: string;
  max_score: number;
  weight: number;
  due_date?: string | null;
  assignment_id?: string | null;
  quiz_id?: string | null;
}

interface StudentGradeDetail {
  assessment_id: string;
  assessment_title: string;
  type: string;
  weight: number;
  max_score: number;
  score: number | null;
  score_on_10: number | null;
  feedback?: string | null;
  graded_at?: string | null;
  due_date?: string | null;
  status: string;
}

interface InstructorStudentRow {
  student_id: string;
  student_code?: string;
  full_name: string;
  email?: string;
  avatar_url?: string;
  grades: Record<string, { score: number | null; feedback?: string | null; max_score: number }>;
  final_score: number | null;
  isPendingFinal?: boolean;
}

interface GradebookViewProps {
  courseId: string;
  courseTitle?: string;
}

export default function GradebookView({ courseId, courseTitle }: GradebookViewProps) {
  const { user } = useAuth();
  const { showAlert, showConfirm } = useModal();
  const isInstructorOrAdmin = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN';

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Add Assessment Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState('ASSIGNMENT');
  const [newWeight, setNewWeight] = useState(10);
  const [newMaxScore, setNewMaxScore] = useState(10);
  const [newDueDate, setNewDueDate] = useState('');
  const [addingAssessment, setAddingAssessment] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Edit Assessment Modal
  const [editingAssessment, setEditingAssessment] = useState<AssessmentItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState('ASSIGNMENT');
  const [editWeight, setEditWeight] = useState(10);
  const [editMaxScore, setEditMaxScore] = useState(10);
  const [editDueDate, setEditDueDate] = useState('');
  const [savingAssessment, setSavingAssessment] = useState(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  // Grade Entry Modal
  const [showGradeModal, setShowGradeModal] = useState(false);
  const [gradeTargetStudent, setGradeTargetStudent] = useState<{ id: string; name: string; code?: string } | null>(null);
  const [gradeTargetAssessment, setGradeTargetAssessment] = useState<AssessmentItem | null>(null);
  const [inputScore, setInputScore] = useState<number | string>('');
  const [inputFeedback, setInputFeedback] = useState<string>('');
  const [savingGrade, setSavingGrade] = useState(false);

  // Excel Import Modal
  const [showImportModal, setShowImportModal] = useState(false);

  const loadGradebook = async () => {
    setLoading(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/grades/gradebook`);
      if (res.success && res.data) {
        setData(res.data);
      }
    } catch (err) {
      console.error('Lỗi khi tải bảng điểm:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (courseId) loadGradebook();
  }, [courseId]);

  // Handle Add Assessment
  const handleAddAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!newTitle.trim()) {
      setModalError('Vui lòng nhập tên cột điểm.');
      return;
    }

    setAddingAssessment(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/grades/assessments`, {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          type: newType,
          weight: Number(newWeight),
          max_score: Number(newMaxScore),
          due_date: newDueDate ? new Date(newDueDate).toISOString() : undefined,
        }),
      });

      if (res.success) {
        setShowAddModal(false);
        setNewTitle('');
        setNewWeight(10);
        setNewMaxScore(10);
        setNewDueDate('');
        showAlert('Tạo cột điểm mới thành công!', 'success');
        loadGradebook();
      } else {
        setModalError(res.message || 'Lỗi khi thêm cột điểm.');
      }
    } catch (err: any) {
      setModalError(err.message || 'Lỗi khi thêm cột điểm.');
    } finally {
      setAddingAssessment(false);
    }
  };

  // Handle Edit Assessment
  const handleOpenEditAssessment = (a: AssessmentItem) => {
    setEditingAssessment(a);
    setEditTitle(a.title);
    setEditType(a.type || 'ASSIGNMENT');
    setEditWeight(a.weight ?? 10);
    setEditMaxScore(a.max_score ?? 10);
    setEditDueDate(toLocalInput(a.due_date));
    setEditModalError(null);
  };

  const handleSaveEditAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAssessment) return;
    setEditModalError(null);

    if (!editTitle.trim()) {
      setEditModalError('Vui lòng nhập tên cột điểm.');
      return;
    }

    setSavingAssessment(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/grades/assessments/${editingAssessment.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editTitle.trim(),
          type: editType,
          weight: Number(editWeight),
          max_score: Number(editMaxScore),
          due_date: fromLocalInput(editDueDate),
        }),
      });

      if (res.success) {
        setEditingAssessment(null);
        showAlert('Cập nhật thông tin cột điểm thành công!', 'success');
        loadGradebook();
      } else {
        setEditModalError(res.message || 'Lỗi khi cập nhật cột điểm.');
      }
    } catch (err: any) {
      setEditModalError(err.message || 'Lỗi khi cập nhật cột điểm.');
    } finally {
      setSavingAssessment(false);
    }
  };

  // Handle Delete Assessment
  const handleDeleteAssessment = async (a: AssessmentItem) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa cột điểm',
      message: `Bạn có chắc chắn muốn xóa cột điểm "${a.title}"? Toàn bộ điểm số đã chấm của học viên ở cột này sẽ bị xóa theo và không thể phục hồi!`,
      type: 'danger',
      confirmText: 'Xóa Cột Điểm',
    });

    if (!confirmed) return;

    try {
      const res = await fetchApi(`/courses/${courseId}/grades/assessments/${a.id}`, {
        method: 'DELETE',
      });

      if (res.success) {
        showAlert(`Đã xóa cột điểm "${a.title}" thành công!`, 'success');
        loadGradebook();
      } else {
        showAlert(res.message || 'Lỗi khi xóa cột điểm.', 'error');
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi xóa cột điểm.', 'error');
    }
  };

  // Handle Save Grade
  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeTargetStudent || !gradeTargetAssessment) return;

    setSavingGrade(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/grades/entry`, {
        method: 'POST',
        body: JSON.stringify({
          student_id: gradeTargetStudent.id,
          assessment_id: gradeTargetAssessment.id,
          score: Number(inputScore),
          feedback: inputFeedback.trim() || undefined,
        }),
      });

      if (res.success) {
        setShowGradeModal(false);
        setGradeTargetStudent(null);
        setGradeTargetAssessment(null);
        setInputScore('');
        setInputFeedback('');
        loadGradebook();
        showAlert('Đã cập nhật điểm thành công!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Không thể cập nhật điểm.', 'error');
    } finally {
      setSavingGrade(false);
    }
  };

  // Quick helper for Letter Grade and classification
  const getLetterGrade = (score: number | null) => {
    if (score === null || score === undefined) return { letter: '--', text: 'Chưa có', color: 'text-slate-500' };
    if (score >= 8.5) return { letter: 'A', text: 'Xuất sắc / Giỏi', color: 'text-emerald-600 bg-emerald-50 border-emerald-200' };
    if (score >= 7.0) return { letter: 'B', text: 'Khá', color: 'text-blue-600 bg-blue-50 border-blue-200' };
    if (score >= 5.5) return { letter: 'C', text: 'Trung bình', color: 'text-amber-600 bg-amber-50 border-amber-200' };
    if (score >= 4.0) return { letter: 'D', text: 'Đạt', color: 'text-orange-600 bg-orange-50 border-orange-200' };
    return { letter: 'F', text: 'Không đạt', color: 'text-rose-600 bg-rose-50 border-rose-200' };
  };

  // Filter students for instructor table
  const filteredStudents = useMemo(() => {
    if (!data?.students) return [];
    if (!searchQuery.trim()) return data.students as InstructorStudentRow[];
    const q = searchQuery.toLowerCase();
    return (data.students as InstructorStudentRow[]).filter(
      (s) =>
        s.full_name?.toLowerCase().includes(q) ||
        s.student_code?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q)
    );
  }, [data?.students, searchQuery]);

  // Overall statistics for instructor
  const stats = useMemo(() => {
    if (!data?.students || data.students.length === 0) return null;
    const students = data.students as InstructorStudentRow[];
    const scores = students.map((s) => s.final_score).filter((sc): sc is number => sc !== null);
    const avg = scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)) : 0;
    const highest = scores.length ? Math.max(...scores) : 0;
    const lowest = scores.length ? Math.min(...scores) : 0;
    const passCount = scores.filter((sc) => sc >= 5.0).length;
    const passRate = scores.length ? Math.round((passCount / scores.length) * 100) : 0;
    return { avg, highest, lowest, passRate, totalGraded: scores.length, totalStudents: students.length };
  }, [data?.students]);

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center text-slate-500 gap-3">
        <div className="w-9 h-9 border-3 border-brand-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold"></p>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: STUDENT MY GRADES VIEW
  // Strictly shown for all Students and non-instructors
  // =========================================================================
  if (!isInstructorOrAdmin || user?.role === 'STUDENT' || data?.view_mode === 'STUDENT') {
    const studentGrades = (data?.assessments || []) as StudentGradeDetail[];
    const finalScore = data?.final_score !== undefined ? data?.final_score : (data?.finalScore !== undefined ? data?.finalScore : null);
    const gradeInfo = getLetterGrade(finalScore);

    const courseName = data?.course_title || data?.course?.title || courseTitle || 'Học phần';
    const letterTone = finalScore === null ? 'neutral' : finalScore >= 7 ? 'success' : finalScore >= 4 ? 'warning' : 'danger';

    return (
      <div className="space-y-5">
        <Card className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <ProgressRing value={finalScore === null ? 0 : finalScore * 10} size={88} stroke={8} tone={letterTone} label="Điểm tổng kết">
            <span className="text-xl font-bold text-slate-900">{finalScore === null ? '—' : finalScore.toFixed(2)}</span>
          </ProgressRing>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-xs font-semibold text-slate-500">Điểm tổng kết · {courseName}</p>
            <div className="flex flex-wrap items-center gap-2">
              {finalScore !== null ? (
                <Chip tone={letterTone}>{gradeInfo.letter} · {gradeInfo.text}</Chip>
              ) : data?.isPendingFinal ? (
                <Chip tone="warning">Chờ điểm cuối kỳ</Chip>
              ) : (
                <Chip tone="neutral">Chưa đủ điểm</Chip>
              )}
            </div>
            <WeightBar scores={{ REGULAR: data?.regularAvg ?? null, MIDTERM: data?.midtermScore ?? null, FINAL: data?.finalExamScore ?? null }} />
          </div>
        </Card>

        <Card padded={false} className="overflow-hidden">
          {studentGrades.length === 0 ? (
            <EmptyState icon={FileSpreadsheet} title="Chưa có cột điểm" compact />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Cột điểm</th>
                    <th className="px-4 py-3 text-right">Điểm</th>
                    <th className="w-12 px-4 py-3"><span className="sr-only">Nhận xét</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentGrades.map((g) => {
                    const isGraded = g.score !== null;
                    const hidden = g.status === 'HIDDEN';
                    const on10 = g.score_on_10 ?? 0;
                    return (
                      <tr key={g.assessment_id}>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">{g.assessment_title}</span>
                            <WeightChip type={g.type} weight={g.weight} />
                          </div>
                          {g.due_date ? <span className="mt-0.5 block text-xs text-slate-500">Hạn {new Date(g.due_date).toLocaleDateString('vi-VN')}</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {hidden ? (
                            <Chip tone="warning">Chưa công bố</Chip>
                          ) : isGraded ? (
                            <span className={`font-bold ${on10 >= 8.5 ? 'text-emerald-700' : on10 >= 5 ? 'text-slate-900' : 'text-rose-700'}`}>
                              {g.score}
                              <span className="font-normal text-slate-500">/{g.max_score}</span>
                              {g.max_score !== 10 && g.score_on_10 !== null ? <span className="ml-1.5 text-xs font-semibold text-slate-500">({g.score_on_10.toFixed(2)})</span> : null}
                            </span>
                          ) : (
                            <Chip tone="neutral" icon={Clock}>Chờ chấm</Chip>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {g.feedback ? (
                            <Popover
                              label="Nhận xét của giảng viên"
                              align="end"
                              trigger={({ open, toggle, id }) => (
                                <button type="button" onClick={toggle} aria-expanded={open} aria-controls={id} aria-label="Xem nhận xét" title="Nhận xét" className="inline-grid h-8 w-8 place-items-center rounded-control text-brand-600 hover:bg-brand-50">
                                  <MessageSquare className="h-4 w-4" aria-hidden />
                                </button>
                              )}
                            >
                              <span className="block whitespace-pre-line text-sm text-slate-700">{g.feedback}</span>
                            </Popover>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: INSTRUCTOR / ADMIN GRADEBOOK MATRIX
  // =========================================================================
  if (!isInstructorOrAdmin) {
    return null;
  }

  const assessments = (data?.assessments || []) as AssessmentItem[];

  return (
    <div className="space-y-6">
      {/* Top Toolbar & Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Quick KPI stats */}
        {stats && (
          <>
            <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-500">Điểm Trung Bình Lớp</p>
                <h3 className="text-2xl font-bold text-brand-600 mt-1">{stats.avg} / 10</h3>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
                <TrendingUp className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-500">Tỉ lệ đạt (≥ 5)</p>
                <h3 className="text-2xl font-bold text-emerald-600 mt-1">{stats.passRate}%</h3>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-500">Cao Nhất / Thấp Nhất</p>
                <h3 className="text-2xl font-bold text-indigo-600 mt-1">
                  {stats.highest} / {stats.lowest}
                </h3>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Award className="w-6 h-6" />
              </div>
            </div>
          </>
        )}

        {/* Action card: Add Assessment column */}
        <div className="bg-gradient-to-br from-brand-600 to-indigo-700 p-5 rounded-3xl text-white shadow-lg shadow-brand-500/20 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-bold">Cột Điểm Đánh Giá</h4>
            <p className="text-xs text-indigo-100 mt-0.5">{assessments.length} cột</p>
          </div>
          <button
            onClick={() => {
              setShowAddModal(true);
              setModalError(null);
            }}
            className="px-4 py-2.5 bg-white text-brand-700 hover:bg-brand-50 text-xs font-bold rounded-2xl shadow-sm transition-all flex items-center gap-1.5 flex-shrink-0"
          >
            <Plus className="w-4 h-4" />
            Thêm Cột Điểm
          </button>
        </div>
      </div>

      {/* Gradebook Matrix Card */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        {/* Table Header Controls */}
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-brand-600" />
              Ma Trận Sổ Điểm Học Viên (Gradebook Matrix)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Nhấp vào ô điểm để nhập từng điểm, hoặc dán cả bảng điểm từ Excel để nhập hàng loạt.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Sheet className="w-4 h-4" />
              Nhập từ Excel
            </button>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tìm theo Tên hoặc MSSV..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>
          </div>
        </div>

        {/* Matrix Table - Horizontal scrollable with Frozen Student Column (Excel style) */}
        <div className="w-full overflow-x-auto relative">
          <table className="w-full text-left text-xs min-w-[1000px] border-separate border-spacing-0">
            <thead className="bg-slate-50 text-slate-700 font-bold text-xs">
              <tr>
                {/* Frozen Student Info Header */}
                <th className="sticky left-0 z-30 py-3.5 px-4 min-w-[230px] max-w-[270px] bg-slate-100 text-slate-800 font-bold border-b border-r border-slate-200 shadow-[4px_0_12px_-2px_rgba(0,0,0,0.08)] whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span>Học Viên</span>
                    <span className="text-xs font-normal text-slate-500 normal-case tracking-normal">
                      ({filteredStudents.length})
                    </span>
                  </div>
                </th>
                {assessments.map((a) => (
                  <th key={a.id} className="py-3.5 px-3 text-center min-w-[185px] max-w-[240px] border-b border-slate-200 group/col relative">
                    <div className="flex items-start justify-between gap-1 mb-1">
                      <div className="font-bold text-slate-900 text-xs line-clamp-2 leading-tight flex-1 text-center" title={a.title}>
                        {a.title}
                      </div>
                      {isInstructorOrAdmin && (
                        <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover/col:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleOpenEditAssessment(a)}
                            className="p-1 rounded-md text-slate-500 hover:text-brand-600 hover:bg-brand-50 transition-colors"
                            title={`Chỉnh sửa cột "${a.title}"`}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAssessment(a)}
                            className="p-1 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title={`Xóa cột "${a.title}"`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="text-xs font-bold mt-1 whitespace-nowrap inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-slate-200 shadow-2xs">
                      {a.type === 'PRACTICE' ? (
                        <span className="text-emerald-700">Ôn tập (0%)</span>
                      ) : a.type === 'MIDTERM' ? (
                        <span className="text-purple-700">Giữa kỳ (30%)</span>
                      ) : a.type === 'FINAL' ? (
                        <span className="text-rose-700">Cuối kỳ (50%)</span>
                      ) : (
                        <span className="text-blue-700">Thường kỳ (20%)</span>
                      )}
                      <span className="text-slate-500 font-normal">/{a.max_score}</span>
                    </div>
                  </th>
                ))}
                <th className="py-3.5 px-4 text-center min-w-[140px] bg-slate-100/80 border-b border-slate-200 whitespace-nowrap">
                  <div className="font-bold text-brand-700 text-xs">Tổng Kết</div>
                  <div className="text-xs text-slate-500 font-medium">Hệ 10.0</div>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={assessments.length + 2}
                    className="py-16 text-center text-slate-500 font-medium border-b border-slate-100"
                  >
                    Chưa có học viên nào trong danh sách.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st) => {
                  const finalInfo = getLetterGrade(st.final_score);

                  return (
                    <tr key={st.student_id} className="hover:bg-slate-50/80 transition-colors group">
                      {/* Frozen Student Info Column */}
                      <td className="sticky left-0 z-20 py-3 px-4 min-w-[230px] max-w-[270px] bg-white group-hover:bg-slate-50 border-b border-r border-slate-200 shadow-[4px_0_12px_-2px_rgba(0,0,0,0.08)] whitespace-nowrap transition-colors">
                        <div className="flex items-center gap-2.5">
                          <Link href={`/profile/${st.student_id}`} className="shrink-0">
                            <img
                              src={
                                st.avatar_url ||
                                `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                  st.full_name || 'SV'
                                )}&background=random`
                              }
                              alt={st.full_name}
                              className="w-8 h-8 rounded-xl object-cover ring-2 ring-slate-100 hover:ring-brand-500 transition-all"
                            />
                          </Link>
                          <div className="min-w-0">
                            <Link
                              href={`/profile/${st.student_id}`}
                              className="font-bold text-slate-900 text-xs truncate hover:text-brand-600 transition-colors block"
                              title={`Xem hồ sơ của ${st.full_name}`}
                            >
                              {st.full_name}
                            </Link>
                            <div className="text-xs text-slate-500 font-mono truncate">
                              {st.student_code ? `MSSV: ${st.student_code}` : st.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Assessment Grade Cells */}
                      {assessments.map((a) => {
                        const g = st.grades[a.id];
                        const hasScore = g && g.score !== null;

                        return (
                          <td key={a.id} className="py-3 px-3 text-center min-w-[185px] max-w-[240px] border-b border-slate-100">
                            <button
                              onClick={() => {
                                setGradeTargetStudent({ id: st.student_id, name: st.full_name, code: st.student_code });
                                setGradeTargetAssessment(a);
                                setInputScore(hasScore ? g.score! : '');
                                setInputFeedback(g?.feedback || '');
                                setShowGradeModal(true);
                              }}
                              className={`w-full py-1.5 px-2 rounded-lg text-xs font-bold transition-all border group flex items-center justify-center gap-1 cursor-pointer ${
                                hasScore
                                  ? 'bg-slate-50 hover:bg-brand-50 border-slate-200 hover:border-brand-300 text-slate-900 hover:text-brand-700'
                                  : 'bg-white hover:bg-slate-50 border-dashed border-slate-300 text-slate-500 hover:text-slate-600'
                              }`}
                              title={g?.feedback ? `Nhận xét: ${g.feedback}` : 'Bấm để nhập điểm'}
                            >
                              <span>{hasScore ? g.score : '--'}</span>
                              <Edit3 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-brand-600 transition-opacity shrink-0" />
                            </button>
                          </td>
                        );
                      })}

                      {/* Final Score Col */}
                      <td className="py-3 px-4 text-center min-w-[140px] bg-slate-50/70 border-b border-slate-100 whitespace-nowrap">
                        {st.final_score !== null ? (
                          <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 shadow-2xs">
                            <span className="text-xs font-bold text-slate-900">
                              {st.final_score.toFixed(2)}
                            </span>
                            <span
                              className={`text-xs font-bold px-1.5 py-0.2 rounded-md ${finalInfo.color}`}
                            >
                              {finalInfo.letter}
                            </span>
                          </div>
                        ) : st.isPendingFinal ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 whitespace-nowrap">
                            ⏳ Chờ cuối kỳ
                          </span>
                        ) : (
                          <span className="text-slate-500 font-medium text-xs">--</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 1. ADD ASSESSMENT MODAL */}
      {/* ========================================================================= */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Thêm Cột Điểm Đánh Giá</h3>
                  <p className="text-xs text-slate-500"></p>
                </div>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 bg-rose-50 text-rose-700 text-xs font-semibold rounded-2xl border border-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {modalError}
              </div>
            )}

            <form onSubmit={handleAddAssessment} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Tên đầu điểm *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Chuyên cần"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Hình thức đánh giá</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
                  >
                    <option value="ASSIGNMENT">Bài tập</option>
                    <option value="QUIZ">Quiz trắc nghiệm</option>
                    <option value="MIDTERM">Giữa kỳ</option>
                    <option value="FINAL">Cuối kỳ</option>
                    <option value="OTHER">Khác (Chuyên cần...)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Trọng số (%) *</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={newWeight}
                    onChange={(e) => setNewWeight(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Thang điểm tối đa</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={newMaxScore}
                    onChange={(e) => setNewMaxScore(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Hạn</label>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={addingAssessment}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50"
                >
                  {addingAssessment ? 'Đang tạo...' : 'Tạo Cột Điểm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. EDIT ASSESSMENT MODAL */}
      {/* ========================================================================= */}
      {editingAssessment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Chỉnh Sửa Cột Điểm</h3>
                  <p className="text-xs text-slate-500"></p>
                </div>
              </div>
              <button
                onClick={() => setEditingAssessment(null)}
                className="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editModalError && (
              <div className="p-3 bg-rose-50 text-rose-700 text-xs font-semibold rounded-2xl border border-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {editModalError}
              </div>
            )}

            <form onSubmit={handleSaveEditAssessment} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Tên cột điểm *</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Phân loại</label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
                  >
                    <option value="ASSIGNMENT">Bài tập thường kỳ</option>
                    <option value="QUIZ">Quiz trắc nghiệm</option>
                    <option value="MIDTERM">Giữa kỳ</option>
                    <option value="FINAL">Cuối kỳ</option>
                    <option value="PRACTICE">Ôn tập (0%)</option>
                    <option value="OTHER">Khác (Chuyên cần...)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Trọng số (%) *</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={editWeight}
                    onChange={(e) => setEditWeight(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Thang điểm tối đa</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={editMaxScore}
                    onChange={(e) => setEditMaxScore(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Hạn</label>
                  <input
                    type="datetime-local"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingAssessment(null)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={savingAssessment}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50"
                >
                  {savingAssessment ? 'Đang lưu...' : 'Lưu Thay Đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. EXCEL IMPORT MODAL */}
      {/* ========================================================================= */}
      {showImportModal && (
        <GradeImportModal
          courseId={courseId}
          courseTitle={courseTitle}
          assessments={assessments}
          students={(data?.students || []) as InstructorStudentRow[]}
          onClose={() => setShowImportModal(false)}
          onImported={loadGradebook}
        />
      )}

      {/* ========================================================================= */}
      {/* 4. GRADE ENTRY MODAL */}
      {/* ========================================================================= */}
      {showGradeModal && gradeTargetStudent && gradeTargetAssessment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Nhập & Chấm Điểm</h3>
                <p className="text-xs text-slate-500">
                  Học viên: <strong className="text-slate-800">{gradeTargetStudent.name}</strong>{' '}
                  {gradeTargetStudent.code && `(${gradeTargetStudent.code})`}
                </p>
              </div>
              <button
                onClick={() => setShowGradeModal(false)}
                className="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100 text-xs flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-700">{gradeTargetAssessment.title}</span>
                <span className="text-xs text-slate-500 block">
                  Trọng số: {gradeTargetAssessment.weight}%
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-700">
                Thang: {gradeTargetAssessment.max_score} điểm
              </span>
            </div>

            <form onSubmit={handleSaveGrade} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Điểm số (0 đến {gradeTargetAssessment.max_score}) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max={gradeTargetAssessment.max_score}
                  required
                  placeholder={`0 - ${gradeTargetAssessment.max_score}`}
                  value={inputScore}
                  onChange={(e) => setInputScore(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-base font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Lời nhận xét / Phản hồi cho học viên
                </label>
                <textarea
                  rows={3}
                  placeholder="Nhận xét"
                  value={inputFeedback}
                  onChange={(e) => setInputFeedback(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowGradeModal(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={savingGrade}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50"
                >
                  {savingGrade ? 'Đang lưu...' : 'Lưu Điểm Số'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
