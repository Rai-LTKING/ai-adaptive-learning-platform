'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { fetchApi } from '../../lib/api';
import { LayoutDashboard, Plus, BookOpen, Users, HelpCircle, CheckCircle2, FileText, Layers, ShieldCheck, Video, Clock } from 'lucide-react';

export default function InstructorDashboard() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [courses, setCourses] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Form states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newLevel, setNewLevel] = useState('BEGINNER');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  // Add Lesson states
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonVideo, setLessonVideo] = useState('');
  const [addingLesson, setAddingLesson] = useState(false);

  const loadData = async () => {
    try {
      const [coursesRes, catRes] = await Promise.all([
        fetchApi('/courses/instructor/my-created'),
        fetchApi('/categories')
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
          status: 'PUBLISHED'
        })
      });

      if (res.success) {
        setShowCreateModal(false);
        setNewTitle('');
        setNewDesc('');
        await loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Lỗi khi tạo khóa học');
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
          order_index: 99
        })
      });

      if (res.success) {
        alert('Thêm bài học mới thành công!');
        setSelectedCourseId(null);
        setLessonTitle('');
        setLessonContent('');
        setLessonVideo('');
        await loadData();
      }
    } catch (err: any) {
      alert(err.message || 'Lỗi khi thêm bài học');
    } finally {
      setAddingLesson(false);
    }
  };

  if (authLoading || loading) {
    return <div className="text-center py-20 text-slate-400">Đang kiểm tra quyền truy cập...</div>;
  }

  // Nếu là Giảng viên đang chờ phê duyệt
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
            Sau khi Admin xác nhận phê duyệt hồ sơ trong bảng quản lý, bạn sẽ có toàn quyền tạo khóa học và ngân hàng đề thi.
          </p>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-left text-xs space-y-2 text-slate-700 mb-6">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Xác thực Email OTP: Đã hoàn tất
            </div>
            <div className="flex items-center gap-2 font-bold text-amber-700">
              <Clock className="w-4 h-4 text-amber-600" /> Phê duyệt bởi Admin: Đang chờ duyệt
            </div>
          </div>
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

  // Nếu là Giảng viên bị từ chối
  if (user?.role === 'INSTRUCTOR' && user?.instructor_status === 'REJECTED') {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-3xl p-8 text-center shadow-xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-red-50 text-red-600 mb-4 ring-8 ring-red-50/50">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-black text-slate-900 mb-2">Yêu Cầu Chưa Được Chấp Thuận</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Hồ sơ Giảng viên của bạn hiện chưa được Quản trị viên chấp thuận. Vui lòng liên hệ bộ phận hỗ trợ quản trị để được hướng dẫn bổ sung thông tin.
          </p>
          <a
            href="/"
            className="inline-block w-full py-3 px-4 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl transition-all shadow-md text-sm text-center"
          >
            Trở về Trang Chủ
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> Bảng điều khiển Giảng viên & Admin
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
            Quản Lý Khóa Học & Bài Giảng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Xây dựng nội dung, bài tập trắc nghiệm và theo dõi học viên
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-brand-500/20 transition-all flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Tạo Khóa Học Mới
        </button>
      </div>

      {/* Courses List */}
      <div className="mt-8 space-y-6">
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
                className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-bold text-brand-600 bg-brand-50 px-2.5 py-1 rounded-md">
                      {c.category?.name}
                    </span>
                    <span className="font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-600">
                      {c.status}
                    </span>
                  </div>

                  <h3 className="font-bold text-base text-slate-900 line-clamp-2">{c.title}</h3>
                  <p className="text-xs text-slate-500 mt-2 line-clamp-2">{c.description}</p>

                  <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-100 text-xs">
                    <div className="p-2 rounded-lg bg-slate-50">
                      <span className="text-slate-400 block">Bài học</span>
                      <span className="font-bold text-slate-700 text-sm">{c._count?.lessons || 0}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50">
                      <span className="text-slate-400 block">Ghi danh</span>
                      <span className="font-bold text-slate-700 text-sm">{c._count?.enrollments || 0}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-2">
                  <button
                    onClick={() => setSelectedCourseId(c.id)}
                    className="flex-1 py-2 px-3 bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm bài học
                  </button>
                  <a
                    href={`/courses/${c.id}`}
                    className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors"
                  >
                    Xem
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal 1: Create Course */}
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

      {/* Modal 2: Add Lesson */}
      {selectedCourseId && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-lg w-full shadow-2xl space-y-4">
            <h2 className="text-xl font-black text-slate-900">Thêm Bài Học Mới</h2>

            <form onSubmit={handleAddLesson} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tiêu đề bài học</label>
                <input
                  type="text"
                  required
                  value={lessonTitle}
                  onChange={(e) => setLessonTitle(e.target.value)}
                  placeholder="VD: Bài 3: Tích hợp RabbitMQ và WebSocket"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Link Video bài giảng (Youtube URL)</label>
                <input
                  type="text"
                  value={lessonVideo}
                  onChange={(e) => setLessonVideo(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nội dung bài học (Markdown / Text)</label>
                <textarea
                  rows={4}
                  value={lessonContent}
                  onChange={(e) => setLessonContent(e.target.value)}
                  placeholder="Chi tiết kiến thức bài giảng..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedCourseId(null)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 font-bold hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={addingLesson}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl shadow-md disabled:opacity-50"
                >
                  {addingLesson ? 'Đang thêm...' : 'Lưu Bài Học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
