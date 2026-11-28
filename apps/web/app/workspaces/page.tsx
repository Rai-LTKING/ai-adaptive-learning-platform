'use client';

import AuthGate from '../../components/AuthGate';
import React, { useState, useEffect } from 'react';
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
import { useEscapeClose } from '../../components/ui/Overlay';
import { HeroBackdrop, SkeletonCards, cardSurface } from '../../components/ui';

const MAX_SELF_CREATED_WORKSPACES = 4;

function WorkspacesDirectoryPage() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showConfirm, showAlert } = useModal();
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  useEscapeClose(showCreateModal, () => setShowCreateModal(false));
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  useEscapeClose(Boolean(openMenuId), () => setOpenMenuId(null));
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
      alert(err.message || 'Lỗi khi tạo Không gian làm việc.');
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
    <div className="w-full max-w-7xl mx-auto px-4 py-8">
      {/* Header Banner */}
      <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-900 via-indigo-800 to-violet-900 p-6 text-white shadow-xl shadow-indigo-950/20 mb-8 sm:p-8 animate-fade-up">
        <HeroBackdrop className="-z-10" />
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 backdrop-blur rounded-full text-xs font-semibold mb-3 text-indigo-200">
            <Users className="w-3.5 h-3.5" />
            <span>Cộng tác thời gian thực</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                        Không Gian Học Tập Nhóm

          </h1>
          <p className="mt-2 text-sm text-indigo-100/90 leading-relaxed">
            Whiteboard, Live Docs, Kanban và họp nhóm Jitsi Meet.
          </p>

          <button
            onClick={() => setShowCreateModal(true)}
            className="mt-5 inline-flex items-center gap-2 whitespace-nowrap px-4 py-2.5 bg-white text-indigo-900 rounded-xl text-xs font-bold shadow-lg transition-ui hover:-translate-y-0.5 hover:bg-indigo-50"
          >
            <Plus className="w-4 h-4" />
                        <span>Tạo Không Gian Học Tập Mới</span>
          </button>
        </div>

        {/* Số liệu nhanh + hạn mức nhóm tự tạo */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:w-[26rem]">
          {[
            { label: 'Nhóm môn học', value: courseWorkspaces.length, icon: GraduationCap },
            { label: 'Nhóm tự tạo', value: selfCreatedWorkspaces.length, icon: Layers },
            { label: 'Công việc', value: workspaces.reduce((sum, w) => sum + (w._count?.tasks || 0), 0), icon: CheckSquare },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm">
              <Icon className="mb-1.5 h-4 w-4 text-amber-300" />
              <p className="text-xl font-bold leading-none tabular-nums">{value}</p>
              <p className="mt-1 truncate text-xs text-indigo-200">{label}</p>
            </div>
          ))}
          <div className="col-span-3 flex items-center gap-2 text-xs text-indigo-200">
            <span className="whitespace-nowrap">Tự tạo {myOwnSelfCreatedCount}/{MAX_SELF_CREATED_WORKSPACES}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
              <span className="block h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-400 transition-bar duration-[400ms]" style={{ width: `${Math.min(100, (myOwnSelfCreatedCount / MAX_SELF_CREATED_WORKSPACES) * 100)}%` }} />
            </span>
          </div>
        </div>
        </div>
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

                <div className="whitespace-nowrap rounded-full bg-white border border-slate-200 px-3 py-1 text-xs text-slate-600 font-semibold shadow-2xs tabular-nums">
          {filteredWorkspaces.length}&nbsp;nhóm
        </div>
      </div>

      {loading ? (
        <SkeletonCards count={3} label="Đang tải nhóm học tập" />
      ) : filteredWorkspaces.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500 shadow-sm">
          <Layers className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">Chưa có Không gian học tập nào</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Bạn chưa tham gia nhóm nào.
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
                  Không gian chung của cả lớp, không đổi tên hay xóa được.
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
                  Khóa học này đã có Không gian cộng tác lớp học ("{existingCourseWorkspace.name}"). Hãy vào không gian có sẵn.
                </div>
              )}

              {workspaceType !== 'COURSE_GROUP' && myOwnSelfCreatedCount >= MAX_SELF_CREATED_WORKSPACES && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                  Bạn đã tạo đủ {MAX_SELF_CREATED_WORKSPACES} nhóm — xóa bớt nhóm cũ để tạo mới.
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
                    Tạo nhóm chat liên kết, đồng bộ thành viên hai chiều.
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
                    Người ngoài phải được duyệt mới tham gia.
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
        <div className={`${cardSurface} relative isolate overflow-hidden p-5 flex flex-col justify-between group`}>
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1.5 ${ws.workspace_type === 'ASSIGNMENT_TEAM' ? 'bg-gradient-to-r from-amber-400 to-orange-400' : ws.workspace_type === 'STUDY_POD' ? 'bg-gradient-to-r from-emerald-400 to-teal-400' : 'bg-gradient-to-r from-brand-500 to-violet-500'}`} />
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="whitespace-nowrap px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-lg text-xs font-bold">
            {ws.workspace_type === 'ASSIGNMENT_TEAM' ? 'Nhóm Đồ Án' : ws.workspace_type === 'STUDY_POD' ? 'Nhóm Tự Học' : 'Nhóm Môn Học'}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">{ws.members?.length || 1}&nbsp;thành viên</span>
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
          className="inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white rounded-xl text-xs font-semibold transition-ui"
        >
          <span>Vào phòng</span>
          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}

/** Chặn theo đăng nhập/vai trò bằng AuthGate dùng chung. */
export default function GuardedWorkspacesDirectoryPage(props: any) {
  return (
    <AuthGate>
      <WorkspacesDirectoryPage {...props} />
    </AuthGate>
  );
}
