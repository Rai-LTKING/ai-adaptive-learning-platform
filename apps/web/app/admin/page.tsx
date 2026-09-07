'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import { fetchApi } from '../../lib/api';
import {
  ShieldCheck,
  Users,
  GraduationCap,
  Briefcase,
  Search,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Unlock,
  Trash2,
  ShieldAlert,
  RefreshCw,
  Mail,
  UserPlus,
  X,
  Check,
  Bell,
  Clock,
  KeyRound,
  Sparkles,
} from 'lucide-react';

interface ManagedUser {
  id: string;
  email: string;
  full_name: string;
  role: 'ADMIN' | 'INSTRUCTOR' | 'STUDENT';
  avatar_url?: string;
  is_verified: boolean;
  is_locked?: boolean;
  lock_reason?: string | null;
  instructor_status?: string | null;
  created_at: string;
  _count?: {
    instructed_courses: number;
    enrollments: number;
  };
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [usersList, setUsersList] = useState<ManagedUser[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'INSTRUCTOR' | 'STUDENT' | 'PENDING_INSTRUCTOR'>('ALL');

  // Modal State for Admin Creating User
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createFullName, setCreateFullName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<Role>('INSTRUCTOR');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');

  // Password criteria for Admin user creation
  const hasMinLength = createPassword.length >= 8;
  const hasLowerAndUpper = /[a-z]/.test(createPassword) && /[A-Z]/.test(createPassword);
  const hasNumber = /\d/.test(createPassword);
  const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(createPassword);
  const isCreatePasswordStrong = hasMinLength && hasLowerAndUpper && hasNumber && hasSpecialChar;

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [usersRes, notifRes] = await Promise.all([
        fetchApi('/auth/users'),
        fetchApi('/auth/admin/notifications').catch(() => ({ success: false, data: { notifications: [] } })),
      ]);

      if (usersRes.success && usersRes.data?.users) {
        setUsersList(usersRes.data.users);
      }
      if (notifRes.success && notifRes.data?.notifications) {
        setNotifications(notifRes.data.notifications);
      }
    } catch (err: any) {
      setError(err.message || 'Không thể tải danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading && user?.role === 'ADMIN') {
      loadData();
    }
  }, [authLoading, user]);

  // Handle Approve Instructor
  const handleApproveInstructor = async (id: string, name: string) => {
    try {
      const res = await fetchApi(`/auth/instructors/${id}/approve`, {
        method: 'PUT',
      });
      if (res.success) {
        setSuccessMsg(`Đã phê duyệt quyền Giảng viên thành công cho ${name}!`);
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Phê duyệt thất bại.');
    }
  };

  // Handle Reject Instructor
  const handleRejectInstructor = async (id: string, name: string) => {
    if (!confirm(`Bạn có chắc chắn muốn từ chối quyền Giảng viên của ${name}?`)) return;
    try {
      const res = await fetchApi(`/auth/instructors/${id}/reject`, {
        method: 'PUT',
      });
      if (res.success) {
        setSuccessMsg(`Đã từ chối cấp quyền Giảng viên cho ${name}.`);
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Từ chối thất bại.');
    }
  };

  // Handle Create User Submit by Admin
  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');

    if (!isCreatePasswordStrong) {
      setCreateError('Mật khẩu chưa đủ mạnh. Cần tối thiểu 8 ký tự gồm chữ hoa, thường, số và ký tự đặc biệt.');
      return;
    }

    setCreateLoading(true);
    try {
      const res = await fetchApi('/auth/admin/create-user', {
        method: 'POST',
        body: JSON.stringify({
          full_name: createFullName,
          email: createEmail,
          password: createPassword,
          role: createRole,
        }),
      });

      if (res.success) {
        setSuccessMsg(res.message || 'Khởi tạo tài khoản mới thành công!');
        setShowCreateModal(false);
        setCreateFullName('');
        setCreateEmail('');
        setCreatePassword('');
        setCreateRole('INSTRUCTOR');
        await loadData();
      }
    } catch (err: any) {
      setCreateError(err.message || 'Không thể tạo tài khoản.');
    } finally {
      setCreateLoading(false);
    }
  };

  // Action Confirmation State (Lock / Unlock / Delete)
  const [confirmAction, setConfirmAction] = useState<{
    type: 'LOCK' | 'UNLOCK' | 'DELETE';
    user: ManagedUser;
    reason?: string;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Execute Lock, Unlock, or Delete Action
  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      if (confirmAction.type === 'LOCK') {
        const res = await fetchApi(`/auth/users/${confirmAction.user.id}/lock`, {
          method: 'PUT',
          body: JSON.stringify({
            reason: confirmAction.reason?.trim() || 'Tài khoản bị tạm khóa bởi Quản trị viên hệ thống.',
          }),
        });
        if (res.success) {
          setSuccessMsg(res.message || `Đã khóa tài khoản của ${confirmAction.user.full_name}.`);
          await loadData();
        }
      } else if (confirmAction.type === 'UNLOCK') {
        const res = await fetchApi(`/auth/users/${confirmAction.user.id}/unlock`, {
          method: 'PUT',
        });
        if (res.success) {
          setSuccessMsg(res.message || `Đã gỡ khóa tài khoản cho ${confirmAction.user.full_name}.`);
          await loadData();
        }
      } else if (confirmAction.type === 'DELETE') {
        const res = await fetchApi(`/auth/users/${confirmAction.user.id}`, {
          method: 'DELETE',
        });
        if (res.success) {
          setSuccessMsg(res.message || `Đã xóa tài khoản ${confirmAction.user.full_name} khỏi hệ thống.`);
          await loadData();
        }
      }
      setConfirmAction(null);
    } catch (err: any) {
      setError(err.message || 'Thao tác không thành công.');
    } finally {
      setActionLoading(false);
    }
  };

  // If loading user session
  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  // Access Denied Screen if NOT ADMIN
  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-red-50 text-red-600 mb-4">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-black text-slate-900 mb-2">Quyền Truy Cập Bị Giới Hạn</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Khu vực này chỉ dành riêng cho tài khoản có vai trò{' '}
            <strong className="text-purple-600">QUẢN TRỊ VIÊN (ADMIN)</strong>. Bạn hiện đang đăng nhập
            với vai trò <strong>{user?.role || 'Khách'}</strong>.
          </p>
          <div className="space-y-3">
            <Link
              href="/login"
              className="w-full py-3 px-4 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl shadow-lg shadow-purple-500/20 transition-all flex items-center justify-center gap-2 text-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              Đăng Nhập Với Quyền Quản Trị Viên
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Pending Instructors list
  const pendingInstructors = usersList.filter(
    (u) => u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING'
  );

  // Filtered Users
  const filteredUsers = usersList.filter((u) => {
    const matchesSearch =
      u.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email.toLowerCase().includes(searchTerm.toLowerCase());

    if (roleFilter === 'PENDING_INSTRUCTOR') {
      return matchesSearch && u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING';
    }

    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  // Role Statistics
  const totalCount = usersList.length;
  const studentCount = usersList.filter((u) => u.role === 'STUDENT').length;
  const instructorCount = usersList.filter((u) => u.role === 'INSTRUCTOR').length;
  const adminCount = usersList.filter((u) => u.role === 'ADMIN').length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 pb-6 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-purple-100 text-purple-800 text-xs font-black uppercase tracking-wider mb-2">
            <ShieldCheck className="w-4 h-4 text-purple-700" />
            Admin Security Console
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Quản Trị Người Dùng & Phân Quyền Hệ Thống
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Phê duyệt quyền Giảng viên, cấp tài khoản Admin & Giám sát bảo mật OTP.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-95 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 transition-all"
          >
            <UserPlus className="w-4 h-4" />
            + Tạo Tài Khoản Mới
          </button>
          <button
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-700 shadow-sm transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            Làm Mới
          </button>
        </div>
      </div>

      {/* Success / Error Banners */}
      {successMsg && (
        <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            {successMsg}
          </div>
          <button onClick={() => setSuccessMsg('')} className="text-emerald-600 hover:text-emerald-800 font-bold">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
            {error}
          </div>
          <button onClick={() => setError('')} className="text-red-500 hover:text-red-700 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* PENDING INSTRUCTOR APPROVALS ALERT BOX */}
      {pendingInstructors.length > 0 && (
        <div className="mb-8 p-6 rounded-3xl bg-gradient-to-r from-amber-500/10 via-amber-50 to-orange-50 border-2 border-amber-300 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-md">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-amber-950">
                  Có {pendingInstructors.length} Yêu Cầu Phê Duyệt Quyền Giảng Viên
                </h3>
                <p className="text-xs text-amber-800 mt-0.5">
                  Các tài khoản này đã xác thực OTP email thành công và đang chờ bạn kích hoạt quyền giảng dạy.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 bg-amber-200 text-amber-900 rounded-full text-xs font-black">
              Cần Xử Lý ({pendingInstructors.length})
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingInstructors.map((inst) => (
              <div
                key={inst.id}
                className="bg-white p-4 rounded-2xl border border-amber-200/90 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <img
                      src={inst.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(inst.full_name)}`}
                      alt={inst.full_name}
                      className="w-10 h-10 rounded-full ring-2 ring-amber-300 object-cover"
                    />
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{inst.full_name}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1">
                        <Mail className="w-3 h-3 text-slate-400" /> {inst.email}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 mb-3">
                    Đăng ký lúc: {new Date(inst.created_at).toLocaleString('vi-VN')}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => handleApproveInstructor(inst.id, inst.full_name)}
                    className="flex-1 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all shadow-sm"
                  >
                    <Check className="w-3.5 h-3.5" /> Phê Duyệt
                  </button>
                  <button
                    onClick={() => handleRejectInstructor(inst.id, inst.full_name)}
                    className="py-1.5 px-3 bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1 transition-all"
                  >
                    <X className="w-3.5 h-3.5" /> Từ Chối
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500">Tổng Tài Khoản</span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">{totalCount}</div>
          <div className="text-[11px] text-slate-400 mt-1">Toàn hệ thống Smart LMS</div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-blue-600">Sinh Viên</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">{studentCount}</div>
          <div className="text-[11px] text-slate-400 mt-1">Người học đăng ký</div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-emerald-600">Giảng Viên</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
              <Briefcase className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">
            {instructorCount}
            {pendingInstructors.length > 0 && (
              <span className="text-xs text-amber-600 font-bold ml-2">({pendingInstructors.length} chờ duyệt)</span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Tác giả & giảng dạy</div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-purple-600">Quản Trị Viên (Admin)</span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900">{adminCount}</div>
          <div className="text-[11px] text-slate-400 mt-1">Cấp quyền bởi Admin</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên hoặc email..."
            className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 text-slate-800"
          />
        </div>

        {/* Role Filter Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200 overflow-x-auto text-xs font-bold">
          <button
            onClick={() => setRoleFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              roleFilter === 'ALL'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Tất Cả ({totalCount})
          </button>
          <button
            onClick={() => setRoleFilter('STUDENT')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              roleFilter === 'STUDENT'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Sinh Viên ({studentCount})
          </button>
          <button
            onClick={() => setRoleFilter('INSTRUCTOR')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              roleFilter === 'INSTRUCTOR'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Giảng Viên ({instructorCount})
          </button>
          {pendingInstructors.length > 0 && (
            <button
              onClick={() => setRoleFilter('PENDING_INSTRUCTOR')}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                roleFilter === 'PENDING_INSTRUCTOR'
                  ? 'bg-amber-500 text-white shadow-sm font-black'
                  : 'text-amber-700 hover:text-amber-900 bg-amber-100/60'
              }`}
            >
              Chờ Duyệt ({pendingInstructors.length})
            </button>
          )}
          <button
            onClick={() => setRoleFilter('ADMIN')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              roleFilter === 'ADMIN'
                ? 'bg-white text-purple-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Admin ({adminCount})
          </button>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mb-8">
        {loading ? (
          <div className="py-16 text-center text-slate-400 text-xs">
            <RefreshCw className="w-6 h-6 mx-auto mb-2 animate-spin text-purple-600" />
            Đang nạp danh sách tài khoản...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-xs">
            Không tìm thấy tài khoản người dùng nào.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-extrabold text-[11px]">
                <tr>
                  <th className="py-3.5 px-4 sm:px-6">Người Dùng</th>
                  <th className="py-3.5 px-4">Vai Trò</th>
                  <th className="py-3.5 px-4">Trạng Thái Giảng Viên</th>
                  <th className="py-3.5 px-4">Tài Khoản</th>
                  <th className="py-3.5 px-4">Bảo Mật OTP</th>
                  <th className="py-3.5 px-4 sm:px-6 text-right">Quản Trị Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredUsers.map((u) => {
                  const isPending = u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING';
                  return (
                    <tr key={u.id} className={`transition-colors ${u.is_locked ? 'bg-red-50/30 hover:bg-red-50/50' : 'hover:bg-slate-50/60'}`}>
                      {/* Name & Email */}
                      <td className="py-3.5 px-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <img
                            src={
                              u.avatar_url ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(u.full_name)}&background=random`
                            }
                            alt={u.full_name}
                            className="w-9 h-9 rounded-full object-cover ring-1 ring-slate-200"
                          />
                          <div>
                            <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                              {u.full_name}
                              {u.is_locked && (
                                <span className="text-[10px] text-red-600 font-semibold bg-red-100 px-1.5 py-0.2 rounded border border-red-200">
                                  Đã khóa
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <Mail className="w-3 h-3 text-slate-400" />
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-wide ${
                            u.role === 'ADMIN'
                              ? 'bg-purple-100 text-purple-800 border border-purple-200'
                              : u.role === 'INSTRUCTOR'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-blue-100 text-blue-800 border border-blue-200'
                          }`}
                        >
                          {u.role === 'ADMIN' && <ShieldCheck className="w-3 h-3 text-purple-600" />}
                          {u.role === 'INSTRUCTOR' && <Briefcase className="w-3 h-3 text-emerald-600" />}
                          {u.role === 'STUDENT' && <GraduationCap className="w-3 h-3 text-blue-600" />}
                          {u.role}
                        </span>
                      </td>

                      {/* Instructor Approval Status */}
                      <td className="py-3.5 px-4">
                        {u.role === 'INSTRUCTOR' ? (
                          u.instructor_status === 'PENDING' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full border border-amber-200 animate-pulse">
                              <Clock className="w-3 h-3 text-amber-600" />
                              Chờ Admin Duyệt
                            </span>
                          ) : u.instructor_status === 'REJECTED' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-50 px-2.5 py-1 rounded-full border border-red-200">
                              <X className="w-3 h-3 text-red-600" />
                              Đã Từ Chối
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Đã Phê Duyệt
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                      </td>

                      {/* Account Status (Locked / Active) */}
                      <td className="py-3.5 px-4">
                        {u.is_locked ? (
                          <span
                            title={u.lock_reason || 'Tài khoản đang bị khóa'}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-100/90 px-2.5 py-1 rounded-full border border-red-200"
                          >
                            <Lock className="w-3 h-3 text-red-600" /> Bị Khóa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Hoạt Động
                          </span>
                        )}
                      </td>

                      {/* Security OTP */}
                      <td className="py-3.5 px-4">
                        {u.is_verified ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Đã Kích Hoạt OTP
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            Chờ Xác Thực
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 sm:px-6 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Pending Instructor Approval Actions */}
                          {isPending && (
                            <>
                              <button
                                onClick={() => handleApproveInstructor(u.id, u.full_name)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 transition-all shadow-sm"
                                title="Phê duyệt giảng viên"
                              >
                                <Check className="w-3 h-3" /> Duyệt
                              </button>
                              <button
                                onClick={() => handleRejectInstructor(u.id, u.full_name)}
                                className="px-2 py-1 bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-700 font-bold rounded-lg text-xs transition-all"
                                title="Từ chối giảng viên"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </>
                          )}

                          {/* Admin Account Controls (Lock/Unlock, Delete) */}
                          {u.id === user.id ? (
                            <span className="text-purple-600 font-bold text-[11px] bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-200">
                              Tài khoản của bạn
                            </span>
                          ) : (
                            <>
                              {u.is_locked ? (
                                <button
                                  onClick={() => setConfirmAction({ type: 'UNLOCK', user: u })}
                                  title="Gỡ khóa tài khoản"
                                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold rounded-lg text-xs flex items-center gap-1 transition-all shadow-sm"
                                >
                                  <Unlock className="w-3 h-3 text-emerald-600" /> Gỡ khóa
                                </button>
                              ) : (
                                <button
                                  onClick={() => setConfirmAction({ type: 'LOCK', user: u, reason: '' })}
                                  title="Khóa tài khoản"
                                  className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-bold rounded-lg text-xs flex items-center gap-1 transition-all"
                                >
                                  <Lock className="w-3 h-3 text-amber-600" /> Khóa
                                </button>
                              )}

                              <button
                                onClick={() => setConfirmAction({ type: 'DELETE', user: u })}
                                title="Xóa vĩnh viễn tài khoản"
                                className="p-1.5 bg-slate-50 hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-400 hover:text-red-600 rounded-lg text-xs transition-all"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ADMIN NOTIFICATIONS FEED */}
      {notifications.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Bell className="w-5 h-5 text-purple-600" />
            <h3 className="font-extrabold text-sm text-slate-900">Thông Báo Hệ Thống Gần Đây</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-xs text-slate-800">{n.title}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {new Date(n.created_at).toLocaleString('vi-VN')}
                  </div>
                </div>
                <div className="text-xs text-slate-600 mt-0.5">{n.message}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: ADMIN CREATES NEW USER (ADMIN / INSTRUCTOR / STUDENT) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setShowCreateModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 font-bold p-1 rounded-full hover:bg-slate-100 transition-all"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center mb-6">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 mb-2">
                <UserPlus className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-black text-slate-900">Tạo & Cấp Tài Khoản Mới</h2>
              <p className="text-xs text-slate-500 mt-1">
                Quản trị viên có toàn quyền cấp tài khoản Admin, Giảng viên hoặc Sinh viên
              </p>
            </div>

            {createError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateUserSubmit} className="space-y-4">
              {/* Role Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Vai Trò Cần Cấp:
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['STUDENT', 'INSTRUCTOR', 'ADMIN'] as Role[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCreateRole(r)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all ${
                        createRole === r
                          ? r === 'ADMIN'
                            ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : r === 'INSTRUCTOR'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r === 'ADMIN' ? '🛡️ Admin' : r === 'INSTRUCTOR' ? '👨‍🏫 Giảng Viên' : '👨‍🎓 Sinh Viên'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Họ và Tên</label>
                <input
                  type="text"
                  required
                  value={createFullName}
                  onChange={(e) => setCreateFullName(e.target.value)}
                  placeholder="Ví dụ: ThS. Lê Văn B"
                  className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 text-slate-800"
                />
              </div>

              {/* Email */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Địa Chỉ Email</label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="name@lms.edu.vn"
                  className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 text-slate-800"
                />
              </div>

              {/* Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mật Khẩu Cấp Ban Đầu</label>
                <input
                  type="password"
                  required
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Tối thiểu 8 ký tự..."
                  className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 text-slate-800"
                />
              </div>

              {/* Password criteria checklist */}
              {createPassword.length > 0 && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-[11px]">
                  <div
                    className={`flex items-center gap-1.5 ${
                      hasMinLength ? 'text-emerald-700 font-bold' : 'text-slate-400'
                    }`}
                  >
                    {hasMinLength ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3" />}
                    Tối thiểu 8 ký tự
                  </div>
                  <div
                    className={`flex items-center gap-1.5 ${
                      hasLowerAndUpper ? 'text-emerald-700 font-bold' : 'text-slate-400'
                    }`}
                  >
                    {hasLowerAndUpper ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3" />}
                    Chữ hoa (A-Z) & thường (a-z)
                  </div>
                  <div
                    className={`flex items-center gap-1.5 ${
                      hasNumber ? 'text-emerald-700 font-bold' : 'text-slate-400'
                    }`}
                  >
                    {hasNumber ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3" />}
                    Chữ số (0-9)
                  </div>
                  <div
                    className={`flex items-center gap-1.5 ${
                      hasSpecialChar ? 'text-emerald-700 font-bold' : 'text-slate-400'
                    }`}
                  >
                    {hasSpecialChar ? <Check className="w-3 h-3 text-emerald-600" /> : <X className="w-3 h-3" />}
                    Ký tự đặc biệt (!@#$%...)
                  </div>
                </div>
              )}

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-all"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={createLoading || !isCreatePasswordStrong}
                  className="flex-1 py-2.5 px-4 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs shadow-md shadow-purple-500/20 transition-all disabled:opacity-50"
                >
                  {createLoading ? 'Đang tạo...' : 'Xác Nhận Cấp Tài Khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM ACTION (LOCK / UNLOCK / DELETE USER) */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl relative">
            <div className="text-center">
              {confirmAction.type === 'LOCK' && (
                <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-amber-50/50">
                  <Lock className="w-7 h-7" />
                </div>
              )}
              {confirmAction.type === 'UNLOCK' && (
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-emerald-50/50">
                  <Unlock className="w-7 h-7" />
                </div>
              )}
              {confirmAction.type === 'DELETE' && (
                <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-red-50/50">
                  <Trash2 className="w-7 h-7" />
                </div>
              )}

              <h3 className="text-lg font-extrabold text-slate-900 mb-2">
                {confirmAction.type === 'LOCK' && 'Khóa Tài Khoản Người Dùng'}
                {confirmAction.type === 'UNLOCK' && 'Mở Khóa Tài Khoản Người Dùng'}
                {confirmAction.type === 'DELETE' && 'Xác Nhận Xóa Vĩnh Viễn Tài Khoản'}
              </h3>

              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 mb-4 text-left">
                <div className="text-xs font-bold text-slate-900">{confirmAction.user.full_name}</div>
                <div className="text-[11px] text-slate-500 font-mono">{confirmAction.user.email}</div>
                <div className="text-[10px] text-slate-400 mt-1">Vai trò: <strong className="text-slate-700">{confirmAction.user.role}</strong></div>
              </div>

              <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                {confirmAction.type === 'LOCK' &&
                  'Khi tài khoản bị khóa, người dùng sẽ không thể đăng nhập vào hệ thống Smart LMS cho đến khi được Admin mở khóa.'}
                {confirmAction.type === 'UNLOCK' &&
                  'Sau khi mở khóa, người dùng có thể đăng nhập bình thường và tiếp tục sử dụng hệ thống Smart LMS.'}
                {confirmAction.type === 'DELETE' && (
                  <span className="text-red-600 font-medium">
                    Cảnh báo: Hành động này <strong>không thể khôi phục</strong>. Toàn bộ thông tin, dữ liệu khóa học và hoạt động liên quan đến tài khoản này sẽ bị xóa khỏi hệ thống.
                  </span>
                )}
              </p>

              {confirmAction.type === 'LOCK' && (
                <div className="mb-4 text-left">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Lý do khóa tài khoản (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={confirmAction.reason || ''}
                    onChange={(e) =>
                      setConfirmAction({ ...confirmAction, reason: e.target.value })
                    }
                    placeholder="Ví dụ: Vi phạm quy định sử dụng, yêu cầu kiểm tra..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800"
                  />
                </div>
              )}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-all disabled:opacity-50"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="button"
                  onClick={executeConfirmAction}
                  disabled={actionLoading}
                  className={`flex-1 py-2.5 px-4 font-bold rounded-xl text-xs text-white shadow-md transition-all disabled:opacity-50 ${
                    confirmAction.type === 'LOCK'
                      ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20'
                      : confirmAction.type === 'UNLOCK'
                      ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
                      : 'bg-red-600 hover:bg-red-700 shadow-red-500/20'
                  }`}
                >
                  {actionLoading
                    ? 'Đang xử lý...'
                    : confirmAction.type === 'LOCK'
                    ? 'Xác Nhận Khóa'
                    : confirmAction.type === 'UNLOCK'
                    ? 'Xác Nhận Mở Khóa'
                    : 'Xác Nhận Xóa'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
