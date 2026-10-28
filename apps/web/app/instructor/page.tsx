'use client';

import React, { useEffect, useState } from 'react';
import { COURSE_STATUS_META } from '@khoaluanlms/ui-semantics';
import { ActionMenu, Alert, Button, Disclosure, EmptyState, IconButton, InfoTip, Modal, PageHeader, ProgressBar, SegmentedBar, SkeletonList, StatChip, StatusBadge, Stepper, Switch, Tabs } from '../../components/ui';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { useModal } from '../../lib/modal-context';
import { fetchApi } from '../../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { qk, useCategories, useGradingQueue, useTeachingCourses } from '../../lib/queries';
import {
  LayoutDashboard,
  Plus,
  ClipboardCheck,
  BookOpen,
  Users,
  CheckCircle2,
  AlertCircle,
  FileText,
  Layers,
  ShieldCheck,
  Video,
  Clock,
  X,
  Upload,
  UserPlus,
  Trash2,
  Search,
  IdCard,
  Calendar as CalendarIcon,
  Lock,
  Globe,
  FileSpreadsheet,
  Download,
  UploadCloud,
  CheckCheck,
  Pencil,
  MoreHorizontal,
  PlayCircle,
} from 'lucide-react';
import MediaUploadInput from '../../components/MediaUploadInput';
import CalendarView from '../../components/CalendarView';
import LessonModal from '../../components/LessonModal';
import EditCourseModal from '../../components/EditCourseModal';
import InstructorQuickTools from '../../components/InstructorQuickTools';
import { parseStudentCodesFromCsv } from '../../lib/csv-parser';

interface EnrolledStudentItem {
  enrollmentId: string;
  enrolledAt: string;
  lastAccessedAt: string;
  progressPercentage: number;
  status: string;
  enrollmentSource: string;
  student: {
    id: string;
    student_code?: string;
    full_name: string;
    email?: string;
    phone?: string;
    avatar_url?: string;
  };
}

