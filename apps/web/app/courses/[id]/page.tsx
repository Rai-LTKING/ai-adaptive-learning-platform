'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../lib/auth-context';
import { useModal } from '../../../lib/modal-context';
import { fetchApi, uploadFileApi } from '../../../lib/api';
import { getCourseQuizDisplay, type CourseQuizAvailability } from '../../../lib/course-quiz-status';
import CalendarView from '../../../components/CalendarView';
import GradebookView from '../../../components/GradebookView';
import AssignmentSubmissionsModal from '../../../components/AssignmentSubmissionsModal';
import EditCourseModal from '../../../components/EditCourseModal';
import AddMaterialModal from '../../../components/AddMaterialModal';
import LessonModal from '../../../components/LessonModal';
import CreateAssignmentModal from '../../../components/CreateAssignmentModal';
import QuizStartConfirmModal from '../../../components/QuizStartConfirmModal';
import QuizAttemptsGradingModal from '../../../components/QuizAttemptsGradingModal';
import {
  BookOpen,
  Users,
  Clock,
  CheckCircle2,
  PlayCircle,
  HelpCircle,
  Shield,
  ArrowRight,
  Sparkles,
  FileText,
  Calendar as CalendarIcon,
  Award,
  FolderDown,
  UserCheck,
  Plus,
  X,
  Send,
  AlertCircle,
  Trash2,
  Search,
  ExternalLink,
  Edit3,
  Download,
  FileCheck,
  UploadCloud,
  Loader2,
  Paperclip,
  Link as LinkIcon,
  Video,
  Lock,
  Globe,
  Eye,
  ChevronRight,
} from 'lucide-react';

type TabKey = 'overview' | 'lessons' | 'materials' | 'assignments' | 'quizzes' | 'students' | 'grades' | 'calendar';

