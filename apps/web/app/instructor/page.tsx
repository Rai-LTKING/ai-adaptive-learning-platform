'use client';

import AuthGate from '../../components/AuthGate';
import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import MediaUploadInput from '../../components/MediaUploadInput';
import CalendarView from '../../components/CalendarView';
import LessonModal from '../../components/LessonModal';
import EditCourseModal from '../../components/EditCourseModal';
import InstructorQuickTools from '../../components/InstructorQuickTools';
import { parseStudentCodesFromCsv } from '../../lib/csv-parser';
import { useEscapeClose } from '../../components/ui/Overlay';
import { PillTabs, SkeletonList, cardSurface } from '../../components/ui';
import GradingQueueButton from '../../components/instructor/GradingQueueButton';
import { COURSE_STATUS_META } from '@khoaluanlms/ui-semantics';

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

function InstructorDashboard() {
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
  useEscapeClose(showCreateModal, () => setShowCreateModal(false));
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newLevel, setNewLevel] = useState('BEGINNER');
  const [newDesc, setNewDesc] = useState('');
  const [newThumbnailUrl, setNewThumbnailUrl] = useState('');
  const [newIsPrivate, setNewIsPrivate] = useState(false);
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');
  const [createDateError, setCreateDateError] = useState('');
  const [creating, setCreating] = useState(false);

  // Add Lesson states
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonVideo, setLessonVideo] = useState('');
  const [addingLesson, setAddingLesson] = useState(false);

  // Course Student Management states
  const [managingCourse, setManagingCourse] = useState<any | null>(null);
  useEscapeClose(Boolean(managingCourse), () => setManagingCourse(null));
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
  useEscapeClose(showImportModal, () => setShowImportModal(false));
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
    if (newStartDate && newEndDate && newEndDate < newStartDate) {
      setCreateDateError('Ngày kết thúc phải sau ngày bắt đầu.');
      return;
    }
    setCreateDateError('');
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
          course_code: newCourseCode.trim() || undefined,
          start_date: newStartDate ? new Date(newStartDate).toISOString() : null,
          end_date: newEndDate ? new Date(newEndDate).toISOString() : null,
        }),
      });

      if (res.success) {
        setShowCreateModal(false);
        setNewTitle('');
        setNewDesc('');
        setNewThumbnailUrl('');
        setNewIsPrivate(false);
        setNewCourseCode('');
        setNewStartDate('');
        setNewEndDate('');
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
    return <div className="text-center py-20 text-slate-500">Đang kiểm tra quyền truy cập...</div>;
  }

  // Instructor pending
  if (user?.role === 'INSTRUCTOR' && user?.instructor_status === 'PENDING') {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-lg w-full bg-white border border-amber-200 rounded-3xl p-8 text-center shadow-xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 mb-4 ring-8 ring-amber-50/50">
            <Clock className="w-8 h-8" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 mb-3">
            Trạng thái: Chờ admin phê duyệt
          </span>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Hồ sơ giảng viên đang được xét duyệt</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Xin chào <strong>{user.full_name}</strong>! Yêu cầu của bạn đang chờ Quản trị viên phê duyệt.
          </p>
          <a
            href="/"
            className="inline-block w-full py-3 px-4 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-ui shadow-md text-sm text-center"
          >
            Trở về Trang chủ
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
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-slate-200 animate-fade-up">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden className="hidden sm:grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-violet-600 text-white shadow-glow-brand">
            <BookOpen className="h-7 w-7" />
          </span>
          <div className="min-w-0">
          <div className="inline-flex max-w-full items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> Bảng điều khiển giảng viên
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
                        Quản lý khóa học & học viên
          </h1>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {user ? <GradingQueueButton userId={user.id} /> : null}
          <button
            onClick={() => setShowCreateModal(true)}
            className="whitespace-nowrap px-5 py-2.5 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 text-white font-bold text-xs sm:text-sm rounded-xl shadow-glow-brand transition-ui hover:-translate-y-0.5 flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Tạo khóa học mới
          </button>
        </div>
      </div>

      <InstructorQuickTools
        courses={courses}
        onBulkEnroll={(course) => {
          openManageStudents(course);
          openImportModal();
        }}
        onAddLesson={(course) => setSelectedCourseId(course.id)}
        onOpenCalendar={() => setCurrentTab('calendar')}
      />

      {/* Navigation Tabs */}
      <PillTabs
        className="my-6 w-fit"
        label="Khu vực giảng dạy"
        value={currentTab}
        onChange={setCurrentTab}
        items={[
          { value: 'courses', label: 'Khóa học giảng dạy', icon: BookOpen, count: courses.length },
          { value: 'calendar', label: 'Lịch giảng dạy & sự kiện', icon: CalendarIcon },
        ]}
      />

      {currentTab === 'calendar' ? (
        <div className="mb-12">
          <CalendarView canManage={true} />
        </div>
      ) : (
        /* Courses List */
        <div className="mt-4 space-y-6">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-brand-600" />
            Khóa học do bạn phụ trách ({courses.length})
          </h2>

          {courses.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-slate-200">
              <p className="text-slate-500 font-medium text-sm">Bạn chưa tạo khóa học nào.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {courses.map((c, index) => (
                <div
                  key={c.id}
                  style={index < 6 ? { animationDelay: `${index * 40}ms` } : undefined}
                  className={`relative ${cardSurface} overflow-hidden p-6 flex flex-col justify-between animate-fade-up`}
                >
                  <span aria-hidden className={`absolute inset-x-0 top-0 h-1.5 ${c.is_private ? 'bg-gradient-to-r from-amber-400 to-orange-400' : 'bg-gradient-to-r from-brand-500 to-violet-500'}`} />
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                      <div>
                        {c.is_private ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 text-xs font-bold whitespace-nowrap shadow-2xs">
                            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>Riêng tư</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-bold whitespace-nowrap shadow-2xs">
                            <Globe className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>Công khai</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {c.course_code && (
                          <span className="font-mono text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                            {c.course_code}
                          </span>
                        )}
                        <span
                          className={`font-bold px-2.5 py-0.5 rounded-full text-xs tracking-wide whitespace-nowrap ${
                            c.status === 'PUBLISHED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {COURSE_STATUS_META[c.status as keyof typeof COURSE_STATUS_META]?.label ?? c.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingCourse(c)}
                          title="Chỉnh sửa thông tin và chế độ khóa học"
                          aria-label="Chỉnh sửa khóa học"
                          className="p-2.5 -m-1 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <h3 className="font-bold text-base text-slate-900 line-clamp-2">{c.title}</h3>
                    <p className="text-xs text-slate-500 mt-2 line-clamp-2">{c.description}</p>

                    <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-100 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50">
                        <span className="text-slate-500 block text-xs">Bài học</span>
                        <span className="font-bold text-slate-800 text-base tabular-nums">{c._count?.lessons || 0}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-blue-50/60">
                        <span className="text-blue-600 block truncate text-xs font-bold" title="Học viên đã ghi danh">Học viên</span>
                        <span className="font-bold text-blue-700 text-base tabular-nums">{c._count?.enrollments || 0}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 space-y-2">
                    <div className="flex gap-2">
                      <button
                        onClick={() => openManageStudents(c)}
                        className="min-w-0 flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm shadow-blue-500/20 transition-ui hover:-translate-y-0.5 flex items-center justify-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Quản lý học viên</span>
                      </button>
                      <button
                        onClick={() => setSelectedCourseId(c.id)}
                        className="py-2 px-3 bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-xs rounded-xl border border-brand-200/80 shadow-2xs transition-ui hover:-translate-y-0.5 whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
                        title="Thêm bài học mới"
                      >
                        <Plus className="w-3.5 h-3.5" /> Thêm bài học
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={`/courses/${c.id}?tab=calendar`}
                        className="min-w-0 py-2 px-2.5 bg-violet-50 hover:bg-violet-100 text-violet-700 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1 border border-violet-200"
                        title="Lịch học trực tuyến"
                      >
                        <Video className="w-3.5 h-3.5 shrink-0 text-violet-600" />
                        <span className="truncate">Lịch trực tuyến</span>
                      </a>
                      <a
                        href={`/courses/${c.id}`}
                        className="min-w-0 truncate whitespace-nowrap py-2 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-1"
                      >
                        Chi tiết môn học
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: MANAGE COURSE STUDENTS (ADD, BATCH IMPORT, VIEW PROGRESS) */}
      {managingCourse && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto relative animate-pop">
            <button
              onClick={() => setManagingCourse(null)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 mb-1">
                Quản lý học viên khóa học
              </div>
              <h2 className="text-xl font-bold text-slate-900 leading-tight">
                {managingCourse.title}
              </h2>
            </div>

            {/* Notification messages */}
            {studentActionMsg && (
              <div
                className={`p-4 rounded-2xl text-xs flex items-center gap-2 ${
                  studentActionMsg.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {studentActionMsg.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                )}
                <span>{studentActionMsg.text}</span>
              </div>
            )}

            {/* Top Action Bars: Add Single Student & batch Import */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
              {/* Add Single Student */}
              <form onSubmit={handleAddSingleStudent} className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Thêm 1 Học viên (Nhập mã số học viên)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <IdCard className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={singleStudentCode}
                      onChange={(e) => setSingleStudentCode(e.target.value)}
                      placeholder="Ví dụ: 22692271"
                      className="w-full pl-9 pr-3 py-2 text-xs font-mono rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addingSingleStudent}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition-ui disabled:opacity-60 whitespace-nowrap"
                  >
                    {addingSingleStudent ? 'Đang thêm...' : '+ Thêm vào lớp'}
                  </button>
                </div>
              </form>

              {/* Batch Import Button */}
              <div className="flex flex-col justify-between border-t md:border-t-0 md:border-l border-slate-200 pt-3 md:pt-0 md:pl-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Import hàng loạt danh sách học viên
                  </label>
                </div>
                <button
                  type="button"
                  onClick={openImportModal}
                  className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-ui flex items-center justify-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4" /> Import danh sách (File CSV)
                </button>
              </div>
            </div>

            {/* Students Table */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-sm text-slate-900">
                  Danh sách học viên đang học ({courseStudents.length})
                </h3>
                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Lọc học viên theo tên, mã..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              {loadingStudents ? (
                <SkeletonList count={4} />
              ) : filteredCourseStudents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  Chưa có học viên nào trong khóa học này.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600 text-xs">
                      <tr>
                        <th className="py-2.5 px-4">Học viên</th>
                        <th className="py-2.5 px-3">Mã SV</th>
                        <th className="py-2.5 px-3">Tiến độ</th>
                        <th className="py-2.5 px-3">Nguồn ghi danh</th>
                        <th className="py-2.5 px-4 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCourseStudents.map((item) => (
                        <tr key={item.enrollmentId} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-2.5 px-4 font-bold text-slate-900">
                            {item.student.full_name}
                            <span className="block text-xs font-normal text-slate-500">
                              {item.student.email || 'Chưa có email'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-blue-700">
                            {item.student.student_code || '---'}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-700">
                                {Math.round(item.progressPercentage || 0)}%
                              </span>
                              <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-600 rounded-full"
                                  style={{ width: `${Math.round(item.progressPercentage || 0)}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-600">
                              {item.enrollmentSource || 'SELF'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              onClick={() => handleRemoveStudent(item.student.id, item.student.full_name)}
                              title="Xóa học viên khỏi lớp"
                              className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-MODAL: BATCH IMPORT STUDENTS VIA CSV OR MANUAL LIST */}
      {showImportModal && managingCourse && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl space-y-4 relative animate-pop max-h-[90vh] overflow-y-auto">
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
                <h3 className="text-lg font-bold text-slate-900">
                  Import danh sách học viên
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Thêm danh sách học viên vào khóa học{' '}
                <strong className="text-slate-800 font-semibold">{managingCourse.title}</strong>
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="flex p-1 bg-slate-100 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setImportMode('csv')}
                className={`flex-1 py-1.5 px-3 rounded-lg transition-ui flex items-center justify-center gap-1.5 ${
                  importMode === 'csv'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> File CSV (Khuyên dùng)
              </button>
              <button
                type="button"
                onClick={() => setImportMode('manual')}
                className={`flex-1 py-1.5 px-3 rounded-lg transition-ui flex items-center justify-center gap-1.5 ${
                  importMode === 'manual'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" /> Dán mã thủ công
              </button>
            </div>

            {/* Result Report Box */}
            {importResult && (
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <CheckCheck className="w-4 h-4 text-emerald-600" /> Báo cáo kết quả import:
                  </h4>
                  {importResult.validCsvCodesCount !== undefined && (
                    <span className="text-xs font-medium text-slate-500">
                      MSSV đọc được: <strong className="text-slate-800">{importResult.validCsvCodesCount}</strong>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200">
                    <span className="font-bold text-xl leading-tight block">{importResult.addedCount}</span>
                    <p className="text-xs font-bold mt-0.5 text-emerald-700">Đã thêm vào lớp</p>
                  </div>
                  <div className="p-2.5 bg-blue-50 text-blue-800 rounded-xl border border-blue-200">
                    <span className="font-bold text-xl leading-tight block">{importResult.alreadyEnrolledCount}</span>
                    <p className="text-xs font-bold mt-0.5 text-blue-700">Đã có sẵn</p>
                  </div>
                  <div className="p-2.5 bg-amber-50 text-amber-800 rounded-xl border border-amber-200">
                    <span className="font-bold text-xl leading-tight block">{importResult.notFoundCount}</span>
                    <p className="text-xs font-bold mt-0.5 text-amber-700">Không tìm thấy</p>
                  </div>
                </div>

                <p className="text-xs text-slate-500 italic">
                  * Tổng cộng: Đã xử lý {importResult.validCsvCodesCount ?? (importResult.addedCount + importResult.alreadyEnrolledCount + importResult.notFoundCount)} mã số học viên.
                </p>
              </div>
            )}

            <form onSubmit={handleBatchImportStudents} className="space-y-4">
              {importMode === 'csv' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700">
                      Chọn file CSV danh sách sinh viên
                    </label>
                    <a
                      href="/sample_students_import.csv"
                      download="sample_students_import.csv"
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-bold hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" /> Tải file CSV mẫu (nhiều cột)
                    </a>
                  </div>

                  {!csvFileName ? (
                    <div
                      onDragOver={handleCsvDragOver}
                      onDragEnter={handleCsvDragOver}
                      onDragLeave={handleCsvDragLeave}
                      onDrop={handleCsvDrop}
                      onClick={() => csvFileInputRef.current?.click()}
                      className={`flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-2xl cursor-pointer transition-ui ${
                        csvIsDragging
                          ? 'border-emerald-600 bg-emerald-50 scale-[1.01] ring-4 ring-emerald-500/15'
                          : 'border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/20'
                      }`}
                    >
                      <UploadCloud className={`w-8 h-8 mb-2 transition-colors ${csvIsDragging ? 'text-emerald-600' : 'text-slate-500'}`} />
                      <span className="text-xs font-bold text-slate-700">
                        {csvIsDragging ? 'Thả file CSV vào đây ngay...' : 'Nhấn để chọn file CSV hoặc kéo thả vào đây'}
                      </span>
                      <span className="text-xs text-slate-500 mt-1">
                        Hỗ trợ file CSV chứa cột: MSSV, Mã SV, student_code, student_id... (hoa hay thường đều được)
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
                          Chọn file khác
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs pt-1 border-t border-emerald-100">
                        <span className="text-slate-600">
                          Cột nhận diện: <strong className="text-emerald-800 font-mono">{detectedColumn || 'Tự động quét cột'}</strong>
                        </span>
                        <span className="text-slate-500">•</span>
                        <span className="text-slate-600">
                          Mã hợp lệ đọc được: <strong className="text-emerald-700 font-bold">{parsedCsvCodes.length}</strong>
                        </span>
                      </div>

                      {parsedCsvCodes.length > 0 && (
                        <div className="pt-1">
                          <p className="text-xs text-slate-500 font-semibold mb-1">Xem trước các mã số:</p>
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
                                +{parsedCsvCodes.length - 15} mã khác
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
                  <label className="block text-xs font-bold text-slate-700">
                    Danh sách mã học viên (Mỗi dòng 1 mã số)
                  </label>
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
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md shadow-emerald-500/20 transition-ui disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {importingStudents ? (
                    'Đang xử lý import...'
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      {importMode === 'csv'
                        ? `Import ${parsedCsvCodes.length > 0 ? `(${parsedCsvCodes.length} MSSV)` : ''}`
                        : 'Thực hiện import'}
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
            <h2 className="text-xl font-bold text-slate-900">Tạo khóa học mới</h2>

            <form onSubmit={handleCreateCourse} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tiêu đề khóa học</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="VD: Lập trình Backend NestJS & Microservices"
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
                <label htmlFor="new-course-code" className="block font-bold text-slate-700 mb-1">Mã môn <span className="font-normal text-slate-400">(không bắt buộc)</span></label>
                <input
                  id="new-course-code"
                  type="text"
                  value={newCourseCode}
                  onChange={(e) => setNewCourseCode(e.target.value.toUpperCase())}
                  maxLength={20}
                  placeholder="Ví dụ: INT3306"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Cấp độ</label>
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none bg-white"
                >
                  <option value="BEGINNER">Cơ bản (Beginner)</option>
                  <option value="INTERMEDIATE">Trung cấp (Intermediate)</option>
                  <option value="ADVANCED">Nâng cao (Advanced)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-course-start" className="block font-bold text-slate-700 mb-1">Ngày bắt đầu</label>
                  <input
                    id="new-course-start"
                    type="date"
                    value={newStartDate}
                    onChange={(e) => { setNewStartDate(e.target.value); setCreateDateError(''); }}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="new-course-end" className="block font-bold text-slate-700 mb-1">Ngày kết thúc</label>
                  <input
                    id="new-course-end"
                    type="date"
                    value={newEndDate}
                    min={newStartDate || undefined}
                    onChange={(e) => { setNewEndDate(e.target.value); setCreateDateError(''); }}
                    aria-invalid={createDateError ? true : undefined}
                    className={`w-full px-4 py-2.5 rounded-xl border text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none bg-white ${createDateError ? 'border-rose-400' : 'border-slate-200'}`}
                  />
                </div>
                <p className={`sm:col-span-2 text-xs ${createDateError ? 'text-rose-600 font-semibold' : 'text-slate-500'}`} role={createDateError ? 'alert' : undefined}>
                  {createDateError || 'Không bắt buộc. Có ngày kết thúc thì analytics tính được tiến độ dự kiến.'}
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mô tả khóa học</label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Mô tả nội dung, mục tiêu đầu ra của khóa học..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none"
                />
              </div>

              <div>
                <MediaUploadInput
                  label="Ảnh bìa khóa học (Thumbnail)"
                  type="image"
                  folder="thumbnails"
                  value={newThumbnailUrl}
                  onChange={(url) => setNewThumbnailUrl(url)}
                  placeholder="https://... hoặc tải ảnh bìa từ máy tính"
                  helperText="Tải ảnh bìa từ thiết bị hoặc dán liên kết ảnh từ mạng"
                />
              </div>

              {/* Toggle Khóa học riêng tư */}
              <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                        newIsPrivate ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {newIsPrivate ? <Lock className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                    </div>
                    <div>
                      <span className="font-bold text-slate-800 text-xs block">
                        Khóa học riêng tư (Private Course)
                      </span>
                      <span className="text-xs text-slate-500 block">
                        {newIsPrivate
                          ? 'Chỉ học viên được giảng viên thêm vào danh sách lớp mới có thể xem và học.'
                          : 'Công khai hiển thị trên trang chủ và danh mục khóa học.'}
                      </span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                    <input
                      type="checkbox"
                      checked={newIsPrivate}
                      onChange={(e) => setNewIsPrivate(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-ui peer-checked:bg-amber-500"></div>
                  </label>
                </div>
                {newIsPrivate && (
                  <p className="text-xs text-amber-900 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 leading-relaxed">
                    🔒 <strong>Khóa học riêng tư</strong>: chỉ sinh viên được giảng viên thêm vào mới tham gia được.
                  </p>
                )}
              </div>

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
                  {creating ? 'Đang tạo...' : 'Lưu khóa học'}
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
            showAlert('Thêm bài học mới thành công!', 'success');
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

/** Chặn theo đăng nhập/vai trò bằng AuthGate dùng chung. */
export default function GuardedInstructorDashboard(props: any) {
  return (
    <AuthGate roles={['INSTRUCTOR', 'ADMIN']}>
      <InstructorDashboard {...props} />
    </AuthGate>
  );
}
