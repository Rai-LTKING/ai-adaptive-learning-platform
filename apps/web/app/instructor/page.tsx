'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { useModal } from '../../lib/modal-context';
import { fetchApi } from '../../lib/api';
import {
  LayoutDashboard,
  Plus,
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
} from 'lucide-react';
import MediaUploadInput from '../../components/MediaUploadInput';
import CalendarView from '../../components/CalendarView';
import LessonModal from '../../components/LessonModal';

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

  const [courses, setCourses] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<'courses' | 'calendar'>('courses');

  // Form states for Course creation
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newLevel, setNewLevel] = useState('BEGINNER');
  const [newDesc, setNewDesc] = useState('');
  const [newThumbnailUrl, setNewThumbnailUrl] = useState('');
  const [newIsPrivate, setNewIsPrivate] = useState(false);
  const [creating, setCreating] = useState(false);

  // Add Lesson states
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonVideo, setLessonVideo] = useState('');
  const [addingLesson, setAddingLesson] = useState(false);

  // Course Student Management states
  const [managingCourse, setManagingCourse] = useState<any | null>(null);
  const [courseStudents, setCourseStudents] = useState<EnrolledStudentItem[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  // Add single student to course
  const [singleStudentCode, setSingleStudentCode] = useState('');
  const [addingSingleStudent, setAddingSingleStudent] = useState(false);
  const [studentActionMsg, setStudentActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Batch import students to course
  const [showImportModal, setShowImportModal] = useState(false);
  const [importStudentCodesText, setImportStudentCodesText] = useState('');
  const [importingStudents, setImportingStudents] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);

  const loadData = async () => {
    try {
      const [coursesRes, catRes] = await Promise.all([
        fetchApi('/courses/instructor/my-created'),
        fetchApi('/categories'),
      ]);

      if (coursesRes.success) setCourses(coursesRes.data.courses);
      if (catRes.success) {
        setCategories(catRes.data.categories);
        if (catRes.data.categories.length > 0) {
          setNewCategory(catRes.data.categories[0].id);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading) {
      if (!user || (user.role !== 'INSTRUCTOR' && user.role !== 'ADMIN')) {
        router.push('/login');
        return;
      }
      loadData();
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
        setNewIsPrivate(false);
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

  // Batch import student IDs
  const handleBatchImportStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importStudentCodesText.trim() || !managingCourse) return;

    setImportingStudents(true);
    setImportResult(null);

    const codes = importStudentCodesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    try {
      const res = await fetchApi(`/enrollments/courses/${managingCourse.id}/import-students`, {
        method: 'POST',
        body: JSON.stringify({ studentCodes: codes }),
      });

      if (res.success) {
        setImportResult(res.data);
        const refresh = await fetchApi(`/enrollments/courses/${managingCourse.id}/students`);
        if (refresh.success) setCourseStudents(refresh.data.students);
        await loadData();
        showAlert('Import danh sách học viên hoàn tất!', 'success');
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
    return <div className="text-center py-20 text-slate-400">Đang kiểm tra quyền truy cập...</div>;
  }

  // Instructor pending
  if (user?.role === 'INSTRUCTOR' && user?.instructor_status === 'PENDING') {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-lg w-full bg-white border border-amber-200 rounded-3xl p-8 text-center shadow-xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 mb-4 ring-8 ring-amber-50/50">
            <Clock className="w-8 h-8" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-amber-100 text-amber-800 mb-3">
            Trạng thái: Chờ Admin Phê Duyệt
          </span>
          <h2 className="text-2xl font-black text-slate-900 mb-2">Hồ Sơ Giảng Viên Đang Được Xét Duyệt</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Xin chào <strong>{user.full_name}</strong>! Yêu cầu cấp quyền Giảng viên của bạn đã được tiếp nhận và gửi đến <strong>Ban Quản Trị Hệ Thống (Admin)</strong>.
            Sau khi Admin phê duyệt hồ sơ trong bảng quản lý, bạn sẽ có toàn quyền tạo khóa học và quản lý học viên.
          </p>
          <a
            href="/"
            className="inline-block w-full py-3 px-4 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-all shadow-md text-sm text-center"
          >
            Trở về Trang Chủ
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> Bảng điều khiển Giảng viên (Instructor Studio)
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
            Quản Lý Khóa Học & Học Viên
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Xây dựng nội dung bài giảng, thêm học viên theo Mã số sinh viên (Student ID) và theo dõi tiến độ
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-brand-500/20 transition-all flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Tạo Khóa Học Mới
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 my-6 border-b border-slate-200 pb-3">
        <button
          onClick={() => setCurrentTab('courses')}
          className={`px-5 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
            currentTab === 'courses'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          Khóa Học Giảng Dạy ({courses.length})
        </button>

        <button
          onClick={() => setCurrentTab('calendar')}
          className={`px-5 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
            currentTab === 'calendar'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
          }`}
        >
          <CalendarIcon className="w-4 h-4" />
          Lịch Giảng Dạy & Sự Kiện
        </button>
      </div>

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
              {courses.map((c) => (
                <div
                  key={c.id}
                  className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs mb-3">
                      <span className="font-bold text-brand-600 bg-brand-50 px-2.5 py-1 rounded-md">
                        {c.category?.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {c.is_private ? (
                          <span className="font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Riêng tư
                          </span>
                        ) : (
                          <span className="font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[10px] flex items-center gap-1">
                            <Globe className="w-2.5 h-2.5" /> Công khai
                          </span>
                        )}
                        <span className="font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-600">
                          {c.status}
                        </span>
                      </div>
                    </div>

                    <h3 className="font-bold text-base text-slate-900 line-clamp-2">{c.title}</h3>
                    <p className="text-xs text-slate-500 mt-2 line-clamp-2">{c.description}</p>

                    <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-100 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50">
                        <span className="text-slate-400 block text-[11px]">Bài học</span>
                        <span className="font-black text-slate-800 text-base">{c._count?.lessons || 0}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-blue-50/60">
                        <span className="text-blue-500 block text-[11px] font-bold">Học viên đã ghi danh</span>
                        <span className="font-black text-blue-700 text-base">{c._count?.enrollments || 0}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 space-y-2">
                    <div className="flex gap-2">
                      <button
                        onClick={() => openManageStudents(c)}
                        className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm shadow-blue-500/20 transition-all flex items-center justify-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5" /> Quản lý học viên ({c._count?.enrollments || 0})
                      </button>
                      <button
                        onClick={() => setSelectedCourseId(c.id)}
                        className="py-2 px-3 bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-xs rounded-xl border border-brand-200/80 shadow-2xs transition-all flex items-center justify-center gap-1.5 hover:scale-[1.02]"
                        title="Thêm bài học mới"
                      >
                        <Plus className="w-3.5 h-3.5" /> Thêm bài học
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={`/courses/${c.id}?tab=calendar`}
                        className="py-2 px-2.5 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1 border border-purple-200"
                      >
                        <Video className="w-3.5 h-3.5 text-purple-600" />
                        Lịch học trực tuyến
                      </a>
                      <a
                        href={`/courses/${c.id}`}
                        className="py-2 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-1"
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
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto relative animate-in zoom-in-95">
            <button
              onClick={() => setManagingCourse(null)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-blue-50 text-blue-700 mb-1">
                Quản lý học viên khóa học
              </div>
              <h2 className="text-xl font-black text-slate-900 leading-tight">
                {managingCourse.title}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Thêm sinh viên theo Mã số sinh viên (Student ID), import hàng loạt và theo dõi tiến độ học tập
              </p>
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

            {/* Top Action Bars: Add Single Student & Batch Import */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
              {/* Add Single Student */}
              <form onSubmit={handleAddSingleStudent} className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Thêm 1 Học Viên (Nhập Mã Số Học Viên)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <IdCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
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
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all disabled:opacity-60 whitespace-nowrap"
                  >
                    {addingSingleStudent ? 'Đang thêm...' : '+ Thêm Vào Lớp'}
                  </button>
                </div>
                <span className="text-[10px] text-slate-400 block">
                  * Giảng viên chỉ có thể thêm sinh viên đã tồn tại trong hệ thống.
                </span>
              </form>

              {/* Batch Import Button */}
              <div className="flex flex-col justify-between border-t md:border-t-0 md:border-l border-slate-200 pt-3 md:pt-0 md:pl-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Import Hàng Loạt Danh Sách Học Viên
                  </label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Dán danh sách nhiều Mã số sinh viên để tự động ghi danh cùng một lúc.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowImportModal(true);
                    setImportResult(null);
                  }}
                  className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-4 h-4" /> Mở Hộp Thoại Import Danh Sách
                </button>
              </div>
            </div>

            {/* Students Table */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-extrabold text-sm text-slate-900">
                  Danh Sách Học Viên Đang Học ({courseStudents.length})
                </h3>
                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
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
                <div className="p-8 text-center text-xs text-slate-400">Đang tải danh sách học viên...</div>
              ) : filteredCourseStudents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  Chưa có học viên nào trong khóa học này. Hãy thêm học viên bằng mã số ở trên!
                </div>
              ) : (
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 font-extrabold text-slate-600 text-[11px] uppercase">
                      <tr>
                        <th className="py-2.5 px-4">Học Viên</th>
                        <th className="py-2.5 px-3">Mã SV</th>
                        <th className="py-2.5 px-3">Tiến Độ</th>
                        <th className="py-2.5 px-3">Nguồn Ghi Danh</th>
                        <th className="py-2.5 px-4 text-right">Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCourseStudents.map((item) => (
                        <tr key={item.enrollmentId} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-2.5 px-4 font-bold text-slate-900">
                            {item.student.full_name}
                            <span className="block text-[11px] font-normal text-slate-400">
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
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                              {item.enrollmentSource || 'SELF'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              onClick={() => handleRemoveStudent(item.student.id, item.student.full_name)}
                              title="Xóa học viên khỏi lớp"
                              className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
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

      {/* SUB-MODAL: BATCH IMPORT STUDENTS */}
      {showImportModal && managingCourse && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl space-y-4 relative animate-in zoom-in-95">
            <button
              onClick={() => setShowImportModal(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-black text-slate-900">
              Import Danh Sách Mã Số Học Viên
            </h3>
            <p className="text-xs text-slate-500">
              Dán danh sách mã số sinh viên (mỗi dòng 1 mã số) để ghi danh tự động vào khóa học{' '}
              <strong>{managingCourse.title}</strong>
            </p>

            {importResult && (
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-2">
                <h4 className="font-bold text-slate-900">Kết Quả Import:</h4>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200">
                    <span className="font-extrabold text-lg">{importResult.addedCount}</span>
                    <p className="text-[10px]">Đã ghi danh</p>
                  </div>
                  <div className="p-2 bg-blue-50 text-blue-800 rounded-xl border border-blue-200">
                    <span className="font-extrabold text-lg">{importResult.alreadyEnrolledCount}</span>
                    <p className="text-[10px]">Đã có trong lớp</p>
                  </div>
                  <div className="p-2 bg-amber-50 text-amber-800 rounded-xl border border-amber-200">
                    <span className="font-extrabold text-lg">{importResult.notFoundCount}</span>
                    <p className="text-[10px]">Không tìm thấy</p>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleBatchImportStudents} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Danh Sách Mã Học Viên (Mỗi dòng 1 mã số)
                </label>
                <textarea
                  rows={6}
                  required
                  value={importStudentCodesText}
                  onChange={(e) => setImportStudentCodesText(e.target.value)}
                  placeholder="22692271&#10;22692272&#10;22692273"
                  className="w-full p-3 font-mono text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800"
                />
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                ⚠️ Hệ thống sẽ kiểm tra và chỉ ghi danh những sinh viên đã có tài khoản trong hệ thống. Nếu mã số chưa tồn tại, vui lòng báo Quản trị viên khởi tạo tài khoản sinh viên trước.
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={importingStudents}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md shadow-emerald-500/20 transition-all disabled:opacity-60"
                >
                  {importingStudents ? 'Đang ghi danh...' : 'Thực Hiện Import'}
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
            <h2 className="text-xl font-black text-slate-900">Tạo Khóa Học Mới</h2>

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
                  label="Ảnh Bìa Khóa Học (Thumbnail)"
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
                      <span className="text-[11px] text-slate-500 block">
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
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>
                {newIsPrivate && (
                  <p className="text-[10px] text-amber-900 bg-amber-50/90 p-2.5 rounded-xl border border-amber-200/80 leading-relaxed">
                    🔒 <strong>Khóa học riêng tư</strong>: Sẽ không xuất hiện tại trang chủ hoặc danh mục tìm kiếm. Sinh viên không thể tự đăng ký mà chỉ có thể tham gia khi được giảng viên thêm qua <strong>Quản lý học viên</strong> hoặc <strong>Import danh sách</strong>.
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
                  {creating ? 'Đang tạo...' : 'Lưu Khóa Học'}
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
    </div>
  );
}