export default function CourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { showAlert, showConfirm } = useModal();
  const courseId = params?.id as string;

  const initialTab = (searchParams.get('tab') as TabKey) || 'overview';
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);

  const [course, setCourse] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [enrollment, setEnrollment] = useState<any>(null);
  const [quizAvailability, setQuizAvailability] = useState<Record<string, CourseQuizAvailability>>({});
  const [enrolling, setEnrolling] = useState(false);

  // Assignments tab states
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState<any | null>(null);
  const [submitContent, setSubmitContent] = useState('');
  const [submitFileUrl, setSubmitFileUrl] = useState('');
  const [submitFileName, setSubmitFileName] = useState('');
  const [uploadingSubmitFile, setUploadingSubmitFile] = useState(false);
  const [submitFileUploadError, setSubmitFileUploadError] = useState<string | null>(null);
  const [submitFileMode, setSubmitFileMode] = useState<'upload' | 'url'>('upload');
  const [submitFileIsDragging, setSubmitFileIsDragging] = useState(false);
  const submissionFileInputRef = React.useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCloseSubmitModal = () => {
    setShowSubmitModal(null);
    setSubmitContent('');
    setSubmitFileUrl('');
    setSubmitFileName('');
    setSubmitFileUploadError(null);
    setSubmitFileIsDragging(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('action');
      url.searchParams.delete('assignmentId');
      window.history.replaceState(null, '', url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : ''));
    }
  };

  const handleUploadSubmissionFile = async (file: File) => {
    if (!file) return;
    setSubmitFileUploadError(null);
    if (file.size > 50 * 1024 * 1024) {
      setSubmitFileUploadError('Kích thước tệp không được vượt quá 50MB.');
      return;
    }
    setUploadingSubmitFile(true);
    try {
      const res = await uploadFileApi(file, { folder: 'assignments' });
      const uploadedUrl = res?.secure_url || res?.url;
      if (uploadedUrl) {
        setSubmitFileUrl(uploadedUrl);
        setSubmitFileName(file.name);
      }
    } catch (err: any) {
      setSubmitFileUploadError(err.message || 'Không thể tải tệp lên.');
    } finally {
      setUploadingSubmitFile(false);
    }
  };

  const handleSubmissionDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploadingSubmitFile) {
      setSubmitFileIsDragging(true);
    }
  };

  const handleSubmissionDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setSubmitFileIsDragging(false);
    }
  };

  const handleSubmissionDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSubmitFileIsDragging(false);
    if (uploadingSubmitFile) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleUploadSubmissionFile(file);
    }
  };

  // Instructor Add Assignment Modal
  const [showAddAssignmentModal, setShowAddAssignmentModal] = useState(false);

  // Instructor Submissions Grading Modal
  const [gradingAssignment, setGradingAssignment] = useState<any | null>(null);

  // Instructor Edit Course Modal
  const [showEditCourseModal, setShowEditCourseModal] = useState(false);

  // Instructor Add Material Modal
  const [showAddMaterialModal, setShowAddMaterialModal] = useState(false);

  // Instructor Lesson Modal (Create / Edit)
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState<any | null>(null);

  const [gradingQuiz, setGradingQuiz] = useState<any | null>(null);

  // Student Quiz Start Confirmation Modal
  const [quizToStart, setQuizToStart] = useState<any | null>(null);

  // Students tab states (Instructor/Admin)
  const [studentsList, setStudentsList] = useState<any[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [newStudentCode, setNewStudentCode] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  const isInstructor = user?.role === 'INSTRUCTOR' && course?.instructor_id === user?.id;
  const isAdmin = user?.role === 'ADMIN';
  const canManage = isInstructor || isAdmin;

  // Load assignments
  const loadAssignments = async () => {
    setLoadingAssignments(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/assignments`);
      if (res.success && res.data) {
        setAssignments(res.data.assignments || []);
      }
    } catch (err) {
      console.error('Lỗi khi tải bài tập:', err);
    } finally {
      setLoadingAssignments(false);
    }
  };

  // Refresh course data
  const fetchCourse = async () => {
    try {
      const res = await fetchApi(`/courses/${courseId}`);
      if (res.success) {
        const loadedCourse = res.data.course;
        const ownsCourse = user?.role === 'ADMIN' || (user?.role === 'INSTRUCTOR' && loadedCourse.instructor_id === user.id);
        if (ownsCourse) {
          try {
            const quizResponse = await fetchApi(`/courses/${courseId}/quizzes`);
            loadedCourse.quizzes = quizResponse.data.quizzes || [];
          } catch {
            // Course details remain usable even if the management-only quiz request fails.
          }
        }
        setCourse(loadedCourse);
      }

      loadAssignments();

      if (user) {
        try {
          const enrollCheck = await fetchApi(`/enrollments/${courseId}/status`);
          if (enrollCheck.success) {
            setIsEnrolled(enrollCheck.data.isEnrolled);
            setEnrollment(enrollCheck.data.enrollment || null);
            setQuizAvailability(enrollCheck.data.quizAvailability || {});
          }
        } catch (e) {}
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (courseId) fetchCourse();
  }, [courseId, user]);

  // Handle Tab and Action URL Search Params
  useEffect(() => {
    const tabParam = searchParams.get('tab') as TabKey;
    if (tabParam) {
      setActiveTab(tabParam);
    }
    const action = searchParams.get('action');
    if (action === 'submit' || action === 'grade' || action === 'submissions') {
      setActiveTab('assignments');
      loadAssignments();
    }
  }, [searchParams]);

  // Auto-open modal if navigated with ?action=submit|grade|submissions&assignmentId=...
  useEffect(() => {
    const action = searchParams.get('action');
    const targetAssignId = searchParams.get('assignmentId');
    if (
      (action === 'submit' || action === 'grade' || action === 'submissions') &&
      targetAssignId &&
      assignments.length > 0
    ) {
      const found = assignments.find((a) => a.id === targetAssignId);
      if (found) {
        if (canManage || action === 'grade' || action === 'submissions') {
          // GIẢNG VIÊN / QUẢN TRỊ VIÊN: Mở modal xem danh sách bài nộp và chấm điểm
          setGradingAssignment(found);
        } else {
          // HỌC VIÊN: Mở modal nộp bài tập cá nhân
          setShowSubmitModal(found);
          setSubmitContent(found.my_submission?.content || '');
          const existingUrl = found.my_submission?.file_url || '';
          setSubmitFileUrl(existingUrl);
          const derivedName = existingUrl
            ? decodeURIComponent(existingUrl.split('/').pop()?.split('?')[0] || '')
            : '';
          setSubmitFileName(derivedName || (existingUrl ? 'Tệp bài nộp đã đính kèm' : ''));
          setSubmitFileUploadError(null);
        }
      }
    }
  }, [searchParams, assignments, canManage]);

  // Load students when students tab is opened
  const loadStudents = async () => {
    setLoadingStudents(true);
    try {
      const res = await fetchApi(`/enrollments/courses/${courseId}/students`);
      if (res.success && res.data) {
        setStudentsList(res.data.students || []);
      }
    } catch (err) {
      console.error('Lỗi khi tải danh sách học viên:', err);
    } finally {
      setLoadingStudents(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'assignments') loadAssignments();
    if (activeTab === 'students' && canManage) loadStudents();
  }, [activeTab, courseId, canManage]);

  const handleEnroll = async () => {
    if (!user) {
      router.push('/login');
      return;
    }

    if (canManage) {
      showAlert('Bạn là giảng viên / quản trị viên của khóa học này nên không cần đăng ký học viên.', 'info');
      return;
    }

    setEnrolling(true);
    try {
      const res = await fetchApi(`/enrollments/${courseId}`, { method: 'POST' });
      if (res.success) {
        setIsEnrolled(true);
        showAlert('Chúc mừng bạn đã ghi danh khóa học thành công!', 'success');
        router.push(`/courses/${courseId}/learn`);
      }
    } catch (err: any) {
      showAlert(err.message || 'Ghi danh thất bại', 'error');
    } finally {
      setEnrolling(false);
    }
  };

  // Submit Assignment
  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showSubmitModal) return;

    if (!submitContent.trim() && !submitFileUrl.trim()) {
      showAlert('Vui lòng nhập nội dung trả lời hoặc đính kèm tệp bài làm.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchApi(`/assignments/${showSubmitModal.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          content: submitContent.trim() || undefined,
          file_url: submitFileUrl.trim() || undefined,
        }),
      });

      if (res.success) {
        handleCloseSubmitModal();
        await loadAssignments();
        if (typeof res.data?.progress_percentage === 'number') {
          setEnrollment((current: any) => current ? { ...current, progress_percentage: res.data.progress_percentage } : current);
        }
        showAlert({
          title: 'Nộp bài tập thành công! 🎉',
          message: res.message || 'Bài làm của bạn đã được ghi nhận trên hệ thống và chuyển đến giảng viên chấm điểm.',
          type: 'success',
        });
      }
    } catch (err: any) {
      showAlert(err.message || 'Nộp bài thất bại', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Assignment (Instructor)
  const handleDeleteAssignment = async (assignmentId: string, title: string) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa bài tập',
      message: `Bạn có chắc chắn muốn xóa bài tập "${title}"? Hạn nộp trên lịch và cột điểm tương ứng trong sổ điểm cũng sẽ tự động được xóa.`,
      type: 'danger',
      confirmText: 'Xóa bài tập',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/assignments/${assignmentId}`, { method: 'DELETE' });
      if (res.success) {
        loadAssignments();
        showAlert('Đã xóa bài tập thành công!', 'success');
      } else {
        showAlert(res.message || 'Không thể xóa bài tập.', 'error');
      }
    } catch (err: any) {
      showAlert(err.message || 'Lỗi khi xóa bài tập.', 'error');
    }
  };

  // Delete Material
  const handleDeleteMaterial = async (materialId: string, name: string) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa tài liệu',
      message: `Bạn có chắc muốn xóa tài liệu "${name}"?`,
      type: 'danger',
      confirmText: 'Xóa tài liệu',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/courses/${courseId}/materials/${materialId}`, {
        method: 'DELETE'
      });
      if (res.success) {
        fetchCourse();
        showAlert('Đã xóa tài liệu thành công!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Không thể xóa tài liệu.', 'error');
    }
  };

  // Delete Quiz
  const handleDeleteQuiz = async (quizId: string, title: string) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa bài kiểm tra',
      message: `Bạn có chắc muốn xóa bài kiểm tra "${title}"?`,
      type: 'danger',
      confirmText: 'Xóa bài kiểm tra',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/courses/${courseId}/quizzes/${quizId}`, {
        method: 'DELETE'
      });
      if (res.success) {
        fetchCourse();
        showAlert('Đã xóa bài kiểm tra thành công!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Không thể xóa bài kiểm tra.', 'error');
    }
  };

  const handleReleaseQuizResults = async (quizId: string, title: string) => {
    const confirmed = await showConfirm({ title: 'Công bố điểm quiz', message: `Công bố điểm bài "${title}" cho sinh viên? Đáp án chi tiết vẫn được giữ kín.`, confirmText: 'Công bố điểm' });
    if (!confirmed) return;
    try {
      await fetchApi(`/quizzes/${quizId}/results/release`, { method: 'POST' });
      await fetchCourse();
      showAlert('Đã công bố điểm quiz cho sinh viên.', 'success');
    } catch (error: any) { showAlert(error.message || 'Không thể công bố điểm.', 'error'); }
  };

  // Add student by student code
  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentCode.trim()) return;

    setAddingStudent(true);
    try {
      const res = await fetchApi(`/enrollments/courses/${courseId}/add-student`, {
        method: 'POST',
        body: JSON.stringify({ studentCode: newStudentCode.trim() }),
      });

      if (res.success) {
        setNewStudentCode('');
        loadStudents();
        showAlert(res.message || 'Đã thêm học viên thành công!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Không thể thêm học viên.', 'error');
    } finally {
      setAddingStudent(false);
    }
  };

  // Remove student from course
  const handleRemoveStudent = async (studentId: string, name: string) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa học viên',
      message: `Bạn có chắc muốn xóa học viên "${name}" khỏi khóa học này?`,
      type: 'danger',
      confirmText: 'Xóa học viên',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/enrollments/courses/${courseId}/students/${studentId}`, {
        method: 'DELETE',
      });
      if (res.success) {
        loadStudents();
        showAlert('Đã xóa học viên khỏi khóa học!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Không thể xóa học viên.', 'error');
    }
  };

  // Delete lesson
  const handleDeleteLesson = async (lessonId: string, lessonTitle: string) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa bài học',
      message: `Bạn có chắc chắn muốn xóa bài học "${lessonTitle}"?`,
      type: 'danger',
      confirmText: 'Xóa bài học',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/lessons/${lessonId}`, { method: 'DELETE' });
      if (res.success) {
        fetchCourse();
        showAlert('Đã xóa bài học thành công!', 'success');
      } else {
        showAlert(res.message || 'Không thể xóa bài học.', 'error');
      }
    } catch (err: any) {
      showAlert(err.message || 'Đã có lỗi xảy ra.', 'error');
    }
  };

  // Memoized quizzes list (must be called unconditionally before early returns)
  const quizzesList = useMemo(() => {
    if (!course) return [];
    const map = new Map<string, any>();
    // Add quizzes from course.quizzes first (as they have full questions and _count)
    (course.quizzes || []).forEach((q: any) => {
      if (q && q.id) map.set(q.id, q);
    });
    // Add any quizzes from lessons if not already present
    (course.lessons || []).forEach((lesson: any) => {
      (lesson.quizzes || []).forEach((q: any) => {
        if (q && q.id && !map.has(q.id)) {
          map.set(q.id, q);
        }
      });
    });
    return Array.from(map.values());
  }, [course]);

  if (loading) {
    return <div className="text-center py-24 text-slate-400 font-semibold">Đang tải dữ liệu khóa học...</div>;
  }

  if (!course) {
    return <div className="text-center py-24 text-slate-500 font-bold">Không tìm thấy khóa học này.</div>;
  }

  // Materials & Quizzes counts
  const materialsList = course.materials || [];
  const assignmentsCount = assignments?.length || course._count?.assignments || 0;

  // Define tabs list
  const tabs = [
    { key: 'overview' as TabKey, label: 'Tổng quan', icon: BookOpen },
    { key: 'lessons' as TabKey, label: `Bài học (${course.lessons?.length || 0})`, icon: PlayCircle },
    { key: 'materials' as TabKey, label: `Tài liệu (${materialsList.length})`, icon: FolderDown },
    { key: 'assignments' as TabKey, label: `Bài tập (${assignmentsCount})`, icon: FileText },
    { key: 'quizzes' as TabKey, label: `Kiểm tra & Quiz (${quizzesList.length})`, icon: HelpCircle },
    ...(canManage ? [{ key: 'students' as TabKey, label: `Học viên (${course._count?.enrollments || 0})`, icon: Users }] : []),
    ...(canManage
      ? [{ key: 'grades' as TabKey, label: 'Sổ điểm lớp học', icon: Award }]
      : isEnrolled
      ? [{ key: 'grades' as TabKey, label: 'Điểm của tôi', icon: Award }]
      : []),
    { key: 'calendar' as TabKey, label: 'Lịch học', icon: CalendarIcon },
  ];

  // Define instructor ID fallback
  const instructorId = course.instructor?.id || course.instructor_id;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Course Banner Header */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-start gap-5">
          <img
            src={course.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80'}
            alt={course.title}
            className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl object-cover ring-2 ring-slate-100 flex-shrink-0 shadow-md"
          />
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-brand-50 text-brand-700 border border-brand-200">
                {course.category?.name || 'Khóa học'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                {course.level}
              </span>
              {course.is_private ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-600" />
                  Khóa học riêng tư
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1">
                  <Globe className="w-3 h-3 text-blue-600" />
                  Khóa học công khai
                </span>
              )}
              {course.course_code && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-900 text-white">
                  Mã môn: {course.course_code}
                </span>
              )}
              {isInstructor && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300 flex items-center gap-1">
                  <Shield className="w-3 h-3 text-amber-600" />
                  Khóa học của bạn (Giảng viên phụ trách)
                </span>
              )}
              {isAdmin && !isInstructor && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-800 border border-purple-300 flex items-center gap-1">
                  <Shield className="w-3 h-3 text-purple-600" />
                  Quyền Quản trị viên
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-snug">
              {course.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-medium">
              <span>
                Giảng viên:{' '}
                {instructorId ? (
                  <Link
                    href={`/profile/${instructorId}`}
                    className="font-bold text-slate-800 hover:text-brand-600 underline decoration-slate-300 underline-offset-2 transition-colors inline-flex items-center gap-1"
                  >
                    {course.instructor?.full_name || 'Chưa cập nhật'}
                    <ExternalLink className="w-3 h-3 text-slate-400" />
                  </Link>
                ) : (
                  <strong className="text-slate-800">{course.instructor?.full_name || 'Chưa cập nhật'}</strong>
                )}
              </span>
              <span>•</span>
              <span>{course.lessons?.length || 0} bài học</span>
              <span>•</span>
              <span>{course._count?.enrollments || 0} học viên</span>
            </div>
          </div>
        </div>

        {/* Header Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {canManage ? (
            <>
              <button
                onClick={() => setShowEditCourseModal(true)}
                className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-2xl transition-all flex items-center justify-center gap-1.5 text-xs shadow-2xs cursor-pointer"
              >
                <Edit3 className="w-4 h-4 text-slate-600" />
                Chỉnh Sửa Khóa Học
              </button>
              <button
                onClick={() => setActiveTab('calendar')}
                className="px-4 py-3 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-2xl transition-all flex items-center justify-center gap-1.5 text-xs border border-purple-200 shadow-2xs cursor-pointer"
              >
                <Video className="w-4 h-4 text-purple-600" />
                + Lịch Học Trực Tuyến
              </button>
              <Link
                href={`/courses/${courseId}/learn`}
                className="px-6 py-3.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-2xl shadow-md shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-xs"
              >
                <PlayCircle className="w-4 h-4" />
                Xem Nội Dung Bài Học
              </Link>
            </>
          ) : isEnrolled ? (
            <div className="flex items-center gap-3">
              {enrollment && (
                <div className="hidden sm:flex flex-col items-end justify-center px-3.5 py-2 bg-slate-50 border border-slate-200/80 rounded-2xl">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <span>Tiến độ:</span>
                    <span className="text-emerald-600 font-extrabold">{enrollment.progress_percentage || 0}%</span>
                  </div>
                  <div className="w-24 h-1.5 bg-slate-200 rounded-full mt-1 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, enrollment.progress_percentage || 0)}%` }}
                    />
                  </div>
                </div>
              )}
              <Link
                href={`/courses/${courseId}/learn`}
                className="px-6 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-md shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 text-xs"
              >
                <PlayCircle className="w-4 h-4" />
                Vào Học Bài Ngay
              </Link>
            </div>
          ) : course.is_private ? (
            <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 max-w-sm">
              <Lock className="w-4 h-4 text-amber-700 flex-shrink-0" />
              <span>
                <strong>Khóa học riêng tư:</strong> Chỉ học viên được giảng viên thêm vào danh sách lớp mới có thể tham gia học.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {course.lessons?.some((l: any) => l.is_preview) && (
                <Link
                  href={`/courses/${courseId}/learn?lessonId=${course.lessons.find((l: any) => l.is_preview)?.id}`}
                  className="px-5 py-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 font-bold rounded-2xl shadow-2xs transition-all flex items-center justify-center gap-2 text-xs"
                >
                  <PlayCircle className="w-4 h-4 text-emerald-600" />
                  Học Thử Miễn Phí
                </Link>
              )}
              <button
                onClick={handleEnroll}
                disabled={enrolling}
                className="px-6 py-3.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-2xl shadow-md shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-xs disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {enrolling ? 'Đang ghi danh...' : 'Đăng Ký Khóa Học'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Standard Multi-Tab Navigation Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-200">
        {tabs.map((tab) => {
          const IconComp = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center gap-2 flex-shrink-0 ${
                isActive
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80'
              }`}
            >
              <IconComp className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      <div className="space-y-6">
        {/* ========================================================================= */}
        {/* TAB 1: OVERVIEW */}
        {/* ========================================================================= */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-4">
                <h3 className="text-base font-black text-slate-900">Giới thiệu khóa học</h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {course.description || 'Chưa có mô tả chi tiết cho khóa học này.'}
                </p>
              </div>

              {/* Schedule Info */}
              {(course.start_date || course.end_date) && (
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
                    <CalendarIcon className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900">Thời gian diễn ra học phần</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {course.start_date ? new Date(course.start_date).toLocaleDateString('vi-VN') : 'Đang cập nhật'} -{' '}
                      {course.end_date ? new Date(course.end_date).toLocaleDateString('vi-VN') : 'Kết thúc học kỳ'}
                    </p>
                  </div>
                </div>
              )}

              {/* Course Schedule Preview Card */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <CalendarIcon className="w-4 h-4 text-brand-600" />
                    Lịch Học & Hoạt Động Cần Học
                  </h4>
                  <button
                    type="button"
                    onClick={() => setActiveTab('calendar')}
                    className="text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    Xem lịch & danh sách &rarr;
                  </button>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Xem chi tiết các buổi học trực tuyến (Jitsi Meet), hạn nộp bài tập và bài kiểm tra theo dạng Lịch tháng hoặc Dạng Danh sách từng buổi học.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('calendar')}
                    className="px-4 py-2.5 bg-slate-50 hover:bg-brand-50 text-slate-700 hover:text-brand-700 rounded-2xl border border-slate-200 text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-2xs"
                  >
                    <CalendarIcon className="w-4 h-4 text-brand-600" />
                    Mở Lịch Học Khóa Học (Dạng Lịch & Danh Sách)
                  </button>
                </div>
              </div>
            </div>

            {/* Instructor Info & Stats */}
            <div className="space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">Giảng viên hướng dẫn</h3>
                  {instructorId && (
                    <Link
                      href={`/profile/${instructorId}`}
                      className="text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline flex items-center gap-1"
                    >
                      Xem hồ sơ &rarr;
                    </Link>
                  )}
                </div>

                {instructorId ? (
                  <Link
                    href={`/profile/${instructorId}`}
                    className="flex items-center gap-4 p-3 -m-3 rounded-2xl hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-all group cursor-pointer"
                    title={`Xem hồ sơ của ${course.instructor?.full_name || 'giảng viên'}`}
                  >
                    <img
                      src={
                        course.instructor?.avatar_url ||
                        `https://ui-avatars.com/api/?name=${encodeURIComponent(
                          course.instructor?.full_name || 'GV'
                        )}&background=random`
                      }
                      alt={course.instructor?.full_name}
                      className="w-14 h-14 rounded-2xl object-cover ring-2 ring-brand-500/20 group-hover:ring-brand-500 group-hover:scale-105 transition-all shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-bold text-slate-900 group-hover:text-brand-600 transition-colors flex items-center gap-1">
                        <span className="truncate">{course.instructor?.full_name}</span>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">{course.instructor?.email}</p>
                      <span className="inline-block mt-2 text-[11px] font-semibold text-brand-600 group-hover:underline">
                        Bấm để xem hồ sơ và các môn giảng dạy &rarr;
                      </span>
                    </div>
                  </Link>
                ) : (
                  <div className="flex items-center gap-4">
                    <img
                      src={
                        course.instructor?.avatar_url ||
                        `https://ui-avatars.com/api/?name=${encodeURIComponent(
                          course.instructor?.full_name || 'GV'
                        )}&background=random`
                      }
                      alt={course.instructor?.full_name}
                      className="w-14 h-14 rounded-2xl object-cover ring-2 ring-brand-500/20 shrink-0"
                    />
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{course.instructor?.full_name}</h4>
                      <p className="text-xs text-slate-500 mt-0.5">{course.instructor?.email}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: LESSONS */}
        {/* ========================================================================= */}
        {activeTab === 'lessons' && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <PlayCircle className="w-5 h-5 text-brand-600" />
                  Chương trình bài học chi tiết ({course.lessons?.length || 0} bài)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Lộ trình học tập từng chuyên đề học phần</p>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingLesson(null);
                    setShowLessonModal(true);
                  }}
                  className="px-4 py-2.5 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-brand-500/20 flex items-center gap-2 transition-all hover:scale-[1.02]"
                >
                  <Plus className="w-4 h-4" />
                  + Thêm Bài Học Mới
                </button>
              )}
            </div>

            {(!course.lessons || course.lessons.length === 0) ? (
              <div className="py-14 px-4 text-center rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50/50 space-y-3 mt-2">
                <div className="w-14 h-14 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto border border-brand-200 shadow-2xs">
                  <PlayCircle className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-black text-slate-800">Khóa học hiện chưa có bài học nào</h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {canManage
                      ? 'Hãy bắt đầu thiết lập lộ trình giảng dạy bằng cách thêm bài học đầu tiên với trình soạn thảo giáo án Word chi tiết.'
                      : 'Giảng viên đang trong quá trình biên soạn và cập nhật các bài học cho học phần này.'}
                  </p>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLesson(null);
                      setShowLessonModal(true);
                    }}
                    className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-xl shadow-md shadow-brand-500/20 inline-flex items-center gap-1.5 transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    + Thêm Bài Học Đầu Tiên
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 pt-2">
                {course.lessons.map((lesson: any, index: number) => (
                  <div
                    key={lesson.id}
                    className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-xl bg-white text-slate-700 flex items-center justify-center text-xs font-black shadow-2xs border border-slate-200">
                        {index + 1}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900">{lesson.title}</h4>
                          {lesson.is_preview && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Học thử
                            </span>
                          )}
                        </div>
                        {lesson.summary && (
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{lesson.summary}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {lesson.quizzes?.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          <HelpCircle className="w-3 h-3" /> Quiz
                        </span>
                      )}
                      {canManage ? (
                        <Link
                          href={`/courses/${courseId}/learn?lessonId=${lesson.id}`}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 transition-colors flex items-center gap-1 shadow-xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem bài giảng
                        </Link>
                      ) : isEnrolled ? (
                        <Link
                          href={`/courses/${courseId}/learn?lessonId=${lesson.id}`}
                          className="px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 transition-colors flex items-center gap-1 shadow-sm"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          Học bài
                        </Link>
                      ) : lesson.is_preview ? (
                        <Link
                          href={`/courses/${courseId}/learn?lessonId=${lesson.id}`}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors flex items-center gap-1 shadow-sm"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          Học thử ngay
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={handleEnroll}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 text-xs font-bold transition-colors flex items-center gap-1 border border-slate-200 cursor-pointer"
                          title="Bài học bị khóa. Vui lòng đăng ký khóa học để học bài này."
                        >
                          <Lock className="w-3.5 h-3.5 text-slate-400" />
                          Chưa mở khóa
                        </button>
                      )}

                      {canManage && (
                        <div className="flex items-center gap-1 border-l border-slate-200 pl-2 ml-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLesson(lesson);
                              setShowLessonModal(true);
                            }}
                            className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors text-xs font-bold"
                            title="Sửa bài học"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLesson(lesson.id, lesson.title)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors text-xs font-bold"
                            title="Xóa bài học"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: MATERIALS */}
        {/* ========================================================================= */}
        {activeTab === 'materials' && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <FolderDown className="w-5 h-5 text-brand-600" />
                  Tài Liệu & Giáo Trình Môn Học ({materialsList.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Tải về slide bài giảng, đề cương PDF và mã nguồn mẫu</p>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() => setShowAddMaterialModal(true)}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-brand-500/20 flex items-center gap-1.5 transition-all shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  + Thêm Tài Liệu Mới
                </button>
              )}
            </div>

            {materialsList.length === 0 ? (
              <div className="py-14 text-center text-slate-400 text-xs">
                Khóa học hiện chưa có tài liệu nào được tải lên.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {materialsList.map((m: any) => (
                  <div
                    key={m.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-start justify-between gap-3 hover:border-slate-300 transition-all group"
                  >
                    <div className="flex items-start gap-3 overflow-hidden">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="overflow-hidden">
                        <h4 className="text-xs font-bold text-slate-900 truncate" title={m.file_name}>
                          {m.file_name}
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {new Date(m.uploaded_at).toLocaleDateString('vi-VN')} • Định dạng: {m.file_type?.toUpperCase()}
                        </p>
                        <a
                          href={m.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          className="inline-flex items-center gap-1 mt-2 text-[11px] font-bold text-brand-600 hover:text-brand-700 hover:underline"
                        >
                          <Download className="w-3 h-3" />
                          Tải xuống tệp
                        </a>
                      </div>
                    </div>

                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMaterial(m.id, m.file_name)}
                        className="text-slate-400 hover:text-rose-600 p-1 transition-colors"
                        title="Xóa tài liệu"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: ASSIGNMENTS */}
        {/* ========================================================================= */}
        {activeTab === 'assignments' && (
          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-brand-600" />
                  Danh Sách Bài Tập Học Phần
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Nộp bài tập đúng hạn để được tính điểm học phần</p>
              </div>

              {canManage && (
                <button
                  onClick={() => setShowAddAssignmentModal(true)}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-brand-500/20 transition-all flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Tạo Bài Tập Mới
                </button>
              )}
            </div>

            {loadingAssignments ? (
              <div className="text-center py-16 text-slate-400 text-xs">Đang tải danh sách bài tập...</div>
            ) : assignments.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400 text-xs">
                Chưa có bài tập nào được giao cho khóa học này.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {assignments.map((a) => {
                  const mySub = a.my_submission;
                  const isSubmitted = !!mySub;
                  const isGraded = mySub && mySub.score !== null;

                  return (
                    <div
                      key={a.id}
                      className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-4 flex flex-col justify-between hover:border-slate-300 transition-all"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                            Thang {a.max_score} điểm • Trọng số {a.weight}%
                          </span>

                          {/* Status Badge for Student */}
                          {!canManage && (
                            <>
                              {isGraded ? (
                                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Đã chấm: {mySub.score}/{a.max_score}
                                </span>
                              ) : isSubmitted ? (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                  Đã nộp bài
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                  Chưa nộp
                                </span>
                              )}
                            </>
                          )}

                          {/* Stats Badges for Instructor */}
                          {canManage && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                {a.submissions_count || 0}/{a.total_enrolled || 0} đã nộp
                              </span>
                              {(a.pending_count || 0) > 0 && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                  {a.pending_count} chờ chấm
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <h4 className="text-sm font-black text-slate-900">{a.title}</h4>
                        {a.description && (
                          <p className="text-xs text-slate-600 line-clamp-2">{a.description}</p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                        <span className="text-slate-500 font-medium">
                          Hạn chót: <strong className="text-slate-700">{new Date(a.due_date).toLocaleDateString('vi-VN')}</strong>
                        </span>

                        {/* Actions */}
                        {canManage ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setGradingAssignment(a)}
                              className="px-3.5 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold rounded-xl border border-brand-200 transition-colors flex items-center gap-1.5 text-xs shadow-2xs"
                            >
                              <FileCheck className="w-3.5 h-3.5" />
                              Xem Bài Nộp & Chấm Điểm
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAssignment(a.id, a.title)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-transparent hover:border-rose-200"
                              title="Xóa bài tập"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setShowSubmitModal(a);
                              setSubmitContent(mySub?.content || '');
                              const existingUrl = mySub?.file_url || '';
                              setSubmitFileUrl(existingUrl);
                              const derivedName = existingUrl ? decodeURIComponent(existingUrl.split('/').pop()?.split('?')[0] || '') : '';
                              setSubmitFileName(derivedName || (existingUrl ? 'Tệp bài nộp đã đính kèm' : ''));
                              setSubmitFileUploadError(null);
                            }}
                            className="px-3.5 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold rounded-xl border border-brand-200 transition-colors flex items-center gap-1 text-xs"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {isSubmitted ? 'Cập nhật bài nộp' : 'Nộp bài'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: QUIZZES */}
        {/* ========================================================================= */}
        {activeTab === 'quizzes' && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-brand-600" />
                  Kiểm Tra & Đánh Giá Năng Lực (Quiz) ({quizzesList.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Hệ thống câu hỏi trắc nghiệm tự động chấm điểm và đo lường sự tiến bộ</p>
              </div>

              {canManage && (
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/courses/${courseId}/quizzes/new`}
                    className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-brand-500/20 flex items-center gap-1.5 transition-all shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Tạo quiz mới
                  </Link>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {quizzesList.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Khóa học hiện chưa có bài kiểm tra trắc nghiệm.
                </div>
              ) : (
                quizzesList.map((q: any) => {
                  const display = getCourseQuizDisplay(quizAvailability[q.id]);
                  return (
                  <div
                    key={q.id}
                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${!canManage && display.kind === 'locked' ? 'border-slate-200 bg-slate-100/70' : !canManage && display.kind === 'retake' ? 'border-blue-200 bg-blue-50/40' : !canManage && display.kind === 'resume' ? 'border-amber-200 bg-amber-50/40' : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'}`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">{q.title}</h4>
                        {!canManage && display.badge && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${display.kind === 'locked' ? 'bg-slate-200 text-slate-700' : display.kind === 'resume' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700'}`}>{display.badge}</span>}
                        {q.is_ai_generated && (
                          <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700 border border-purple-200 flex items-center gap-1">
                            <Sparkles className="w-2.5 h-2.5" /> AI
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Thời gian: {q.time_limit || 15} phút • Điểm đạt: {q.pass_percentage || 60}% • {q.question_limit ? Math.min(q.question_limit, q._count?.questions || q.question_limit) : q.questions?.length || q._count?.questions || 0} câu hỏi
                      </p>
                      {!canManage && display.explanation && <p className="text-[11px] text-slate-500 mt-1">{display.explanation}</p>}
                    </div>

                    <div className="flex items-center gap-2">
                      {canManage && (
                        <>
                          {q.status === 'PUBLISHED' && q.result_visibility === 'HIDDEN' && !q.grades_released_at && <button type="button" onClick={() => void handleReleaseQuizResults(q.id, q.title)} className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-700">Công bố điểm</button>}
                          <button
                            type="button"
                            onClick={() => setGradingQuiz(q)}
                            className="p-2 text-slate-400 hover:text-indigo-600 rounded-xl hover:bg-indigo-50 transition-colors"
                            title="Xem và chấm bài làm"
                          >
                            <FileCheck className="w-4 h-4" />
                          </button>
                          <Link
                            href={`/courses/${courseId}/quizzes/${q.id}/edit`}
                            className="p-2 text-slate-400 hover:text-amber-600 rounded-xl hover:bg-amber-50 transition-colors"
                            title="Chỉnh sửa bài kiểm tra"
                          >
                            <Edit3 className="w-4 h-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuiz(q.id, q.title)}
                            className="p-2 text-slate-400 hover:text-rose-600 rounded-xl hover:bg-rose-50 transition-colors"
                            title="Xóa bài kiểm tra"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}

                      {canManage ? (
                        <button
                          onClick={() => router.push(`/courses/${courseId}/quiz/${q.id}`)}
                          className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Xem Trước Đề Thi</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!display.canStart}
                          onClick={() => display.kind === 'resume' ? router.push(`/courses/${courseId}/quiz/${q.id}`) : setQuizToStart(q)}
                          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${display.canStart ? 'bg-brand-600 hover:bg-brand-700 text-white shadow-sm cursor-pointer' : 'bg-slate-200 text-slate-600 cursor-not-allowed'}`}
                        >
                          <span>{display.action}</span>
                          {display.canStart && <ArrowRight className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: STUDENTS (INSTRUCTOR / ADMIN ONLY) */}
        {/* ========================================================================= */}
        {activeTab === 'students' && canManage && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-brand-600" />
                  Danh Sách Học Viên Đã Ghi Danh ({studentsList.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Quản lý và thêm học viên chính thức theo Mã sinh viên (MSSV)</p>
              </div>

              {/* Add single student form */}
              <form onSubmit={handleAddStudent} className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  placeholder="Nhập MSSV (VD: 22692271)"
                  value={newStudentCode}
                  onChange={(e) => setNewStudentCode(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
                <button
                  type="submit"
                  disabled={addingStudent}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-xl shadow-sm flex-shrink-0"
                >
                  {addingStudent ? 'Đang thêm...' : '+ Thêm Học Viên'}
                </button>
              </form>
            </div>

            {/* Students Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3.5 px-4">Học Viên</th>
                    <th className="py-3.5 px-4 text-center">MSSV</th>
                    <th className="py-3.5 px-4 text-center">Ngày Ghi Danh</th>
                    <th className="py-3.5 px-4 text-center">Tiến Độ Học</th>
                    <th className="py-3.5 px-4 text-center">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentsList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 font-medium">
                        Khóa học chưa có học viên nào.
                      </td>
                    </tr>
                  ) : (
                    studentsList.map((item: any) => (
                      <tr key={item.enrollmentId} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <Link href={`/profile/${item.student?.id}`} className="shrink-0">
                              <img
                                src={item.student?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.student?.full_name || 'SV')}`}
                                alt={item.student?.full_name}
                                className="w-8 h-8 rounded-lg object-cover hover:ring-2 hover:ring-brand-500 transition-all"
                              />
                            </Link>
                            <div>
                              <Link
                                href={`/profile/${item.student?.id}`}
                                className="font-bold text-slate-900 hover:text-brand-600 transition-colors block"
                              >
                                {item.student?.full_name}
                              </Link>
                              <span className="text-[10px] text-slate-500">{item.student?.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-700">
                          {item.student?.student_code || '--'}
                        </td>
                        <td className="py-3.5 px-4 text-center text-slate-500">
                          {new Date(item.enrolledAt).toLocaleDateString('vi-VN')}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="font-bold text-brand-600">{item.progressPercentage}%</span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <button
                            onClick={() => handleRemoveStudent(item.student?.id, item.student?.full_name)}
                            className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Xóa học viên khỏi lớp"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 7: GRADES (GRADEBOOK) */}
        {/* ========================================================================= */}
        {activeTab === 'grades' && (
          <GradebookView courseId={courseId} courseTitle={course?.title} />
        )}

        {/* ========================================================================= */}
        {/* TAB 8: CALENDAR */}
        {/* ========================================================================= */}
        {activeTab === 'calendar' && (
          <CalendarView courseId={courseId} canManage={canManage} />
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL: STUDENT SUBMIT ASSIGNMENT */}
      {/* ========================================================================= */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900">Nộp Bài Tập</h3>
                <p className="text-xs text-slate-500">{showSubmitModal.title}</p>
              </div>
              <button
                onClick={handleCloseSubmitModal}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAssignment} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Nội dung bài làm / Lời giải</label>
                <textarea
                  rows={4}
                  placeholder="Ghi chú câu trả lời, lời giải hoặc tóm tắt nội dung bài nộp..."
                  value={submitContent}
                  onChange={(e) => setSubmitContent(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs"
                />
              </div>

              {/* Submission File Upload Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-slate-700">Tệp bài nộp đính kèm</label>
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setSubmitFileMode('upload')}
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        submitFileMode === 'upload'
                          ? 'bg-white text-slate-900 shadow-2xs font-bold'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Tải tệp lên
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmitFileMode('url')}
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        submitFileMode === 'url'
                          ? 'bg-white text-slate-900 shadow-2xs font-bold'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Dán link ngoài
                    </button>
                  </div>
                </div>

                {submitFileUploadError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{submitFileUploadError}</span>
                  </div>
                )}

                {submitFileMode === 'upload' ? (
                  <div>
                    {submitFileUrl ? (
                      <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate text-xs">
                              {submitFileName || 'Tệp bài nộp đã đính kèm'}
                            </p>
                            <a
                              href={submitFileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-emerald-700 hover:underline flex items-center gap-1 mt-0.5"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Xem tệp đã tải lên
                            </a>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSubmitFileUrl('');
                            setSubmitFileName('');
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100 transition-colors"
                          title="Xóa tệp"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div
                        onClick={() => !uploadingSubmitFile && submissionFileInputRef.current?.click()}
                        onDragOver={handleSubmissionDragOver}
                        onDragEnter={handleSubmissionDragOver}
                        onDragLeave={handleSubmissionDragLeave}
                        onDrop={handleSubmissionDrop}
                        className={`border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
                          uploadingSubmitFile
                            ? 'border-brand-300 bg-brand-50/30 cursor-wait'
                            : submitFileIsDragging
                            ? 'border-brand-600 bg-brand-50 scale-[1.01] ring-4 ring-brand-500/10'
                            : 'border-slate-200 hover:border-brand-400 hover:bg-slate-50/80'
                        }`}
                      >
                        <input
                          ref={submissionFileInputRef}
                          type="file"
                          className="hidden"
                          disabled={uploadingSubmitFile}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadSubmissionFile(f);
                          }}
                        />
                        {uploadingSubmitFile ? (
                          <>
                            <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
                            <span className="font-bold text-brand-700 text-xs">Đang tải tệp bài làm lên Cloudinary...</span>
                          </>
                        ) : (
                          <>
                            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors ${
                              submitFileIsDragging ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600'
                            }`}>
                              <UploadCloud className="w-5 h-5" />
                            </div>
                            <span className="font-bold text-slate-800 text-xs">
                              {submitFileIsDragging ? 'Thả tệp bài làm vào đây ngay...' : 'Bấm để tải tệp lên hoặc kéo thả vào đây'}
                            </span>
                            <span className="text-[11px] text-slate-400 font-medium">Hỗ trợ PDF, DOCX, ZIP, JPG, PNG... (Tối đa 50MB)</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <input
                      type="url"
                      placeholder="https://drive.google.com/... hoặc https://github.com/..."
                      value={submitFileUrl}
                      onChange={(e) => setSubmitFileUrl(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs font-mono"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">Đường dẫn liên kết bài làm từ Google Drive, GitHub hoặc tài liệu trực tuyến</p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleCloseSubmitModal}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingSubmitFile}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Đang nộp bài...
                    </>
                  ) : (
                    'Xác Nhận Nộp Bài'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: INSTRUCTOR CREATE ASSIGNMENT */}
      {/* ========================================================================= */}
      {showAddAssignmentModal && (
        <CreateAssignmentModal
          isOpen={showAddAssignmentModal}
          onClose={() => setShowAddAssignmentModal(false)}
          courseId={courseId}
          onAssignmentCreated={() => {
            loadAssignments();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: INSTRUCTOR SUBMISSIONS & GRADING */}
      {/* ========================================================================= */}
      {gradingAssignment && (
        <AssignmentSubmissionsModal
          isOpen={!!gradingAssignment}
          onClose={() => setGradingAssignment(null)}
          assignment={gradingAssignment}
          onGraded={() => {
            loadAssignments();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: INSTRUCTOR EDIT COURSE */}
      {/* ========================================================================= */}
      {showEditCourseModal && (
        <EditCourseModal
          isOpen={showEditCourseModal}
          onClose={() => setShowEditCourseModal(false)}
          course={course}
          onCourseUpdated={(updated) => {
            setCourse((prev: any) => ({ ...prev, ...updated }));
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: INSTRUCTOR ADD MATERIAL */}
      {/* ========================================================================= */}
      {showAddMaterialModal && (
        <AddMaterialModal
          isOpen={showAddMaterialModal}
          onClose={() => setShowAddMaterialModal(false)}
          courseId={courseId}
          onMaterialAdded={() => {
            fetchCourse();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: LESSON (CREATE / EDIT) */}
      {/* ========================================================================= */}
      {showLessonModal && (
        <LessonModal
          isOpen={showLessonModal}
          onClose={() => {
            setShowLessonModal(false);
            setEditingLesson(null);
          }}
          courseId={courseId}
          lesson={editingLesson}
          onSuccess={() => {
            fetchCourse();
          }}
        />
      )}

      {gradingQuiz && <QuizAttemptsGradingModal quiz={gradingQuiz} onClose={() => setGradingQuiz(null)} />}

      {/* ========================================================================= */}
      {/* MODAL: QUIZ START CONFIRMATION */}
      {/* ========================================================================= */}
      <QuizStartConfirmModal
        isOpen={Boolean(quizToStart)}
        onClose={() => setQuizToStart(null)}
        onConfirm={() => {
          if (quizToStart) {
            const qId = quizToStart.id;
            setQuizToStart(null);
            if (typeof window !== 'undefined') {
              try {
                sessionStorage.setItem('pre_confirmed_quiz', qId);
              } catch {
                // ignore
              }
            }
            router.push(`/courses/${courseId}/quiz/${qId}?confirmed=true`);
          }
        }}
        quiz={quizToStart}
        courseTitle={course?.title}
      />
    </div>
  );
}