export default function InstructorDashboard() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const { showAlert, showConfirm } = useModal();

  const queryClient = useQueryClient();
  const isStaff = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN';
  const coursesQuery = useTeachingCourses<any>(isStaff ? user!.id : null);
  const categoriesQuery = useCategories<any>(isStaff);
  const gradingQueue = useGradingQueue(isStaff ? user!.id : null);
  const pendingGrading = gradingQueue.data ? gradingQueue.data.totals.assignments + gradingQueue.data.totals.quizzes : null;
  const courses = coursesQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const loading = coursesQuery.isPending && isStaff;
  const [currentTab, setCurrentTab] = useState<'courses' | 'calendar'>('courses');

  // Form states for Course creation
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newLevel, setNewLevel] = useState('BEGINNER');
  const [newDesc, setNewDesc] = useState('');
  const [newThumbnailUrl, setNewThumbnailUrl] = useState('');
  const [newIsPrivate, setNewIsPrivate] = useState(true);
  const [creating, setCreating] = useState(false);

  // Add Lesson states
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonVideo, setLessonVideo] = useState('');
  const [addingLesson, setAddingLesson] = useState(false);

  // Course Student Management states
  const [managingCourse, setManagingCourse] = useState<any | null>(null);
  const [editingCourse, setEditingCourse] = useState<any | null>(null);
  const [courseStudents, setCourseStudents] = useState<EnrolledStudentItem[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  // Add single student to course
  const [singleStudentCode, setSingleStudentCode] = useState('');
  const [addingSingleStudent, setAddingSingleStudent] = useState(false);
  const [studentActionMsg, setStudentActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Batch import students to course (CSV & Manual)
  const [showImportModal, setShowImportModal] = useState(false);
  const [importMode, setImportMode] = useState<'csv' | 'manual'>('csv');
  const [importStudentCodesText, setImportStudentCodesText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [parsedCsvCodes, setParsedCsvCodes] = useState<string[]>([]);
  const [detectedColumn, setDetectedColumn] = useState<string | null>(null);
  const [csvParseError, setCsvParseError] = useState<string | null>(null);
  const [importingStudents, setImportingStudents] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);

  // Danh sách khóa được giữ trong TanStack Query: thêm/sửa/xóa xong chỉ cần đánh dấu cũ để tải lại.
  const loadData = () => queryClient.invalidateQueries({ queryKey: qk.teachingCourses(user?.id ?? '') });

  useEffect(() => {
    if (!newCategory && categories.length > 0) setNewCategory(categories[0].id);
  }, [categories, newCategory]);

  useEffect(() => {
    if (!authLoading) {
      if (!user || (user.role !== 'INSTRUCTOR' && user.role !== 'ADMIN')) {
        router.push('/login');
        return;
      }
    }
  }, [user, authLoading, router]);

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);

    try {
      const res = await fetchApi('/courses', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          category_id: newCategory,
          level: newLevel,
          description: newDesc,
          thumbnail_url: newThumbnailUrl || undefined,
          status: 'PUBLISHED',
          is_private: newIsPrivate,
        }),
      });

      if (res.success) {
        setShowCreateModal(false);
        setNewTitle('');
        setNewDesc('');
        setNewThumbnailUrl('');
        setNewIsPrivate(true);
        await loadData();
        showAlert('Tạo khóa học mới thành công!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi tạo khóa học', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;

    setAddingLesson(true);
    try {
      const res = await fetchApi(`/lessons/course/${selectedCourseId}`, {
        method: 'POST',
        body: JSON.stringify({
          title: lessonTitle,
          content: lessonContent,
          video_url: lessonVideo,
          is_preview: false,
          order_index: 99,
        }),
      });

      if (res.success) {
        setSelectedCourseId(null);
        setLessonTitle('');
        setLessonContent('');
        setLessonVideo('');
        await loadData();
        showAlert('Thêm bài học mới thành công!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi thêm bài học', 'error');
    } finally {
      setAddingLesson(false);
    }
  };

  // Load students for a specific course
  const openManageStudents = async (course: any) => {
    setManagingCourse(course);
    setLoadingStudents(true);
    setStudentActionMsg(null);
    setStudentSearch('');
    try {
      const res = await fetchApi(`/enrollments/courses/${course.id}/students`);
      if (res.success && res.data?.students) {
        setCourseStudents(res.data.students);
      }
    } catch (err: any) {
      setStudentActionMsg({ type: 'error', text: err.message || 'Không thể tải danh sách học viên.' });
    } finally {
      setLoadingStudents(false);
    }
  };

  // Add single student by Student ID
  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleStudentCode.trim() || !managingCourse) return;

    setAddingSingleStudent(true);
    setStudentActionMsg(null);
    try {
      const res = await fetchApi(`/enrollments/courses/${managingCourse.id}/add-student`, {
        method: 'POST',
        body: JSON.stringify({ studentCode: singleStudentCode.trim() }),
      });

      if (res.success) {
        setStudentActionMsg({ type: 'success', text: res.message });
        setSingleStudentCode('');
        // Reload student list
        const refresh = await fetchApi(`/enrollments/courses/${managingCourse.id}/students`);
        if (refresh.success) setCourseStudents(refresh.data.students);
        await loadData();
      }
    } catch (err: any) {
      setStudentActionMsg({ type: 'error', text: err.message || 'Không thể thêm học viên này.' });
    } finally {
      setAddingSingleStudent(false);
    }
  };

  // Open Import Modal with clean initial state
  const openImportModal = () => {
    setShowImportModal(true);
    setImportResult(null);
    setCsvParseError(null);
    setCsvFileName('');
    setParsedCsvCodes([]);
    setDetectedColumn(null);
    setImportStudentCodesText('');
    setImportMode('csv');
  };

  const [csvIsDragging, setCsvIsDragging] = useState(false);
  const csvFileInputRef = React.useRef<HTMLInputElement>(null);

  // Handle CSV file processing
  const processCsvFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setCsvParseError('Tệp được chọn không phải là định dạng .csv. Vui lòng chọn đúng file CSV.');
      return;
    }

    setCsvFileName(file.name);
    setCsvParseError(null);
    setImportResult(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = (evt.target?.result as string) || '';
      const parseRes = parseStudentCodesFromCsv(text);

      if (parseRes.error && parseRes.validCodes.length === 0) {
        setCsvParseError(parseRes.error);
        setParsedCsvCodes([]);
        setDetectedColumn(null);
      } else {
        setParsedCsvCodes(parseRes.validCodes);
        setDetectedColumn(parseRes.detectedColumnName);
        if (parseRes.error) {
          setCsvParseError(parseRes.error);
        }
      }
    };
    reader.onerror = () => {
      setCsvParseError('Không thể đọc nội dung file CSV. Vui lòng kiểm tra lại định dạng file.');
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processCsvFile(file);
  };

  const handleCsvDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCsvIsDragging(true);
  };

  const handleCsvDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setCsvIsDragging(false);
    }
  };

  const handleCsvDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCsvIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processCsvFile(file);
  };

  const handleClearCsvFile = () => {
    setCsvFileName('');
    setParsedCsvCodes([]);
    setDetectedColumn(null);
    setCsvParseError(null);
    if (csvFileInputRef.current) {
      csvFileInputRef.current.value = '';
    }
  };

  // Batch import student IDs (from CSV or Manual text)
  const handleBatchImportStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingCourse) return;

    const codes =
      importMode === 'csv'
        ? parsedCsvCodes
        : importStudentCodesText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);

    if (codes.length === 0) {
      showAlert(
        importMode === 'csv'
          ? 'Chưa có mã số sinh viên hợp lệ nào được đọc từ file CSV để import.'
          : 'Vui lòng nhập ít nhất một Mã số học viên.',
        'warning'
      );
      return;
    }

    setImportingStudents(true);
    setImportResult(null);

    try {
      const res = await fetchApi(`/enrollments/courses/${managingCourse.id}/import-students`, {
        method: 'POST',
        body: JSON.stringify({ studentCodes: codes }),
      });

      if (res.success) {
        setImportResult({
          ...res.data,
          validCsvCodesCount: codes.length,
          detectedColumnName: detectedColumn,
          sourceFileName: csvFileName,
        });
        const refresh = await fetchApi(`/enrollments/courses/${managingCourse.id}/students`);
        if (refresh.success) setCourseStudents(refresh.data.students);
        await loadData();
        showAlert(
          `Import hoàn tất! Đã đọc được ${codes.length} MSSV hợp lệ, thêm thành công ${res.data.addedCount} sinh viên vào lớp.`,
          'success'
        );
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi import danh sách học viên', 'error');
    } finally {
      setImportingStudents(false);
    }
  };

  // Remove student from course
  const handleRemoveStudent = async (studentId: string, studentName: string) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa học viên',
      message: `Bạn có chắc chắn muốn xóa học viên "${studentName}" khỏi khóa học này?`,
      type: 'danger',
      confirmText: 'Xóa học viên',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/enrollments/courses/${managingCourse.id}/students/${studentId}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setCourseStudents((prev) => prev.filter((item) => item.student.id !== studentId));
        await loadData();
        showAlert('Đã xóa học viên khỏi khóa học!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Không thể xóa học viên.', 'error');
    }
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <SkeletonList count={3} />
      </div>
    );
  }

  // Giảng viên mới đăng ký: chờ quản trị viên duyệt.
  if (user?.role === 'INSTRUCTOR' && user?.instructor_status === 'PENDING') {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-5 rounded-card border border-slate-200 bg-white p-6">
          <Stepper steps={['Đã gửi', 'Quản trị viên duyệt', 'Bắt đầu dạy']} current={1} />
          <div>
            <h1 className="text-xl font-bold text-slate-900">Hồ sơ đang chờ duyệt</h1>
            <p className="mt-1 text-sm text-slate-600">Bạn tạo được khóa học ngay khi được duyệt.</p>
          </div>
          <a href="/" className="inline-flex h-10 items-center rounded-control border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Về trang chủ
          </a>
        </div>
      </div>
    );
  }

  // Filter students in modal
  const filteredCourseStudents = courseStudents.filter((item) => {
    const q = studentSearch.toLowerCase();
    return (
      item.student.full_name.toLowerCase().includes(q) ||
      (item.student.student_code && item.student.student_code.toLowerCase().includes(q)) ||
      (item.student.email && item.student.email.toLowerCase().includes(q))
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageHeader
        title="Khóa học"
        meta={pendingGrading ? <StatChip icon={ClipboardCheck} value={pendingGrading} label="Bài chờ chấm" tone="warning" /> : null}
        actions={
          <Button icon={Plus} onClick={() => setShowCreateModal(true)}>
            Tạo khóa học
          </Button>
        }
      />

      <InstructorQuickTools
        courses={courses}
        onBulkEnroll={(course) => {
          openManageStudents(course);
          openImportModal();
        }}
        onAddLesson={(course) => setSelectedCourseId(course.id)}
        onOpenCalendar={() => setCurrentTab('calendar')}
      />

      <Tabs
        className="my-6"
        label="Khu vực"
        value={currentTab}
        onChange={(value) => setCurrentTab(value)}
        items={[
          { value: 'courses', label: 'Khóa học', icon: BookOpen, count: courses.length },
          { value: 'calendar', label: 'Lịch', icon: CalendarIcon },
        ]}
      />

      {currentTab === 'calendar' ? (
        <div className="mb-12">
          <CalendarView canManage={true} />
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Chưa có khóa học"
          action={
            <Button icon={Plus} onClick={() => setShowCreateModal(true)}>
              Tạo khóa học
            </Button>
          }
          className="rounded-card border border-dashed border-slate-200 bg-white"
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <article key={c.id} className="flex flex-col gap-4 rounded-card border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <a href={`/courses/${c.id}`} className="line-clamp-2 text-base font-semibold text-slate-900 hover:text-brand-700">
                    {c.title}
                  </a>
                  {c.course_code ? <p className="mt-0.5 font-mono text-xs text-slate-500">{c.course_code}</p> : null}
                </div>
                <ActionMenu
                  trigger={MoreHorizontal}
                  label={`Thao tác với ${c.title}`}
                  items={[
                    { label: 'Sửa thông tin', icon: Pencil, onSelect: () => setEditingCourse(c) },
                    { label: 'Thêm bài học', icon: Plus, onSelect: () => setSelectedCourseId(c.id) },
                    { label: 'Lịch khóa học', icon: CalendarIcon, onSelect: () => window.location.assign(`/courses/${c.id}?tab=calendar`) },
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {c.status !== 'PUBLISHED' ? <StatusBadge meta={COURSE_STATUS_META[c.status as keyof typeof COURSE_STATUS_META] ?? COURSE_STATUS_META.DRAFT} /> : null}
                <StatChip icon={c.is_private ? Lock : Globe} value={c.is_private ? 'Riêng tư' : 'Công khai'} label="Chế độ" />
                <StatChip icon={PlayCircle} value={c._count?.lessons || 0} label="Bài học" />
                <StatChip icon={Users} value={c._count?.enrollments || 0} label="Sinh viên" />
              </div>
              <div className="mt-auto flex gap-2">
                <Button size="sm" className="flex-1" onClick={() => window.location.assign(`/courses/${c.id}`)}>
                  Mở khóa học
                </Button>
                <Button size="sm" variant="secondary" icon={Users} onClick={() => openManageStudents(c)}>
                  Sinh viên
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={!!managingCourse} onClose={() => setManagingCourse(null)} size="xl" title={managingCourse ? `Sinh viên · ${managingCourse.title}` : ''}>
        {managingCourse ? (
          <div className="space-y-4">
            {studentActionMsg ? <Alert tone={studentActionMsg.type === 'success' ? 'success' : 'danger'}>{studentActionMsg.text}</Alert> : null}

            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <form onSubmit={handleAddSingleStudent} className="flex flex-1 gap-2">
                <label className="relative flex-1">
                  <span className="sr-only">MSSV</span>
                  <IdCard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    type="text"
                    required
                    value={singleStudentCode}
                    onChange={(e) => setSingleStudentCode(e.target.value)}
                    placeholder="MSSV"
                    className="h-10 w-full rounded-control border border-slate-200 bg-white pl-9 pr-3 font-mono text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                </label>
                <Button type="submit" icon={UserPlus} loading={addingSingleStudent}>
                  Thêm
                </Button>
              </form>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={openImportModal}>
                Nhập CSV
              </Button>
              <label className="relative md:w-56">
                <span className="sr-only">Tìm sinh viên</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Tìm tên, MSSV"
                  className="h-10 w-full rounded-control border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </label>
            </div>

            {loadingStudents ? (
              <SkeletonList count={3} />
            ) : filteredCourseStudents.length === 0 ? (
              <EmptyState compact icon={Users} title={studentSearch ? 'Không tìm thấy sinh viên' : 'Chưa có sinh viên'} body={studentSearch ? 'Thử từ khóa khác.' : 'Thêm bằng MSSV hoặc nhập CSV.'} />
            ) : (
              <div className="overflow-hidden rounded-card border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Sinh viên</th>
                      <th className="px-3 py-2.5">Tiến độ</th>
                      <th className="px-4 py-2.5 text-right">
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCourseStudents.map((item) => (
                      <tr key={item.enrollmentId} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5">
                          <a href={`/profile/${item.student.id}`} className="font-semibold text-slate-900 hover:text-brand-700">
                            {item.student.full_name}
                          </a>
                          <span className="block font-mono text-xs text-slate-500">{item.student.student_code || '—'}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <ProgressBar value={item.progressPercentage || 0} className="w-20" label={`Tiến độ ${Math.round(item.progressPercentage || 0)}%`} />
                            <span className="text-xs font-semibold text-slate-600">{Math.round(item.progressPercentage || 0)}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <IconButton icon={Trash2} label={`Bỏ ${item.student.full_name} khỏi khóa`} tone="danger" size="sm" onClick={() => handleRemoveStudent(item.student.id, item.student.full_name)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* SUB-MODAL: BATCH IMPORT STUDENTS VIA CSV OR MANUAL LIST */}
      {showImportModal && managingCourse && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl space-y-4 relative animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setShowImportModal(false)}
              className="absolute top-5 right-5 p-2 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Nhập danh sách sinh viên</h3>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="flex p-1 bg-slate-100 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setImportMode('csv')}
                className={`flex-1 py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  importMode === 'csv'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Tệp CSV
              </button>
              <button
                type="button"
                onClick={() => setImportMode('manual')}
                className={`flex-1 py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  importMode === 'manual'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" /> Dán MSSV
              </button>
            </div>

            {importResult ? (
              <SegmentedBar
                segments={[
                  { key: 'added', label: 'Thêm mới', value: importResult.addedCount, tone: 'success' },
                  { key: 'existing', label: 'Đã có', value: importResult.alreadyEnrolledCount, tone: 'info' },
                  { key: 'missing', label: 'Không tìm thấy', value: importResult.notFoundCount, tone: 'warning' },
                ]}
              />
            ) : null}

            <form onSubmit={handleBatchImportStudents} className="space-y-4">
              {importMode === 'csv' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-xs font-bold text-slate-700">
                      Tệp CSV
                      <InfoTip label="Cột hợp lệ">Nhận cột MSSV, Mã SV, student_code hoặc student_id (không phân biệt hoa thường); các cột khác bỏ qua. Chỉ sinh viên đã có tài khoản được ghi danh.</InfoTip>
                    </span>
                    <a
                      href="/sample_students_import.csv"
                      download="sample_students_import.csv"
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-bold hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" /> Tệp mẫu
                    </a>
                  </div>

                  {!csvFileName ? (
                    <div
                      onDragOver={handleCsvDragOver}
                      onDragEnter={handleCsvDragOver}
                      onDragLeave={handleCsvDragLeave}
                      onDrop={handleCsvDrop}
                      onClick={() => csvFileInputRef.current?.click()}
                      className={`flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-2xl cursor-pointer transition-all ${
                        csvIsDragging
                          ? 'border-emerald-600 bg-emerald-50 scale-[1.01] ring-4 ring-emerald-500/15'
                          : 'border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/20'
                      }`}
                    >
                      <UploadCloud className={`w-8 h-8 mb-2 transition-colors ${csvIsDragging ? 'text-emerald-600' : 'text-slate-500'}`} />
                      <span className="text-xs font-bold text-slate-700">
                        {csvIsDragging ? 'Thả tệp vào đây' : 'Chọn hoặc kéo thả tệp CSV'}
                      </span>
                      <input
                        ref={csvFileInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        className="hidden"
                        onChange={handleCsvFileUpload}
                      />
                    </div>
                  ) : (
                    <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 overflow-hidden">
                          <FileSpreadsheet className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                          <span className="text-xs font-bold text-slate-800 truncate">{csvFileName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearCsvFile}
                          className="text-xs text-red-600 hover:underline font-semibold flex-shrink-0"
                        >
                          Đổi tệp
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs pt-1 border-t border-emerald-100">
                        <span className="text-slate-600">
                          Cột: <strong className="text-emerald-800 font-mono">{detectedColumn || 'tự nhận'}</strong>
                        </span>
                        <span className="text-slate-500">•</span>
                        <span className="text-slate-600">
                          <strong className="text-emerald-700 font-bold">{parsedCsvCodes.length}</strong> MSSV
                        </span>
                      </div>

                      {parsedCsvCodes.length > 0 && (
                        <div className="pt-1">
                          <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                            {parsedCsvCodes.slice(0, 15).map((code) => (
                              <span
                                key={code}
                                className="px-1.5 py-0.5 bg-white border border-emerald-200 rounded text-xs font-mono text-emerald-900 font-bold"
                              >
                                {code}
                              </span>
                            ))}
                            {parsedCsvCodes.length > 15 && (
                              <span className="text-xs text-slate-500 self-center">
                                +{parsedCsvCodes.length - 15}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {csvParseError && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                      <span>{csvParseError}</span>
                    </div>
                  )}


                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">MSSV, mỗi dòng một mã</label>
                  <textarea
                    rows={5}
                    value={importStudentCodesText}
                    onChange={(e) => setImportStudentCodesText(e.target.value)}
                    placeholder="22692271&#10;22692272&#10;22692273"
                    className="w-full p-3 font-mono text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800"
                  />

                </div>
              )}

              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={importingStudents || (importMode === 'csv' && parsedCsvCodes.length === 0)}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md shadow-emerald-500/20 transition-all disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {importingStudents ? (
                    'Đang nhập…'
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      {importMode === 'csv'
                        ? `Nhập ${parsedCsvCodes.length > 0 ? `${parsedCsvCodes.length} MSSV` : ''}`
                        : 'Nhập'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create Course */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-lg w-full shadow-2xl space-y-4">
            <h2 className="text-xl font-bold text-slate-900">Tạo khóa học</h2>

            <form onSubmit={handleCreateCourse} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên khóa học</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="VD: Lập trình Backend"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Danh mục</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none bg-white"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Cấp độ</label>
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none bg-white"
                >
                  <option value="BEGINNER">Cơ bản</option>
                  <option value="INTERMEDIATE">Trung cấp</option>
                  <option value="ADVANCED">Nâng cao</option>
                </select>
              </div>

              <Disclosure summary="Thêm mô tả và ảnh bìa">
                <div className="space-y-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Mô tả khóa học</label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Nội dung và mục tiêu"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none"
                />
              </div>

              <div>
                <MediaUploadInput
                  label="Ảnh bìa"
                  type="image"
                  folder="thumbnails"
                  value={newThumbnailUrl}
                  onChange={(url) => setNewThumbnailUrl(url)}
                  placeholder="https://…"
                />
              </div>

                </div>
              </Disclosure>

              <Switch
                checked={newIsPrivate}
                onChange={setNewIsPrivate}
                label="Riêng tư"
                info={<InfoTip label="Khóa riêng tư">Không hiện ở trang chủ; sinh viên chỉ vào được khi giảng viên thêm.</InfoTip>}
              />

              <div className="flex items-center justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 font-bold hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl shadow-md disabled:opacity-50"
                >
                  {creating ? 'Đang tạo…' : 'Tạo khóa học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Lesson */}
      {selectedCourseId && (
        <LessonModal
          isOpen={!!selectedCourseId}
          courseId={selectedCourseId}
          onClose={() => setSelectedCourseId(null)}
          onSuccess={() => {
            setSelectedCourseId(null);
            loadData();
            showAlert('Đã thêm bài học', 'success');
          }}
        />
      )}

      {/* Modal: Edit Course */}
      {editingCourse && (
        <EditCourseModal
          isOpen={!!editingCourse}
          course={editingCourse}
          onClose={() => setEditingCourse(null)}
          onCourseUpdated={(updated) => {
            queryClient.setQueryData<any[]>(qk.teachingCourses(user?.id ?? ''), (prev) =>
              prev?.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
            );
            showAlert('Đã cập nhật thông tin khóa học thành công!', 'success');
          }}
        />
      )}
    </div>
  );
}
