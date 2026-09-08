'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../lib/auth-context';
import { fetchApi } from '../../../lib/api';
import CalendarView from '../../../components/CalendarView';
import GradebookView from '../../../components/GradebookView';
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
} from 'lucide-react';

type TabKey = 'overview' | 'lessons' | 'materials' | 'assignments' | 'quizzes' | 'students' | 'grades' | 'calendar';

export default function CourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const courseId = params?.id as string;

  const initialTab = (searchParams.get('tab') as TabKey) || 'overview';
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);

  const [course, setCourse] = useState<any>(null);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);

  // Assignments tab states
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState<any | null>(null);
  const [submitContent, setSubmitContent] = useState('');
  const [submitFileUrl, setSubmitFileUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Instructor Add Assignment Modal
  const [showAddAssignmentModal, setShowAddAssignmentModal] = useState(false);
  const [newAssignTitle, setNewAssignTitle] = useState('');
  const [newAssignDesc, setNewAssignDesc] = useState('');
  const [newAssignDueDate, setNewAssignDueDate] = useState('');
  const [newAssignMaxScore, setNewAssignMaxScore] = useState(10);
  const [newAssignWeight, setNewAssignWeight] = useState(10);
  const [creatingAssign, setCreatingAssign] = useState(false);

  // Students tab states (Instructor/Admin)
  const [studentsList, setStudentsList] = useState<any[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [newStudentCode, setNewStudentCode] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  const isInstructor = user?.role === 'INSTRUCTOR' && course?.instructor_id === user?.id;
  const isAdmin = user?.role === 'ADMIN';
  const canManage = isInstructor || isAdmin;

  useEffect(() => {
    const tabParam = searchParams.get('tab') as TabKey;
    if (tabParam) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    async function fetchCourse() {
      try {
        const res = await fetchApi(`/courses/${courseId}`);
        if (res.success) {
          setCourse(res.data.course);
        }

        if (user) {
          try {
            const enrollCheck = await fetchApi(`/enrollments/${courseId}/status`);
            if (enrollCheck.success) {
              setIsEnrolled(enrollCheck.data.isEnrolled);
            }
          } catch (e) {}
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    if (courseId) fetchCourse();
  }, [courseId, user]);

  // Load assignments when assignments tab is opened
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

    setEnrolling(true);
    try {
      const res = await fetchApi(`/enrollments/${courseId}`, { method: 'POST' });
      if (res.success) {
        setIsEnrolled(true);
        router.push(`/courses/${courseId}/learn`);
      }
    } catch (err: any) {
      alert(err.message || 'Ghi danh thất bại');
    } finally {
      setEnrolling(false);
    }
  };

  // Submit Assignment
  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showSubmitModal) return;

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
        alert('Nộp bài tập thành công!');
        setShowSubmitModal(null);
        setSubmitContent('');
        setSubmitFileUrl('');
        loadAssignments();
      }
    } catch (err: any) {
      alert(err.message || 'Nộp bài thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  // Create Assignment (Instructor)
  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssignTitle.trim() || !newAssignDueDate) {
      alert('Vui lòng nhập đầy đủ tiêu đề và hạn nộp bài tập.');
      return;
    }

    setCreatingAssign(true);
    try {
      const res = await fetchApi(`/courses/${courseId}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          title: newAssignTitle.trim(),
          description: newAssignDesc.trim() || undefined,
          due_date: new Date(newAssignDueDate).toISOString(),
          max_score: Number(newAssignMaxScore),
          weight: Number(newAssignWeight),
        }),
      });

      if (res.success) {
        setShowAddAssignmentModal(false);
        setNewAssignTitle('');
        setNewAssignDesc('');
        setNewAssignDueDate('');
        loadAssignments();
      }
    } catch (err: any) {
      alert(err.message || 'Không thể tạo bài tập.');
    } finally {
      setCreatingAssign(false);
    }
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
        alert(res.message || 'Đã thêm học viên thành công!');
        setNewStudentCode('');
        loadStudents();
      }
    } catch (err: any) {
      alert(err.message || 'Không thể thêm học viên.');
    } finally {
      setAddingStudent(false);
    }
  };

  // Remove student from course
  const handleRemoveStudent = async (studentId: string, name: string) => {
    if (!confirm(`Bạn có chắc muốn xóa học viên "${name}" khỏi khóa học này?`)) return;
    try {
      const res = await fetchApi(`/enrollments/courses/${courseId}/students/${studentId}`, {
        method: 'DELETE',
      });
      if (res.success) {
        loadStudents();
      }
    } catch (err: any) {
      alert(err.message || 'Không thể xóa học viên.');
    }
  };

  if (loading) {
    return <div className="text-center py-24 text-slate-400 font-semibold">Đang tải dữ liệu khóa học...</div>;
  }

  if (!course) {
    return <div className="text-center py-24 text-slate-500 font-bold">Không tìm thấy khóa học này.</div>;
  }

  // Define tabs list
  const tabs = [
    { key: 'overview' as TabKey, label: 'Tổng quan', icon: BookOpen },
    { key: 'lessons' as TabKey, label: `Bài học (${course.lessons?.length || 0})`, icon: PlayCircle },
    { key: 'materials' as TabKey, label: 'Tài liệu', icon: FolderDown },
    { key: 'assignments' as TabKey, label: 'Bài tập', icon: FileText },
    { key: 'quizzes' as TabKey, label: 'Kiểm tra & Quiz', icon: HelpCircle },
    ...(canManage ? [{ key: 'students' as TabKey, label: 'Học viên', icon: Users }] : []),
    ...(isEnrolled || canManage ? [{ key: 'grades' as TabKey, label: 'Sổ điểm', icon: Award }] : []),
    { key: 'calendar' as TabKey, label: 'Lịch học', icon: CalendarIcon },
  ];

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
              {course.course_code && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-900 text-white">
                  Mã môn: {course.course_code}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-snug">
              {course.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-medium">
              <span>Giảng viên: <strong className="text-slate-800">{course.instructor?.full_name}</strong></span>
              <span>•</span>
              <span>{course.lessons?.length || 0} bài học</span>
              <span>•</span>
              <span>{course._count?.enrollments || 0} học viên</span>
            </div>
          </div>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-3 w-full md:w-auto">
          {isEnrolled ? (
            <Link
              href={`/courses/${courseId}/learn`}
              className="w-full md:w-auto px-6 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-md shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 text-xs"
            >
              <PlayCircle className="w-4 h-4" />
              Vào Học Bài Ngay
            </Link>
          ) : (
            <button
              onClick={handleEnroll}
              disabled={enrolling}
              className="w-full md:w-auto px-6 py-3.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-2xl shadow-md shadow-brand-500/20 transition-all flex items-center justify-center gap-2 text-xs disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {enrolling ? 'Đang ghi danh...' : 'Đăng Ký Khóa Học'}
            </button>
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
            </div>

            {/* Instructor Info & Stats */}
            <div className="space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">Giảng viên hướng dẫn</h3>
                <div className="flex items-center gap-4">
                  <img
                    src={course.instructor?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(course.instructor?.full_name || 'GV')}`}
                    alt={course.instructor?.full_name}
                    className="w-14 h-14 rounded-2xl object-cover ring-2 ring-brand-500/20"
                  />
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{course.instructor?.full_name}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">{course.instructor?.email}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: LESSONS */}
        {/* ========================================================================= */}
        {activeTab === 'lessons' && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <PlayCircle className="w-5 h-5 text-brand-600" />
              Chương trình bài học chi tiết ({course.lessons?.length || 0} bài)
            </h3>

            <div className="space-y-3 pt-2">
              {course.lessons?.map((lesson: any, index: number) => (
                <div
                  key={lesson.id}
                  className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-xl bg-white text-slate-700 flex items-center justify-center text-xs font-black shadow-2xs border border-slate-200">
                      {index + 1}
                    </span>
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">{lesson.title}</h4>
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
                    {isEnrolled && (
                      <Link
                        href={`/courses/${courseId}/learn`}
                        className="px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 transition-colors"
                      >
                        Học bài
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: MATERIALS */}
        {/* ========================================================================= */}
        {activeTab === 'materials' && (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <FolderDown className="w-5 h-5 text-brand-600" />
                  Tài Liệu & Giáo Trình Học Phần
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Tải về slide bài giảng, giáo trình PDF và mã nguồn mẫu</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="overflow-hidden">
                  <h4 className="text-xs font-bold text-slate-900 truncate">Slide_BaiGiang_TongHop.pdf</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Tài liệu chính thức • 15.4 MB</p>
                  <span className="inline-block mt-2 text-[11px] font-bold text-brand-600 cursor-pointer hover:underline">
                    Tải xuống tệp
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="overflow-hidden">
                  <h4 className="text-xs font-bold text-slate-900 truncate">HuongDan_DoAn_MonHoc.docx</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Đề cương bài tập lớn • 4.2 MB</p>
                  <span className="inline-block mt-2 text-[11px] font-bold text-brand-600 cursor-pointer hover:underline">
                    Tải xuống tệp
                  </span>
                </div>
              </div>
            </div>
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

                        {!canManage && (
                          <button
                            onClick={() => {
                              setShowSubmitModal(a);
                              setSubmitContent(mySub?.content || '');
                              setSubmitFileUrl(mySub?.file_url || '');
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
          <div className="bg-white rounded-3xl border border-slate-200/80 p-8 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-brand-600" />
                Kiểm Tra & Đánh Giá Năng Lực (Quiz)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Hệ thống câu hỏi trắc nghiệm tự động chấm điểm và đo lường sự tiến bộ</p>
            </div>

            <div className="space-y-3">
              {course.lessons?.flatMap((l: any) => l.quizzes || []).length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Khóa học hiện chưa có bài kiểm tra trắc nghiệm.
                </div>
              ) : (
                course.lessons
                  ?.flatMap((l: any) => l.quizzes || [])
                  .map((q: any) => (
                    <div
                      key={q.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 flex items-center justify-between"
                    >
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">{q.title}</h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Thời gian: {q.time_limit || 15} phút • Điểm đạt: {q.pass_percentage || 80}%
                        </p>
                      </div>

                      <button
                        onClick={() => router.push(`/courses/${courseId}/learn`)}
                        className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-sm"
                      >
                        Bắt Đầu Làm Quiz
                      </button>
                    </div>
                  ))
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
                            <img
                              src={item.student?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(item.student?.full_name || 'SV')}`}
                              alt={item.student?.full_name}
                              className="w-8 h-8 rounded-lg object-cover"
                            />
                            <div>
                              <span className="font-bold text-slate-900 block">{item.student?.full_name}</span>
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
                onClick={() => setShowSubmitModal(null)}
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
                  placeholder="Ghi chú câu trả lời hoặc tóm tắt nội dung bài nộp..."
                  value={submitContent}
                  onChange={(e) => setSubmitContent(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Đường dẫn tệp đính kèm (Google Drive / GitHub / PDF)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={submitFileUrl}
                  onChange={(e) => setSubmitFileUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(null)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 disabled:opacity-50"
                >
                  {submitting ? 'Đang nộp...' : 'Xác Nhận Nộp Bài'}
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
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900">Tạo Bài Tập Mới Cho Khóa Học</h3>
                <p className="text-xs text-slate-500">Tự động đồng bộ cột điểm vào sổ điểm và lịch học</p>
              </div>
              <button
                onClick={() => setShowAddAssignmentModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAssignment} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Tiêu đề bài tập *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Bài tập 02: Viết RESTful API & Unit Testing"
                  value={newAssignTitle}
                  onChange={(e) => setNewAssignTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Trọng số môn học (%) *</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={newAssignWeight}
                    onChange={(e) => setNewAssignWeight(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Hạn nộp bài *</label>
                  <input
                    type="datetime-local"
                    required
                    value={newAssignDueDate}
                    onChange={(e) => setNewAssignDueDate(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Mô tả / Đề bài chi tiết</label>
                <textarea
                  rows={3}
                  placeholder="Yêu cầu và hướng dẫn làm bài tập..."
                  value={newAssignDesc}
                  onChange={(e) => setNewAssignDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddAssignmentModal(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingAssign}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 disabled:opacity-50"
                >
                  {creatingAssign ? 'Đang tạo...' : 'Giao Bài Tập'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
