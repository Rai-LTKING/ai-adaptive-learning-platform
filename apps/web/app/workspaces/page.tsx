'use client';

import React, { useState, useEffect } from 'react';
import { notify } from '../../lib/notify';
import { useAuth } from '../../lib/auth-context';
import { useSocket } from '../../lib/socket-context';
import { fetchCollabApi, fetchApi } from '../../lib/api';
import Link from 'next/link';
import { useModal } from '../../lib/modal-context';
import {
  Users,
  Plus,
  BookOpen,
  Calendar,
  CheckSquare,
  ArrowRight,
  Search,
  FolderPlus,
  X,
  Layers,
  GraduationCap,
  MoreVertical,
  Pencil,
  Trash2,
} from 'lucide-react';

const MAX_SELF_CREATED_WORKSPACES = 4;

export default function WorkspacesDirectoryPage() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showConfirm, showAlert } = useModal();
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState('');

  // Form states
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [courseId, setCourseId] = useState('');
  const [workspaceType, setWorkspaceType] = useState('STUDY_POD');
  const [syncChat, setSyncChat] = useState(true);
  const [isApprovalRequired, setIsApprovalRequired] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadData();
  }, [user]);

  // "Nhóm học tập môn học" (COURSE_GROUP) is reserved for the one workspace auto-provisioned
  // per course — never something a student/instructor can freely self-declare without picking
  // a real course, or it would escape both the rename/delete protection and the self-created cap.
  useEffect(() => {
    if (courseId) {
      setWorkspaceType('COURSE_GROUP');
    } else {
      setWorkspaceType((prev) => (prev === 'COURSE_GROUP' ? 'STUDY_POD' : prev));
    }
  }, [courseId]);

  // Realtime: a course/enrollment change elsewhere (lms-api) can auto-provision or
  // add us to a workspace — refresh the list live instead of waiting for a reload.
  useEffect(() => {
    if (!socket) return;
    const handleWorkspaceAdded = () => loadData();
    const handleMemberAdded = () => loadData();
    const handleWorkspaceRemoved = (data: { workspaceId: string }) => {
      setWorkspaces((prev) => prev.filter((w) => w.id !== data.workspaceId));
    };
    socket.on('workspace_added', handleWorkspaceAdded);
    socket.on('member_added', handleMemberAdded);
    socket.on('workspace_removed', handleWorkspaceRemoved);
    return () => {
      socket.off('workspace_added', handleWorkspaceAdded);
      socket.off('member_added', handleMemberAdded);
      socket.off('workspace_removed', handleWorkspaceRemoved);
    };
  }, [socket]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [wsRes, coursesRes] = await Promise.all([
        fetchCollabApi('/api/workspaces'),
        fetchApi('/courses').catch(() => ({ success: false, data: [] })),
      ]);

      if (wsRes.success) setWorkspaces(wsRes.data || []);
      if (coursesRes.success) {
        // Normalize: API may return array directly, or { courses: [] }, or { data: [] }
        const raw = coursesRes.data;
        const normalized = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.courses)
          ? raw.courses
          : Array.isArray(raw?.data)
          ? raw.data
          : [];
        setCourses(normalized);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSubmitting(true);
    try {
      const res = await fetchCollabApi('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          courseId: courseId || undefined,
          workspaceType,
          syncChat,
          isApprovalRequired,
        }),
      });

      if (res.success) {
        setShowCreateModal(false);
        setName('');
        setDescription('');
        setCourseId('');
        loadData();
      }
    } catch (err: any) {
      notify.error(err.message || 'Lỗi khi tạo Không gian làm việc.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteWorkspace = async (ws: any) => {
    setOpenMenuId(null);
    if (!(await showConfirm({ message: `Xóa vĩnh viễn "${ws.name}"? Toàn bộ tin nhắn thảo luận, bảng trắng, tài liệu và bảng Kanban trong không gian này sẽ bị xóa.`, type: 'danger' })))
      return;
    try {
      const res = await fetchCollabApi(`/api/workspaces/${ws.id}`, { method: 'DELETE' });
      if (res.success) {
        setWorkspaces((prev) => prev.filter((w) => w.id !== ws.id));
      } else {
        showAlert({ message: res.message || 'Không thể xóa không gian học tập.', type: 'error' });
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể xóa không gian học tập.', type: 'error' });
    }
  };

  const handleStartRename = (ws: any) => {
    setOpenMenuId(null);
    setRenamingId(ws.id);
    setRenameInput(ws.name);
  };

  const handleSaveRename = async (wsId: string) => {
    if (!renameInput.trim()) return;
    try {
      const res = await fetchCollabApi(`/api/workspaces/${wsId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: renameInput.trim() }),
      });
      if (res.success) {
        setWorkspaces((prev) => prev.map((w) => (w.id === wsId ? { ...w, name: renameInput.trim() } : w)));
      } else {
        showAlert({ message: res.message || 'Không thể đổi tên.', type: 'error' });
      }
    } catch (err: any) {
      showAlert({ message: err.message || 'Không thể đổi tên.', type: 'error' });
    } finally {
      setRenamingId(null);
    }
  };

  // A course only ever has one COURSE_GROUP workspace (auto-provisioned when the course is
  // created). Detect it so the modal can point to it instead of offering to create a duplicate.
  const existingCourseWorkspace = courseId
    ? workspaces.find((w) => (w.course_id || w.course?.id) === courseId && w.workspace_type === 'COURSE_GROUP')
    : null;

  const filteredWorkspaces = workspaces.filter(
    (w) =>
      w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      w.course?.title?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // #25: separate "belongs to a course" (auto-provisioned, protected) from "self-created"
  // (deletable/renamable, capped at MAX_SELF_CREATED_WORKSPACES) instead of one flat grid.
  const courseWorkspaces = filteredWorkspaces.filter((w) => w.workspace_type === 'COURSE_GROUP');
  const selfCreatedWorkspaces = filteredWorkspaces.filter((w) => w.workspace_type !== 'COURSE_GROUP');
  const myOwnSelfCreatedCount = workspaces.filter(
    (w) => w.workspace_type !== 'COURSE_GROUP' && (w.created_by === user?.id || w.creator?.id === user?.id)
  ).length;

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 rounded-3xl p-8 text-white shadow-xl mb-8 relative overflow-hidden">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 backdrop-blur rounded-full text-xs font-semibold mb-3 text-indigo-200">
            <Users className="w-3.5 h-3.5" />
            <span>Không Gian Học Tập Cộng Tác Thời Gian Thực</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Collaborative Study Workspaces
          </h1>
          <p className="mt-2 text-sm text-indigo-100/90 leading-relaxed">
            Không gian làm việc nhóm tích hợp Bảng trắng tương tác Whiteboard, Tài liệu sống Live Docs, Bảng Kanban phân công nhiệm vụ và Họp nhóm trực tuyến Jitsi Meet.
          </p>

          <button
            onClick={() => setShowCreateModal(true)}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 bg-white text-indigo-900 rounded-xl text-xs font-bold shadow hover:bg-indigo-50 hover:scale-105 active:scale-95 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo Không Gian Học Tập Mới</span>
          </button>
        </div>

        <div className="absolute right-0 bottom-0 top-0 w-1/3 opacity-10 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]" />
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Tìm kiếm nhóm học tập..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-sm"
          />
        </div>

        <div className="text-xs text-slate-500 font-medium">
          Đang hiển thị {filteredWorkspaces.length} Không gian làm việc
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-slate-500">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs">Đang tải danh sách nhóm...</p>
        </div>
      ) : filteredWorkspaces.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500 shadow-sm">
          <Layers className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">Chưa có Không gian học tập nào</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Bạn chưa tham gia nhóm nào. Hãy bấm nút tạo nhóm mới để cùng bạn bè trao đổi và làm đồ án!
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold hover:bg-indigo-700 transition"
          >
            Tạo nhóm ngay
          </button>
        </div>
      ) : (
        <div className="space-y-10">
          {/* Course-linked workspaces (auto-provisioned, protected — no rename/delete) */}
          {courseWorkspaces.length > 0 && (
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-700 mb-3">
                <GraduationCap className="w-4 h-4 text-indigo-600" />
                <span>Nhóm Môn Học ({courseWorkspaces.length})</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {courseWorkspaces.map((ws) => (
                  <WorkspaceCard key={ws.id} ws={ws} canManage={false} />
                ))}
              </div>
            </div>
          )}

          {/* Self-created workspaces — deletable/renamable, capped at MAX_SELF_CREATED_WORKSPACES */}
          {selfCreatedWorkspaces.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-700">
                  <Layers className="w-4 h-4 text-purple-600" />
                  <span>Nhóm Tự Tạo ({selfCreatedWorkspaces.length})</span>
                </h2>
                <span className="text-xs font-semibold text-slate-500">
                  {myOwnSelfCreatedCount}/{MAX_SELF_CREATED_WORKSPACES} nhóm tự tạo
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {selfCreatedWorkspaces.map((ws) => {
                  const isOwnedByMe = ws.created_by === user?.id || ws.creator?.id === user?.id;
                  return (
                    <WorkspaceCard
                      key={ws.id}
                      ws={ws}
                      canManage={isOwnedByMe}
                      isRenaming={renamingId === ws.id}
                      renameInput={renameInput}
                      onRenameInputChange={setRenameInput}
                      onSaveRename={() => handleSaveRename(ws.id)}
                      onCancelRename={() => setRenamingId(null)}
                      menuOpen={openMenuId === ws.id}
                      onToggleMenu={() => setOpenMenuId(openMenuId === ws.id ? null : ws.id)}
                      onStartRename={() => handleStartRename(ws)}
                      onDelete={() => handleDeleteWorkspace(ws)}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CREATE WORKSPACE MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-slate-800">
                <FolderPlus className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base">Tạo Không Gian Học Tập Mới</h3>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-500 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateWorkspace} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tên nhóm học tập / đồ án <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: Nhóm 04 - Đồ án Công Nghệ Phần Mềm"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {user?.role !== 'STUDENT' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Môn học liên quan</label>
                  <select
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="">-- Nhóm tự học tự do (Không theo môn) --</option>
                    {Array.isArray(courses) && courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.course_code ? `[${c.course_code}] ` : ''}{c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {courseId ? (
                <div className="p-3 bg-indigo-50/60 border border-indigo-100 rounded-xl text-xs text-indigo-700">
                  Đây sẽ là Không gian cộng tác chính thức của môn học đã chọn — dùng chung cho cả lớp, không thể đổi tên/xóa và không tính vào giới hạn nhóm tự tạo.
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mục đích nhóm</label>
                  <select
                    value={workspaceType}
                    onChange={(e) => setWorkspaceType(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="ASSIGNMENT_TEAM">Nhóm làm bài tập lớn / Đồ án (Project Team)</option>
                    <option value="STUDY_POD">Nhóm ôn thi / Tự học tự do</option>
                  </select>
                </div>
              )}

              {existingCourseWorkspace && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                  Khóa học này đã có Không gian cộng tác lớp học ("{existingCourseWorkspace.name}"). Mỗi khóa học chỉ có một không gian chung — hãy vào không gian có sẵn thay vì tạo mới.
                </div>
              )}

              {workspaceType !== 'COURSE_GROUP' && myOwnSelfCreatedCount >= MAX_SELF_CREATED_WORKSPACES && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                  Bạn đã tự tạo đủ {MAX_SELF_CREATED_WORKSPACES} Không gian học tập — hãy xóa bớt nhóm cũ trong mục "Nhóm Tự Tạo" nếu muốn tạo nhóm mới.
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mô tả mục tiêu của nhóm</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mục tiêu hoàn thành đồ án, lịch hẹn học..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-indigo-50/60 border border-indigo-100 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncChat}
                  onChange={(e) => setSyncChat(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-indigo-600"
                />
                <span>
                  <span className="block font-semibold text-slate-700">Đồng bộ với Nhóm chat</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Tự động tạo một Nhóm chat liên kết — thêm/xóa thành viên ở Workspace sẽ tự động cập nhật ở Nhóm chat trong trang Tin nhắn và ngược lại.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 bg-amber-50/60 border border-amber-100 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={isApprovalRequired}
                  onChange={(e) => setIsApprovalRequired(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-600"
                />
                <span>
                  <span className="block font-semibold text-slate-700">Yêu cầu duyệt thành viên mới</span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Người ngoài phải gửi yêu cầu và được Nhóm trưởng/Giảng viên duyệt trước khi được tham gia nhóm.
                  </span>
                </span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-semibold hover:bg-slate-200 transition"
                >
                  Hủy
                </button>
                {existingCourseWorkspace ? (
                  <Link
                    href={`/workspaces/${existingCourseWorkspace.id}`}
                    className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition shadow"
                  >
                    Đi tới không gian đã có
                  </Link>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting || !name.trim() || (workspaceType !== 'COURSE_GROUP' && myOwnSelfCreatedCount >= MAX_SELF_CREATED_WORKSPACES)}
                    className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50 transition shadow"
                  >
                    {submitting ? 'Đang tạo...' : 'Tạo không gian'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// One workspace card — shared by the "Nhóm Môn Học" and "Nhóm Tự Tạo" sections. Only
// self-created cards (canManage) get the "..." rename/delete menu; course-linked ones never do.
function WorkspaceCard({
  ws,
  canManage,
  isRenaming,
  renameInput,
  onRenameInputChange,
  onSaveRename,
  onCancelRename,
  menuOpen,
  onToggleMenu,
  onStartRename,
  onDelete,
}: {
  ws: any;
  canManage: boolean;
  isRenaming?: boolean;
  renameInput?: string;
  onRenameInputChange?: (v: string) => void;
  onSaveRename?: () => void;
  onCancelRename?: () => void;
  menuOpen?: boolean;
  onToggleMenu?: () => void;
  onStartRename?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md hover:border-indigo-300 transition flex flex-col justify-between group relative">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-lg text-xs font-bold">
            {ws.workspace_type === 'ASSIGNMENT_TEAM' ? 'Nhóm Đồ Án' : ws.workspace_type === 'STUDY_POD' ? 'Nhóm Tự Học' : 'Nhóm Môn Học'}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              <span>{ws.members?.length || 1} thành viên</span>
            </span>
            {canManage && (
              <div className="relative">
                <button
                  onClick={onToggleMenu}
                  className="p-1 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                  title="Tùy chọn"
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-20" onClick={(e) => { e.stopPropagation(); onToggleMenu?.(); }} />
                    <div className="absolute right-0 top-full mt-1 w-40 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 text-xs z-30">
                      <button
                        onClick={onStartRename}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 transition"
                      >
                        <Pencil className="w-3.5 h-3.5 text-slate-500" />
                        <span>Đổi tên</span>
                      </button>
                      <button
                        onClick={onDelete}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-rose-50 text-rose-600 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        <span>Xóa nhóm</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {isRenaming ? (
          <div className="flex items-center gap-1.5 mb-1">
            <input
              type="text"
              value={renameInput}
              onChange={(e) => onRenameInputChange?.(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onSaveRename?.()}
              autoFocus
              className="flex-1 min-w-0 px-2 py-1 border border-indigo-300 rounded-lg text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button onClick={onSaveRename} className="text-emerald-600 hover:text-emerald-700 text-xs font-bold flex-shrink-0">
              Lưu
            </button>
            <button onClick={onCancelRename} className="text-slate-500 hover:text-slate-600 text-xs flex-shrink-0">
              Hủy
            </button>
          </div>
        ) : (
          <h3 className="font-bold text-base text-slate-800 group-hover:text-indigo-600 transition truncate">
            {ws.name}
          </h3>
        )}

        {ws.course && (
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-slate-500" />
            <span className="truncate">{ws.course.title}</span>
          </p>
        )}

        {ws.description && (
          <p className="text-xs text-slate-500 mt-2 line-clamp-2 leading-relaxed">
            {ws.description}
          </p>
        )}
      </div>

      <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <CheckSquare className="w-3.5 h-3.5 text-slate-500" />
          <span>{ws._count?.tasks || 0} công việc</span>
        </div>

        <Link
          href={`/workspaces/${ws.id}`}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white rounded-xl text-xs font-semibold transition"
        >
          <span>Vào phòng</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
