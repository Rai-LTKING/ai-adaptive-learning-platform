
'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { COURSE_STATUS_META, courseLevelLabel } from '@khoaluanlms/ui-semantics';
import { ActionMenu, Button, Chip, CoverImage, DueChip, EmptyState, ProgressRing, SkeletonList, StatChip, StatusBadge, Tabs, UserChip } from '../../../components/ui';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useAuth } from '../../../lib/auth-context';
import { trackClientEvent } from '../../../lib/learning-tracker';
import { useModal } from '../../../lib/modal-context';
import { fetchApi } from '../../../lib/api';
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
  MoreHorizontal,
  CheckCircle2,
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
    setLoadingAssignments(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/assignments`);
      if (res.success && res.data) setAssignments(res.data.assignments || []);
    } catch (err) {
      console.error('Lỗi khi tải bài tập:', err);
    } finally {
      setLoadingAssignments(false);
    }
  };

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
            if (enrollCheck.data.isEnrolled && !enrollCheck.data.canManage) {
              trackClientEvent({ event_type: 'COURSE_VIEW', course_id: courseId, entity_id: courseId });
            }
            setQuizAvailability(enrollCheck.data.quizAvailability || {});
            setCompletedLessonIds(new Set(enrollCheck.data.completedLessonIds || []));
          }
        } catch {
          // Không có quyền xem trạng thái ghi danh: trang vẫn hiển thị thông tin công khai.
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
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
        showAlert('Chúc mừng bạn đã ghi danh khóa học thành công!', 'success');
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
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <SkeletonList count={3} />
      </div>
    );
  }

  if (!course) {
    return <EmptyState icon={BookOpen} title="Không tìm thấy khóa học" action={<Link href="/" className="text-sm font-semibold text-brand-700 hover:underline">Về trang chủ</Link>} />;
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
    { key: 'content' as TabKey, label: 'Nội dung', icon: Layers, count: counts.lessons },
    { key: 'tasks' as TabKey, label: 'Bài tập & kiểm tra', icon: ClipboardCheck, count: counts.assignments + counts.quizzes },
    ...(canManage ? [{ key: 'students' as TabKey, label: 'Sinh viên', icon: Users, count: course._count?.enrollments || 0 }] : []),
    ...(canManage ? [{ key: 'analytics' as TabKey, label: 'Phân tích', icon: BarChart3 }] : []),
    ...(canManage || isEnrolled ? [{ key: 'grades' as TabKey, label: canManage ? 'Sổ điểm' : 'Điểm', icon: Award }] : []),
    { key: 'calendar' as TabKey, label: 'Lịch', icon: CalendarIcon },
  ];

  const instructorId = course.instructor?.id || course.instructor_id;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <header className="flex flex-col gap-5 rounded-card border border-slate-200 bg-white p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-chip bg-slate-100 sm:h-24 sm:w-24">
            <CoverImage src={course.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80'} sizes="96px" priority />
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              {course.category?.name ? <span>{course.category.name}</span> : null}
              {courseLevelLabel(course.level) ? <span>· {courseLevelLabel(course.level)}</span> : null}
              {course.course_code ? <span className="font-mono">· {course.course_code}</span> : null}
              {course.is_private ? <Chip icon={Lock}>Riêng tư</Chip> : null}
              {canManage && course.status !== 'PUBLISHED' ? <StatusBadge meta={COURSE_STATUS_META[course.status as keyof typeof COURSE_STATUS_META] ?? COURSE_STATUS_META.DRAFT} /> : null}
            </div>
            <h1 className="text-2xl font-bold leading-snug text-slate-900">{course.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {instructorId ? (
                <Link href={`/profile/${instructorId}`}>
                  <UserChip name={course.instructor?.full_name || 'Giảng viên'} avatarUrl={course.instructor?.avatar_url} size={24} />
                </Link>
              ) : null}
              <StatChip icon={PlayCircle} value={counts.lessons} label="Bài học" />
              <StatChip icon={Users} value={course._count?.enrollments || 0} label="Sinh viên" />
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {canManage ? (
            <>
              <Button icon={PlayCircle} onClick={() => router.push(`/courses/${courseId}/learn`)}>
                Xem bài giảng
              </Button>
              <ActionMenu
                trigger={MoreHorizontal}
                label="Thao tác khác"
                items={[
                  { label: 'Sửa khóa học', icon: Edit3, onSelect: () => setShowEditCourseModal(true) },
                  { label: 'Tạo buổi học', icon: Video, onSelect: () => setActiveTab('calendar') },
                ]}
              />
            </>
          ) : isEnrolled ? (
            <>
              {enrollment ? <ProgressRing value={Math.round(enrollment?.progress_percentage || 0)} size={52} tone="success" label={`Đã học ${Math.round(enrollment?.progress_percentage || 0)}%`} /> : null}
              <Button icon={PlayCircle} onClick={() => router.push(`/courses/${courseId}/learn${nextLessonId ? `?lessonId=${nextLessonId}` : ''}`)}>
                {completedLessonIds.size > 0 ? 'Học tiếp' : 'Bắt đầu học'}
              </Button>
            </>
          ) : course.is_private ? (
            <p className="flex max-w-xs items-center gap-2 text-sm text-slate-600">
              <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
              Cần giảng viên thêm vào lớp.
            </p>
          ) : (
            <>
              {lessons.some((l: any) => l.is_preview) ? (
                <Button variant="secondary" icon={PlayCircle} onClick={() => router.push(`/courses/${courseId}/learn?lessonId=${lessons.find((l: any) => l.is_preview)?.id}`)}>
                  Học thử
                </Button>
              ) : null}
              <Button loading={enrolling} onClick={handleEnroll}>
                Đăng ký
              </Button>
            </>
          )}
        </div>
      </header>

      {(isEnrolled || canManage) && (
        <div className="max-w-xl">
          <CourseSearchBox courseId={courseId} />
        </div>
      )}

      <Tabs label="Mục khóa học" value={activeTab} onChange={setActiveTab} items={tabs.map((tab) => ({ value: tab.key, label: tab.label, icon: tab.icon, count: tab.count }))} />

      <div className="space-y-6">
        {/* ============================== TỔNG QUAN ============================== */}
        {activeTab === 'overview' && (
          <div className="max-w-3xl space-y-5">
            {isEnrolled && !canManage ? (
              <section className="space-y-3 rounded-card border border-slate-200 bg-white p-5">
                {nextLesson ? (
                  <Link href={`/courses/${courseId}/learn?lessonId=${nextLesson.id}`} className="flex items-center justify-between gap-3 rounded-chip bg-brand-50 px-4 py-3 hover:bg-brand-100">
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-brand-700">Tiếp theo · Bài {lessons.indexOf(nextLesson) + 1}</span>
                      <span className="block truncate text-sm font-semibold text-slate-900">{nextLesson.title}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-brand-700" aria-hidden />
                  </Link>
                ) : (
                  <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> Đã học hết các bài
                  </p>
                )}
                {deadlines.length > 0 ? (
                  <ul className="divide-y divide-slate-100">
                    {deadlines.map((item) => (
                      <li key={`${item.kind}-${item.id}`}>
                        <button
                          type="button"
                          onClick={() => {
                            if (item.kind === 'quiz') router.push(quizOverviewHref(courseId, item.id));
                            else setSubmitTarget(assignments.find((assignment) => assignment.id === item.id) || null);
                          }}
                          className="flex w-full items-center gap-3 py-2.5 text-left"
                        >
                          {item.kind === 'quiz' ? <HelpCircle className="h-4 w-4 shrink-0 text-violet-600" aria-hidden /> : <FileText className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />}
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{item.title}</span>
                          <DueChip due={item.due ? new Date(item.due) : null} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}

            <section className="space-y-2 rounded-card border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-slate-900">Giới thiệu</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">{course.description || 'Chưa có mô tả.'}</p>
              {course.start_date || course.end_date ? (
                <p className="flex items-center gap-1.5 pt-1 text-xs text-slate-500">
                  <CalendarIcon className="h-3.5 w-3.5" aria-hidden />
                  {course.start_date ? new Date(course.start_date).toLocaleDateString('vi-VN') : '…'} – {course.end_date ? new Date(course.end_date).toLocaleDateString('vi-VN') : '…'}
                </p>
              ) : null}
            </section>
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
                </div>
                {canManage && (
                  <button onClick={() => setAssignmentModalLesson({ lessonId: null })} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-2xl shadow-md shadow-brand-500/20 flex items-center gap-1.5 self-start">
                    <Plus className="w-4 h-4" /> Tạo bài tập
                  </button>
                )}
              </div>
              {loadingAssignments && assignments.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500"></p>
              ) : assignments.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">Chưa có bài tập.</p>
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
                <p className="py-10 text-center text-xs text-slate-500">Chưa có bài kiểm tra.</p>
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
                    <tr><td colSpan={5} className="py-12 text-center text-slate-500 font-medium"></td></tr>
                  ) : studentsList.length === 0 ? (
                    <tr><td colSpan={5} className="py-12 text-center text-slate-500 font-medium">Chưa có sinh viên.</td></tr>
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
