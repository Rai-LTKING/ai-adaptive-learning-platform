'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { PillTabs, SkeletonList, SkeletonPage } from '../../../components/ui';
import { courseLevelLabel, dueLabel, dueUrgency } from '@khoaluanlms/ui-semantics';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useAuth } from '../../../lib/auth-context';
import { trackClientEvent } from '../../../lib/learning-tracker';
import { useModal } from '../../../lib/modal-context';
import { fetchApi } from '../../../lib/api';
import { isCancelledError, useQueryClient } from '@tanstack/react-query';
import { courseQuery, enrollStatusQuery, qk } from '../../../lib/queries';
import { notify } from '../../../lib/notify';
import { preloadWhenIdle } from '../../../lib/idle-preload';
import { quizOverviewHref, type CourseQuizAvailability } from '../../../lib/course-quiz-status';
import {
  formatDateTime,
  groupCourseContent,
  mergeCourseQuizzes,
  nextLessonId as findNextLessonId,
  upcomingDeadlines,
} from '../../../lib/course-structure';
import CourseCurriculum, { type CurriculumActions } from '../../../components/course/CourseCurriculum';
import AssignmentSubmitModal from '../../../components/course/AssignmentSubmitModal';
import { AssignmentRow, QuizRow, type AssignmentItem, type MaterialItem, type QuizItem } from '../../../components/course/CourseItemRows';
import type { LessonOption } from '../../../components/course/LessonPicker';
import {
  BarChart3,
  BookOpen,
  Users,
  PlayCircle,
  HelpCircle,
  Shield,
  Sparkles,
  FileText,
  Calendar as CalendarIcon,
  Award,
  FolderOpen,
  Plus,
  Trash2,
  ExternalLink,
  Edit3,
  Video,
  Lock,
  Globe,
  ChevronRight,
  Layers,
  ClipboardCheck,
  CalendarClock,
  ArrowRight,
} from 'lucide-react';
import CourseSearchBox from '../../../components/ai/CourseSearchBox';

// Tab nặng (biểu đồ, lịch, sổ điểm) và các modal chỉ giảng viên dùng (trình soạn bài, chấm bài) được tải khi mở,
// sinh viên vào trang khóa học không phải tải phần mã đó.
const CalendarView = dynamic(() => import('../../../components/CalendarView'), { ssr: false, loading: () => <SkeletonList count={3} /> });
const GradebookView = dynamic(() => import('../../../components/GradebookView'), { ssr: false, loading: () => <SkeletonList count={3} /> });
const AssignmentSubmissionsModal = dynamic(() => import('../../../components/AssignmentSubmissionsModal'), { ssr: false, loading: () => null });
const EditCourseModal = dynamic(() => import('../../../components/EditCourseModal'), { ssr: false, loading: () => null });
const AddMaterialModal = dynamic(() => import('../../../components/AddMaterialModal'), { ssr: false, loading: () => null });
const LessonModal = dynamic(() => import('../../../components/LessonModal'), { ssr: false, loading: () => null });
const CreateAssignmentModal = dynamic(() => import('../../../components/CreateAssignmentModal'), { ssr: false, loading: () => null });
const QuizAttemptsGradingModal = dynamic(() => import('../../../components/QuizAttemptsGradingModal'), { ssr: false, loading: () => null });
const CourseAnalyticsTab = dynamic(() => import('../../../components/analytics/CourseAnalyticsTab'), { ssr: false, loading: () => <SkeletonList count={3} /> });

type TabKey = 'overview' | 'content' | 'tasks' | 'students' | 'analytics' | 'grades' | 'calendar';

/** Giữ tương thích link cũ (?tab=lessons|materials|assignments|quizzes) sau khi gộp tab. */
function normalizeTab(value: string | null): TabKey | null {
  if (!value) return null;
  if (value === 'lessons' || value === 'materials') return 'content';
  if (value === 'assignments' || value === 'quizzes') return 'tasks';
  return ['overview', 'content', 'tasks', 'students', 'analytics', 'grades', 'calendar'].includes(value) ? (value as TabKey) : null;
}

const ASSIGNMENT_ACTIONS = ['submit', 'grade', 'submissions', 'view_submissions'];

export default function CourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // Tab Lịch / Sổ điểm tải lười: tải sẵn mã khi rảnh để bấm tab là hiện ngay.
  useEffect(() => preloadWhenIdle([() => import('../../../components/CalendarView'), () => import('../../../components/GradebookView')]), []);
  const { showAlert, showConfirm } = useModal();
  const courseId = params?.id as string;

  const [activeTab, setActiveTab] = useState<TabKey>(normalizeTab(searchParams.get('tab')) || 'overview');

  const [course, setCourse] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [enrollment, setEnrollment] = useState<any>(null);
  const [quizAvailability, setQuizAvailability] = useState<Record<string, CourseQuizAvailability>>({});
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [enrolling, setEnrolling] = useState(false);

  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);

  // Modals
  const [submitTarget, setSubmitTarget] = useState<AssignmentItem | null>(null);
  const [assignmentModalLesson, setAssignmentModalLesson] = useState<{ lessonId: string | null } | null>(null);
  const [materialModalLesson, setMaterialModalLesson] = useState<{ lessonId: string | null } | null>(null);
  const [gradingAssignment, setGradingAssignment] = useState<any | null>(null);
  const [showEditCourseModal, setShowEditCourseModal] = useState(false);
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState<any | null>(null);
  const [gradingQuiz, setGradingQuiz] = useState<any | null>(null);

  // Students tab states (Instructor/Admin)
  const [studentsList, setStudentsList] = useState<any[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [newStudentCode, setNewStudentCode] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  const isInstructor = user?.role === 'INSTRUCTOR' && course?.instructor_id === user?.id;
  const isAdmin = user?.role === 'ADMIN';
  const canManage = isInstructor || isAdmin;

  const loadAssignments = async () => {
    // Danh sách bài tập cần đăng nhập: khách chỉ xem số lượng trong thông tin khóa, không gọi API (tránh 401 thừa).
    if (!user) {
      setAssignments([]);
      return;
    }
    setLoadingAssignments(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/assignments`);
      if (res.success && res.data) setAssignments(res.data.assignments || []);
    } catch (err: any) {
      // 403 = chưa ghi danh / không dạy khóa này: không phải lỗi cần báo.
      if (err?.status !== 401 && err?.status !== 403) console.error('Lỗi khi tải bài tập:', err);
    } finally {
      setLoadingAssignments(false);
    }
  };

    /** Áp dữ liệu khóa học + trạng thái ghi danh vào trang (dùng cho cả bản cache lẫn bản mới). */
  const applyCourse = async (res: any, enrollCheck: any, fresh: boolean) => {
    if (res?.success) {
      // Sao chép: không sửa đối tượng đang nằm trong cache dùng chung.
      const loadedCourse = { ...res.data.course };
      const ownsCourse = user?.role === 'ADMIN' || (user?.role === 'INSTRUCTOR' && loadedCourse.instructor_id === user.id);
      if (ownsCourse && fresh) {
        try {
          const quizResponse = await fetchApi(`/courses/${courseId}/quizzes`);
          loadedCourse.quizzes = quizResponse.data.quizzes || [];
        } catch {
          // Course details remain usable even if the management-only quiz request fails.
        }
      }
      if (!ownsCourse || fresh) setCourse(loadedCourse);
    }
    if (enrollCheck?.success) {
      setIsEnrolled(enrollCheck.data.isEnrolled);
      setEnrollment(enrollCheck.data.enrollment || null);
      if (fresh && enrollCheck.data.isEnrolled && !enrollCheck.data.canManage) {
        trackClientEvent({ event_type: 'COURSE_VIEW', course_id: courseId, entity_id: courseId });
      }
      setQuizAvailability(enrollCheck.data.quizAvailability || {});
      setCompletedLessonIds(new Set(enrollCheck.data.completedLessonIds || []));
    }
  };

  /**
   * Tải khóa học. Lần mở trang: nếu đã có trong cache (vừa xem, hoặc tải trước khi rê chuột vào thẻ) thì hiện ngay,
   * rồi luôn lấy bản mới ở nền. Gọi lại sau khi sửa/xóa nội dung để thấy thay đổi.
   */
  const fetchCourse = async (attempt = 0): Promise<void> => {
    try {
      const cachedCourse = queryClient.getQueryData(qk.course(courseId));
      if (cachedCourse) {
        await applyCourse(cachedCourse, user ? queryClient.getQueryData(qk.enrollStatus(courseId)) : null, false);
        setLoading(false);
      }
      const [res, enrollCheck] = await Promise.all([
        queryClient.fetchQuery({ ...courseQuery(courseId), staleTime: 0 }),
        user ? queryClient.fetchQuery({ ...enrollStatusQuery(courseId), staleTime: 0 }).catch(() => null) : Promise.resolve(null),
      ]);
      loadAssignments();
      await applyCourse(res, enrollCheck, true);
    } catch (err) {
      // Request bị hủy (bộ nhớ đệm vừa được làm mới khi phiên đăng nhập khôi phục) không có nghĩa là khóa học không tồn tại:
      // tải lại thay vì để trang rơi vào "Không tìm thấy khóa học này".
      if (isCancelledError(err) && attempt < 2) return fetchCourse(attempt + 1);
      console.error(err);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (courseId) fetchCourse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, user]);

  // Đồng bộ tab / hành động từ URL (link thông báo, lịch học...)
  useEffect(() => {
    const tab = normalizeTab(searchParams.get('tab'));
    if (tab) setActiveTab(tab);
    if (ASSIGNMENT_ACTIONS.includes(searchParams.get('action') || '')) setActiveTab('tasks');
  }, [searchParams]);

  useEffect(() => {
    const action = searchParams.get('action');
    const targetId = searchParams.get('assignmentId');
    if (!action || !ASSIGNMENT_ACTIONS.includes(action) || !targetId || assignments.length === 0) return;
    const found = assignments.find((assignment) => assignment.id === targetId);
    if (!found) return;
    if (canManage) setGradingAssignment(found);
    else if (action === 'submit') setSubmitTarget(found);
  }, [searchParams, assignments, canManage]);

  // Link "chấm quiz" (VD từ danh sách bài chờ chấm trên dashboard giảng viên): mở thẳng modal chấm.
  useEffect(() => {
    if (searchParams.get('action') !== 'grade-quiz' || !canManage) return;
    const quizId = searchParams.get('quizId');
    const found = (course?.quizzes || []).find((quiz: any) => quiz.id === quizId);
    if (!found) return;
    setActiveTab('tasks');
    setGradingQuiz(found);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('action');
      url.searchParams.delete('quizId');
      window.history.replaceState(null, '', url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : ''));
    }
  }, [searchParams, course, canManage]);

  const clearActionParams = () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('action');
    url.searchParams.delete('assignmentId');
    window.history.replaceState(null, '', url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : ''));
  };

  const loadStudents = async () => {
    setLoadingStudents(true);
    try {
      const res = await fetchApi(`/enrollments/courses/${courseId}/students`);
      if (res.success && res.data) setStudentsList(res.data.students || []);
    } catch (err) {
      console.error('Lỗi khi tải danh sách học viên:', err);
    } finally {
      setLoadingStudents(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'tasks') loadAssignments();
    if (activeTab === 'students' && canManage) loadStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    if (course?.is_private) {
      showAlert('Đây là khóa học riêng tư. Chỉ học viên được giảng viên thêm vào lớp mới có thể tham gia.', 'info');
      return;
    }
    setEnrolling(true);
    try {
      const res = await fetchApi(`/enrollments/${courseId}`, { method: 'POST' });
      if (res.success) {
        setIsEnrolled(true);
        notify.success('Đã ghi danh khóa học');
        // Xóa cache trạng thái ghi danh trước khi sang trang học (trang học đọc cache dùng chung).
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: qk.enrollStatus(courseId) }),
          queryClient.invalidateQueries({ queryKey: qk.course(courseId) }),
          queryClient.invalidateQueries({ queryKey: ['my-courses'] }),
        ]);
        router.push(`/courses/${courseId}/learn`);
      }
    } catch (err: any) {
      showAlert(err.message || 'Ghi danh thất bại', 'error');
    } finally {
      setEnrolling(false);
    }
  };

  const confirmAndRun = async (options: { title: string; message: string; confirmText: string }, run: () => Promise<any>, success: string) => {
    const confirmed = await showConfirm({ ...options, type: 'danger' });
    if (!confirmed) return;
    try {
      await run();
      showAlert(success, 'success');
    } catch (err: any) {
      showAlert(err.message || 'Đã có lỗi xảy ra.', 'error');
    }
  };

  const handleDeleteAssignment = (assignment: AssignmentItem) =>
    confirmAndRun(
      { title: 'Xác nhận xóa bài tập', message: `Xóa bài tập "${assignment.title}"? Hạn nộp trên lịch và cột điểm tương ứng trong sổ điểm cũng sẽ bị xóa.`, confirmText: 'Xóa bài tập' },
      async () => { await fetchApi(`/assignments/${assignment.id}`, { method: 'DELETE' }); await loadAssignments(); },
      'Đã xóa bài tập thành công!',
    );

  const handleDeleteMaterial = (material: MaterialItem) =>
    confirmAndRun(
      { title: 'Xác nhận xóa tài liệu', message: `Bạn có chắc muốn xóa tài liệu "${material.file_name}"?`, confirmText: 'Xóa tài liệu' },
      async () => { await fetchApi(`/courses/${courseId}/materials/${material.id}`, { method: 'DELETE' }); await fetchCourse(); },
      'Đã xóa tài liệu thành công!',
    );

  const handleDeleteQuiz = (quiz: QuizItem) =>
    confirmAndRun(
      { title: 'Xác nhận xóa bài kiểm tra', message: `Bạn có chắc muốn xóa bài kiểm tra "${quiz.title}"?`, confirmText: 'Xóa bài kiểm tra' },
      async () => { await fetchApi(`/courses/${courseId}/quizzes/${quiz.id}`, { method: 'DELETE' }); await fetchCourse(); },
      'Đã xóa bài kiểm tra thành công!',
    );

  const handleDeleteLesson = (lesson: { id: string; title: string }) =>
    confirmAndRun(
      { title: 'Xác nhận xóa bài học', message: `Xóa bài học "${lesson.title}"? Tài liệu, bài kiểm tra và bài tập của bài sẽ được chuyển về mục "Tài nguyên chung" (không bị xóa).`, confirmText: 'Xóa bài học' },
      async () => { await fetchApi(`/lessons/${lesson.id}`, { method: 'DELETE' }); await fetchCourse(); },
      'Đã xóa bài học thành công!',
    );

  const handleReleaseQuizResults = async (quiz: QuizItem) => {
    const confirmed = await showConfirm({ title: 'Công bố điểm quiz', message: `Công bố điểm bài "${quiz.title}" cho sinh viên? Đáp án chi tiết vẫn được giữ kín.`, confirmText: 'Công bố điểm' });
    if (!confirmed) return;
    try {
      await fetchApi(`/quizzes/${quiz.id}/results/release`, { method: 'POST' });
      await fetchCourse();
      showAlert('Đã công bố điểm quiz cho sinh viên.', 'success');
    } catch (error: any) {
      showAlert(error.message || 'Không thể công bố điểm.', 'error');
    }
  };

  // Gắn / chuyển nội dung sang bài học khác
  const linkContent = async (request: () => Promise<any>, reload: () => Promise<any>) => {
    try {
      await request();
      await reload();
    } catch (err: any) {
      showAlert(err.message || 'Không thể gắn nội dung vào bài học.', 'error');
    }
  };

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

  const handleRemoveStudent = (studentId: string, name: string) =>
    confirmAndRun(
      { title: 'Xác nhận xóa học viên', message: `Bạn có chắc muốn xóa học viên "${name}" khỏi khóa học này?`, confirmText: 'Xóa học viên' },
      async () => { await fetchApi(`/enrollments/courses/${courseId}/students/${studentId}`, { method: 'DELETE' }); await loadStudents(); },
      'Đã xóa học viên khỏi khóa học!',
    );

  // Nội dung gom theo bài học (tính trước mọi lệnh return sớm)
  const lessons = useMemo(() => course?.lessons || [], [course]);
  const quizzesList = useMemo(() => mergeCourseQuizzes<QuizItem>(course?.quizzes, lessons), [course, lessons]);
  const grouped = useMemo(
    () => groupCourseContent<MaterialItem, QuizItem, AssignmentItem>({ lessons, materials: course?.materials, quizzes: quizzesList, assignments }),
    [lessons, course, quizzesList, assignments],
  );
  const lessonOptions: LessonOption[] = useMemo(() => lessons.map((lesson: any) => ({ id: lesson.id, title: lesson.title })), [lessons]);
  const lessonLabel = (lessonId: string | null | undefined) => {
    const index = lessons.findIndex((lesson: any) => lesson.id === lessonId);
    return index >= 0 ? `Bài ${index + 1}` : 'Chung';
  };
  const nextLessonId = useMemo(() => findNextLessonId(lessons, completedLessonIds), [lessons, completedLessonIds]);

  const curriculumActions: CurriculumActions = {
    onEnroll: handleEnroll,
    onAddLesson: () => { setEditingLesson(null); setShowLessonModal(true); },
    onEditLesson: (lesson) => { setEditingLesson(lesson); setShowLessonModal(true); },
    onDeleteLesson: handleDeleteLesson,
    onAddMaterial: (lessonId) => setMaterialModalLesson({ lessonId }),
    onAddAssignment: (lessonId) => setAssignmentModalLesson({ lessonId }),
    onLinkMaterial: (material, lessonId) => linkContent(
      () => fetchApi(`/courses/${courseId}/materials/${material.id}`, { method: 'PATCH', body: JSON.stringify({ lesson_id: lessonId }) }),
      fetchCourse,
    ),
    onLinkQuiz: (quiz, lessonId) => linkContent(
      () => fetchApi(`/courses/${courseId}/quizzes/${quiz.id}`, { method: 'PUT', body: JSON.stringify({ lesson_id: lessonId }) }),
      fetchCourse,
    ),
    onLinkAssignment: (assignment, lessonId) => linkContent(
      () => fetchApi(`/assignments/${assignment.id}/lesson`, { method: 'PATCH', body: JSON.stringify({ lesson_id: lessonId }) }),
      loadAssignments,
    ),
    onDeleteMaterial: handleDeleteMaterial,
    onReindexMaterial: async (material) => {
      try {
        await fetchApi(`/courses/${courseId}/materials/${material.id}/reindex`, { method: 'POST' });
      } catch (err: any) {
        showAlert(err.message || 'Không thể gửi yêu cầu xử lý lại tài liệu.', 'error');
      }
    },
    onDeleteQuiz: handleDeleteQuiz,
    onDeleteAssignment: handleDeleteAssignment,
    onReleaseQuiz: handleReleaseQuizResults,
    onGradeQuiz: setGradingQuiz,
    onGradeAssignment: setGradingAssignment,
    onSubmitAssignment: setSubmitTarget,
  };

  if (loading) {
    return <SkeletonPage label="Đang tải khóa học" />;
  }

  if (!course) {
    return (
      <div className="text-center py-24 space-y-4">
        <p className="text-slate-500 font-bold">Không tìm thấy khóa học này.</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void fetchCourse();
          }}
          className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Thử lại
        </button>
      </div>
    );
  }

  const counts = {
    lessons: lessons.length,
    materials: (course.materials || []).length,
    quizzes: quizzesList.length,
    assignments: assignments.length || course._count?.assignments || 0,
  };
  const deadlines = !canManage && isEnrolled ? upcomingDeadlines(assignments, quizzesList, new Date(), 4) : [];
  const nextLesson = lessons.find((lesson: any) => lesson.id === nextLessonId) || null;
  const lockedItems = !canManage && !isEnrolled;

  const tabs = [
    { key: 'overview' as TabKey, label: 'Tổng quan', icon: BookOpen },
    { key: 'content' as TabKey, label: `Nội dung khóa học (${counts.lessons} bài)`, icon: Layers },
    { key: 'tasks' as TabKey, label: `Bài tập & kiểm tra (${counts.assignments + counts.quizzes})`, icon: ClipboardCheck },
    ...(canManage ? [{ key: 'students' as TabKey, label: `Học viên (${course._count?.enrollments || 0})`, icon: Users }] : []),
    ...(canManage ? [{ key: 'analytics' as TabKey, label: 'Phân tích học tập', icon: BarChart3 }] : []),
    ...(canManage
      ? [{ key: 'grades' as TabKey, label: 'Sổ điểm lớp học', icon: Award }]
      : isEnrolled
      ? [{ key: 'grades' as TabKey, label: 'Điểm của tôi', icon: Award }]
      : []),
    { key: 'calendar' as TabKey, label: 'Lịch học', icon: CalendarIcon },
  ];

  const instructorId = course.instructor?.id || course.instructor_id;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Course Banner Header */}
      <div className="relative overflow-hidden bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-card flex flex-col md:flex-row items-start md:items-center justify-between gap-6 animate-fade-up">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-brand-100/60 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-dots-dark bg-dot-grid opacity-40 [mask-image:linear-gradient(to_left,black,transparent_60%)]" />
        <div className="relative flex min-w-0 items-start gap-5">
          <img
            src={course.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80'}
            alt={course.title}
            className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl object-cover ring-4 ring-white flex-shrink-0 shadow-card-hover"
          />
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="max-w-[14rem] truncate px-3 py-0.5 rounded-full text-xs font-bold bg-brand-50 text-brand-700 border border-brand-200">
                {course.category?.name || 'Khóa học'}
              </span>
              <span className="whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">{courseLevelLabel(course.level) || course.level}</span>
              {course.is_private ? (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300 flex items-center gap-1 whitespace-nowrap">
                  <Lock className="w-3 h-3 text-amber-600" /> Khóa học riêng tư
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 whitespace-nowrap">
                  <Globe className="w-3 h-3 text-blue-600" /> Khóa học công khai
                </span>
              )}
              {course.course_code && (
                <span className="whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-900 text-white">{course.course_code}</span>
              )}
              {isInstructor && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300 flex items-center gap-1 whitespace-nowrap">
                  <Shield className="w-3 h-3 text-amber-600" /> Khóa của bạn
                </span>
              )}
              {isAdmin && !isInstructor && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-800 border border-purple-300 flex items-center gap-1 whitespace-nowrap">
                  <Shield className="w-3 h-3 text-purple-600" /> Quyền Quản trị viên
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight leading-snug break-words">{course.title}</h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-medium">
              <span>
                Giảng viên:{' '}
                {instructorId ? (
                  <Link href={`/profile/${instructorId}`} className="font-bold text-slate-800 hover:text-brand-600 underline decoration-slate-300 underline-offset-2 transition-colors inline-flex items-center gap-1">
                    {course.instructor?.full_name || 'Chưa cập nhật'}
                    <ExternalLink className="w-3 h-3 text-slate-500" />
                  </Link>
                ) : (
                  <strong className="text-slate-800">{course.instructor?.full_name || 'Chưa cập nhật'}</strong>
                )}
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap"><BookOpen className="w-3.5 h-3.5 text-brand-500" />{counts.lessons}&nbsp;bài học</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap"><Users className="w-3.5 h-3.5 text-brand-500" />{course._count?.enrollments || 0}&nbsp;học viên</span>
            </div>
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-3 w-full md:w-auto">
          {canManage ? (
            <>
              <button onClick={() => setShowEditCourseModal(true)} className="whitespace-nowrap px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-2xl transition-ui flex items-center justify-center gap-1.5 text-xs shadow-2xs cursor-pointer">
                <Edit3 className="w-4 h-4 text-slate-600" /> Chỉnh Sửa Khóa Học
              </button>
              <button onClick={() => setActiveTab('calendar')} className="whitespace-nowrap px-4 py-3 bg-violet-50 hover:bg-violet-100 text-violet-700 font-bold rounded-2xl transition-ui flex items-center justify-center gap-1.5 text-xs border border-violet-200 shadow-2xs cursor-pointer">
                <Video className="w-4 h-4 text-purple-600" /> + Lịch Học Trực Tuyến
              </button>
              <Link href={`/courses/${courseId}/learn`} className="whitespace-nowrap px-6 py-3.5 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 text-white font-bold rounded-2xl shadow-glow-brand transition-ui hover:-translate-y-0.5 flex items-center justify-center gap-2 text-xs">
                <PlayCircle className="w-4 h-4" /> Xem Nội Dung Bài Học
              </Link>
            </>
          ) : isEnrolled ? (
            <div className="flex items-center gap-3">
              {enrollment && (
                <div className="hidden sm:flex flex-col items-end justify-center px-3.5 py-2 bg-slate-50 border border-slate-200/80 rounded-2xl">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <span>Tiến độ:</span>
                    <span className="text-emerald-600 font-bold">{enrollment.progress_percentage || 0}%</span>
                  </div>
                  <div className="w-24 h-1.5 bg-slate-200 rounded-full mt-1 overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full transition-bar duration-300" style={{ width: `${Math.min(100, enrollment.progress_percentage || 0)}%` }} />
                  </div>
                </div>
              )}
              <Link
                href={`/courses/${courseId}/learn${nextLessonId ? `?lessonId=${nextLessonId}` : ''}`}
                className="whitespace-nowrap px-6 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-md shadow-emerald-500/25 transition-ui hover:-translate-y-0.5 flex items-center justify-center gap-2 text-xs"
              >
                <PlayCircle className="w-4 h-4" /> {completedLessonIds.size > 0 ? 'Tiếp Tục Học' : 'Vào Học Bài Ngay'}
              </Link>
            </div>
          ) : course.is_private ? (
            <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 max-w-sm">
              <Lock className="w-4 h-4 text-amber-700 flex-shrink-0" />
              <span><strong>Khóa học riêng tư:</strong> Chỉ học viên được thêm vào lớp mới tham gia được.</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {lessons.some((l: any) => l.is_preview) && (
                <Link
                  href={`/courses/${courseId}/learn?lessonId=${lessons.find((l: any) => l.is_preview)?.id}`}
                  className="whitespace-nowrap px-5 py-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 font-bold rounded-2xl shadow-2xs transition-ui flex items-center justify-center gap-2 text-xs"
                >
                  <PlayCircle className="w-4 h-4 text-emerald-600" /> Học Thử Miễn Phí
                </Link>
              )}
              <button onClick={handleEnroll} disabled={enrolling} className="whitespace-nowrap px-6 py-3.5 bg-gradient-to-r from-brand-600 to-violet-600 hover:from-brand-500 hover:to-violet-500 text-white font-bold rounded-2xl shadow-glow-brand transition-ui hover:-translate-y-0.5 flex items-center justify-center gap-2 text-xs disabled:opacity-50 disabled:hover:translate-y-0">
                <Sparkles className="w-4 h-4" /> {enrolling ? 'Đang ghi danh...' : 'Đăng Ký Khóa Học'}
              </button>
            </div>
          )}
        </div>
      </div>

      {(isEnrolled || canManage) && (
        <div className="max-w-xl">
          <CourseSearchBox courseId={courseId} />
        </div>
      )}

      {/* Tabs */}
      <PillTabs
        label="Nội dung khóa học"
        value={activeTab}
        onChange={setActiveTab}
        items={tabs.map((tab) => ({ value: tab.key, label: tab.label, icon: tab.icon }))}
      />

      <div className="space-y-6">
        {/* ============================== TỔNG QUAN ============================== */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              {/* Lộ trình & việc cần làm */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-card space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Layers className="w-5 h-5 text-brand-600" /> Lộ trình học tập
                  </h3>
                  <button type="button" onClick={() => setActiveTab('content')} className="text-xs font-bold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1">
                    Xem nội dung chi tiết <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Bài học', value: counts.lessons, icon: PlayCircle, tone: 'text-brand-600 bg-brand-50' },
                    { label: 'Tài liệu', value: counts.materials, icon: FolderOpen, tone: 'text-slate-600 bg-slate-100' },
                    { label: 'Bài kiểm tra', value: counts.quizzes, icon: HelpCircle, tone: 'text-amber-600 bg-amber-50' },
                    { label: 'Bài tập', value: counts.assignments, icon: FileText, tone: 'text-blue-600 bg-blue-50' },
                  ].map((stat) => (
                    <div key={stat.label} className="p-3 rounded-2xl border border-slate-100 bg-slate-50/60 flex items-center gap-3 transition-colors hover:border-slate-200 hover:bg-white">
                      <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${stat.tone}`}><stat.icon className="w-4 h-4" /></span>
                      <span>
                        <span className="block text-lg font-bold text-slate-900 leading-none">{stat.value}</span>
                        <span className="text-xs text-slate-500">{stat.label}</span>
                      </span>
                    </div>
                  ))}
                </div>

                {isEnrolled && !canManage && (
                  <div className="grid sm:grid-cols-2 gap-4">
                                        <div className="relative isolate overflow-hidden p-4 rounded-2xl bg-gradient-to-br from-brand-600 via-indigo-600 to-violet-700 text-white space-y-2 shadow-glow-brand">
                      <div aria-hidden className="absolute -right-8 -top-10 -z-10 h-32 w-32 rounded-full bg-amber-300/25 blur-2xl" />
                      <div className="flex items-center gap-3">
                        {/* Vòng tiến độ trắng trên nền gradient */}
                        <svg viewBox="0 0 36 36" className="h-14 w-14 shrink-0 -rotate-90" aria-hidden>
                          <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgb(255 255 255 / 0.2)" strokeWidth="3.5" />
                          <circle cx="18" cy="18" r="15.5" fill="none" stroke="#fcd34d" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(counts.lessons ? completedLessonIds.size / counts.lessons : 0) * 97.4} 97.4`} className="transition-[stroke-dasharray] duration-[400ms]" />
                        </svg>
                        <div className="min-w-0">
                          <p className="text-2xl font-bold leading-none tabular-nums">{counts.lessons ? Math.round((completedLessonIds.size / counts.lessons) * 100) : 0}%</p>
                          <p className="mt-1 text-xs font-bold text-indigo-100">
                            Đã hoàn thành {completedLessonIds.size}/{counts.lessons}&nbsp;bài học
                          </p>
                        </div>
                      </div>
                      {nextLesson ? (
                        <>
                          <p className="text-sm font-bold leading-snug">Tiếp theo: Bài {lessons.indexOf(nextLesson) + 1} — {nextLesson.title}</p>
                          <Link href={`/courses/${courseId}/learn?lessonId=${nextLesson.id}`} className="group inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2 rounded-xl bg-white text-brand-700 text-xs font-bold shadow-md transition-ui hover:-translate-y-0.5 hover:bg-brand-50">
                            <PlayCircle className="w-4 h-4" /> Học ngay
                          </Link>
                        </>
                      ) : (
                        <p className="text-sm font-bold">Bạn đã hoàn thành tất cả bài học 🎉</p>
                      )}
                    </div>
                    <div className="p-4 rounded-2xl border border-slate-200 space-y-2">
                      <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                        <CalendarClock className="w-3.5 h-3.5" /> Sắp đến hạn
                      </p>
                      {deadlines.length === 0 ? (
                        <p className="text-xs text-slate-500">Không có bài tập hay bài kiểm tra nào sắp đến hạn.</p>
                      ) : (
                        deadlines.map((item) => (
                          <button
                            key={`${item.kind}-${item.id}`}
                            type="button"
                            onClick={() => {
                              if (item.kind === 'quiz') router.push(quizOverviewHref(courseId, item.id));
                              else setSubmitTarget(assignments.find((assignment) => assignment.id === item.id) || null);
                            }}
                            className="w-full text-left flex items-center gap-2 p-2 rounded-xl transition-colors hover:bg-slate-50"
                          >
                            <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${item.kind === 'quiz' ? 'bg-amber-50 text-amber-600' : 'bg-blue-50 text-blue-600'}`}>
                              {item.kind === 'quiz' ? <HelpCircle className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-bold text-slate-800 truncate">{item.title}</span>
                                                            <span className="block truncate text-xs text-slate-500">{lessonLabel(item.lesson_id)} · hạn {formatDateTime(item.due)}</span>
                            </span>
                            <span className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-bold ${
                              dueUrgency(new Date(item.due)) === 'later' ? 'border-slate-200 bg-slate-50 text-slate-600' : dueUrgency(new Date(item.due)) === 'soon' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-rose-200 bg-rose-50 text-rose-700'
                            }`}>
                              {dueLabel(new Date(item.due))}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-card space-y-4">
                <h3 className="text-base font-bold text-slate-900">Giới thiệu khóa học</h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {course.description || 'Chưa có mô tả chi tiết cho khóa học này.'}
                </p>
              </div>

              
            </div>

            <div className="space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-card space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-500">Giảng viên hướng dẫn</h3>
                  {instructorId && (
                    <Link href={`/profile/${instructorId}`} className="text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline">
                      Xem hồ sơ &rarr;
                    </Link>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <img
                    src={course.instructor?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(course.instructor?.full_name || 'GV')}&background=random`}
                    alt={course.instructor?.full_name}
                    className="w-14 h-14 rounded-2xl object-cover ring-2 ring-brand-500/20 shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 truncate">{course.instructor?.full_name}</h4>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{course.instructor?.academic_title}</p>
                  </div>
                </div>
              </div>

                            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-card space-y-4">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-50 text-brand-600"><CalendarIcon className="w-4 h-4" /></span>
                  Thời gian & lịch
                </h4>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Bắt đầu</dt>
                    <dd className="font-bold text-slate-800 tabular-nums">{course.start_date ? new Date(course.start_date).toLocaleDateString('vi-VN') : 'Đang cập nhật'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Kết thúc</dt>
                    <dd className="font-bold text-slate-800 tabular-nums">{course.end_date ? new Date(course.end_date).toLocaleDateString('vi-VN') : 'Kết thúc học kỳ'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Cấp độ</dt>
                    <dd className="font-bold text-slate-800">{courseLevelLabel(course.level) || course.level}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Sinh viên</dt>
                    <dd className="font-bold text-slate-800 tabular-nums">{course._count?.enrollments || 0}</dd>
                  </div>
                </dl>
                <button type="button" onClick={() => setActiveTab('calendar')} className="group w-full px-4 py-2.5 bg-slate-50 hover:bg-brand-50 text-slate-700 hover:text-brand-700 rounded-2xl border border-slate-200 hover:border-brand-200 text-xs font-bold transition-ui flex items-center justify-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-brand-600" /> Mở lịch học
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============================== NỘI DUNG KHÓA HỌC ============================== */}
        {activeTab === 'content' && (
          <CourseCurriculum
            courseId={courseId}
            lessons={lessons}
            grouped={grouped}
            canManage={canManage}
            isEnrolled={isEnrolled}
            completedLessonIds={completedLessonIds}
            nextLessonId={nextLessonId}
            quizAvailability={quizAvailability}
            actions={curriculumActions}
          />
        )}

        {/* ============================== BÀI TẬP & KIỂM TRA ============================== */}
        {activeTab === 'tasks' && (
          <div className="space-y-6">
            <section className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="w-5 h-5 text-blue-600" /> Bài tập ({assignments.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {canManage
                      ? 'Bài nộp hiển thị thời gian nộp lần đầu và các lần sinh viên sửa bài sau khi nộp.'
                      : 'Nộp bài trước hạn. Bạn có thể sửa bài sau khi nộp, nhưng giảng viên sẽ thấy thời gian sửa.'}
                  </p>
                </div>
                {canManage && (
                  <button onClick={() => setAssignmentModalLesson({ lessonId: null })} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-brand-500/20 flex items-center gap-1.5 self-start">
                    <Plus className="w-4 h-4" /> Tạo bài tập
                  </button>
                )}
              </div>
              {loadingAssignments && assignments.length === 0 ? (
                <SkeletonList count={3} className="py-2" />
              ) : assignments.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">Chưa có bài tập nào được giao cho khóa học này.</p>
              ) : (
                <div className="space-y-2">
                  {[...assignments].sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime()).map((assignment) => (
                    <AssignmentRow
                      key={assignment.id}
                      assignment={assignment}
                      canManage={canManage}
                      locked={lockedItems}
                      lessonLabel={lessonLabel(assignment.lesson_id)}
                      lessons={lessonOptions}
                      onLocked={handleEnroll}
                      onLink={canManage ? (lessonId) => curriculumActions.onLinkAssignment(assignment, lessonId) : undefined}
                      onSubmit={() => setSubmitTarget(assignment)}
                      onGrade={canManage ? () => setGradingAssignment(assignment) : undefined}
                      onDelete={canManage ? () => handleDeleteAssignment(assignment) : undefined}
                    />
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <HelpCircle className="w-5 h-5 text-amber-600" /> Bài kiểm tra ({quizzesList.length})
                  </h3>
                </div>
                {canManage && (
                  <Link href={`/courses/${courseId}/quizzes/new`} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-brand-500/20 flex items-center gap-1.5 self-start">
                    <Plus className="w-4 h-4" /> Tạo bài kiểm tra
                  </Link>
                )}
              </div>
              {quizzesList.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">Khóa học hiện chưa có bài kiểm tra.</p>
              ) : (
                <div className="space-y-2">
                  {quizzesList.map((quiz) => (
                    <QuizRow
                      key={quiz.id}
                      quiz={quiz}
                      courseId={courseId}
                      canManage={canManage}
                      availability={quizAvailability[quiz.id]}
                      locked={lockedItems}
                      lessonLabel={lessonLabel(quiz.lesson_id)}
                      lessons={lessonOptions}
                      onLocked={handleEnroll}
                      onLink={canManage ? (lessonId) => curriculumActions.onLinkQuiz(quiz, lessonId) : undefined}
                      onGrade={canManage ? () => setGradingQuiz(quiz) : undefined}
                      onDelete={canManage ? () => handleDeleteQuiz(quiz) : undefined}
                      onRelease={canManage ? () => handleReleaseQuizResults(quiz) : undefined}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ============================== HỌC VIÊN ============================== */}
        {activeTab === 'students' && canManage && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-brand-600" /> Danh Sách Học Viên Đã Ghi Danh ({studentsList.length})
                </h3>
              </div>
              <form onSubmit={handleAddStudent} className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  placeholder="Nhập MSSV (VD: 22692271)"
                  value={newStudentCode}
                  onChange={(e) => setNewStudentCode(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
                <button type="submit" disabled={addingStudent} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-xl shadow-sm flex-shrink-0">
                  {addingStudent ? 'Đang thêm...' : '+ Thêm Học Viên'}
                </button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-xs">
                  <tr>
                    <th className="py-3.5 px-4">Học Viên</th>
                    <th className="py-3.5 px-4 text-center">MSSV</th>
                    <th className="py-3.5 px-4 text-center">Ngày Ghi Danh</th>
                    <th className="py-3.5 px-4 text-center">Tiến Độ Học</th>
                    <th className="py-3.5 px-4 text-center">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingStudents && studentsList.length === 0 ? (
                    <tr><td colSpan={5} className="p-4"><SkeletonList count={4} /></td></tr>
                  ) : studentsList.length === 0 ? (
                    <tr><td colSpan={5} className="py-12 text-center text-slate-500 font-medium">Khóa học chưa có học viên nào.</td></tr>
                  ) : (
                    studentsList.map((item: any) => (
                      <tr key={item.enrollmentId} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <Link href={`/profile/${item.student?.id}`} className="shrink-0">
                              <img
                                src={item.student?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.student?.full_name || 'SV')}`}
                                alt={item.student?.full_name}
                                className="w-8 h-8 rounded-lg object-cover hover:ring-2 hover:ring-brand-500 transition-ui"
                              />
                            </Link>
                            <div>
                              <Link href={`/profile/${item.student?.id}`} className="font-bold text-slate-900 hover:text-brand-600 transition-colors block">
                                {item.student?.full_name}
                              </Link>
                              <span className="text-xs text-slate-500">{item.student?.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-700">{item.student?.student_code || '--'}</td>
                        <td className="py-3.5 px-4 text-center text-slate-500">{new Date(item.enrolledAt).toLocaleDateString('vi-VN')}</td>
                        <td className="py-3.5 px-4 text-center"><span className="font-bold text-brand-600">{item.progressPercentage}%</span></td>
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

        {activeTab === 'analytics' && canManage && <CourseAnalyticsTab courseId={courseId} courseTitle={course?.title ?? ''} />}

        {activeTab === 'grades' && <GradebookView courseId={courseId} courseTitle={course?.title} />}

        {activeTab === 'calendar' && <CalendarView courseId={courseId} canManage={canManage} />}
      </div>

      {/* ============================== MODALS ============================== */}
      {submitTarget && (
        <AssignmentSubmitModal
          assignment={submitTarget}
          onClose={() => {
            setSubmitTarget(null);
            clearActionParams();
          }}
          onSubmitted={(data) => {
            void loadAssignments();
            if (typeof data?.progress_percentage === 'number') {
              setEnrollment((current: any) => (current ? { ...current, progress_percentage: data.progress_percentage } : current));
            }
          }}
        />
      )}

      {assignmentModalLesson && (
        <CreateAssignmentModal
          isOpen
          onClose={() => setAssignmentModalLesson(null)}
          courseId={courseId}
          lessons={lessonOptions}
          defaultLessonId={assignmentModalLesson.lessonId}
          onAssignmentCreated={() => { void loadAssignments(); }}
        />
      )}

      {gradingAssignment && (
        <AssignmentSubmissionsModal
          isOpen={!!gradingAssignment}
          onClose={() => {
            setGradingAssignment(null);
            clearActionParams();
          }}
          assignment={gradingAssignment}
          onGraded={() => { void loadAssignments(); }}
        />
      )}

      {showEditCourseModal && (
        <EditCourseModal
          isOpen={showEditCourseModal}
          onClose={() => setShowEditCourseModal(false)}
          course={course}
          onCourseUpdated={(updated) => setCourse((prev: any) => ({ ...prev, ...updated }))}
        />
      )}

      {materialModalLesson && (
        <AddMaterialModal
          isOpen
          onClose={() => setMaterialModalLesson(null)}
          courseId={courseId}
          lessons={lessonOptions}
          defaultLessonId={materialModalLesson.lessonId}
          onMaterialAdded={() => { void fetchCourse(); }}
        />
      )}

      {showLessonModal && (
        <LessonModal
          isOpen={showLessonModal}
          onClose={() => {
            setShowLessonModal(false);
            setEditingLesson(null);
          }}
          courseId={courseId}
          lesson={editingLesson}
          onSuccess={() => { void fetchCourse(); }}
        />
      )}

      {gradingQuiz && <QuizAttemptsGradingModal quiz={gradingQuiz} onClose={() => setGradingQuiz(null)} />}
    </div>
  );
}
