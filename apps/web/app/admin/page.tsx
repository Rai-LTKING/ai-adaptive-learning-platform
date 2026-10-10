'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import { useModal } from '../../lib/modal-context';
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
  Upload,
  FileSpreadsheet,
  IdCard,
  FolderTree,
  Bot,
} from 'lucide-react';
import CategoryManagementView from '../../components/CategoryManagementView';
import AiUsageDashboard from '../../components/admin/AiUsageDashboard';

interface ManagedUser {
  id: string;
  email?: string | null;
  student_code?: string | null;
  instructor_code?: string | null;
  full_name: string;
  role: 'ADMIN' | 'INSTRUCTOR' | 'STUDENT';
  avatar_url?: string;
  is_verified: boolean;
  is_locked?: boolean;
  lock_reason?: string | null;
  instructor_status?: string | null;
  must_change_password?: boolean;
  first_login_completed?: boolean;
  created_at: string;
  last_login_at?: string | null;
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
  const { user, token, isLoading: authLoading } = useAuth();
  const { showAlert, showConfirm } = useModal();

  const [usersList, setUsersList] = useState<ManagedUser[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'INSTRUCTOR' | 'STUDENT' | 'PENDING_INSTRUCTOR'>('ALL');
  const [adminTab, setAdminTab] = useState<'USERS' | 'CATEGORIES' | 'AI'>('USERS');

  // Modal: General Create User
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createFullName, setCreateFullName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<Role>('INSTRUCTOR');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');

  // Modal: Add Single Student
  const [showCreateStudentModal, setShowCreateStudentModal] = useState(false);
  const [studentCode, setStudentCode] = useState('');
  const [studentFullName, setStudentFullName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [studentMajor, setStudentMajor] = useState('');
  const [createStudentLoading, setCreateStudentLoading] = useState(false);
  const [createStudentError, setCreateStudentError] = useState('');

  // Modal: Batch Import Students
  const [showImportStudentsModal, setShowImportStudentsModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);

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
    const confirmed = await showConfirm({
      title: 'Từ chối quyền Giảng viên',
      message: `Bạn có chắc chắn muốn từ chối quyền Giảng viên của ${name}?`,
      type: 'danger',
      confirmText: 'Từ chối',
    });
    if (!confirmed) return;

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

  // Handle Create General User Submit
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

  // Handle Auto Generate Student Code
  const handleAutoGenerateStudentCode = async () => {
    try {
      const res = await fetchApi('/auth/generate-student-code');
      if (res.success && res.data?.studentCode) {
        setStudentCode(res.data.studentCode);
      }
    } catch {
      const year = new Date().getFullYear().toString().slice(-2);
      const rand = Math.floor(100000 + Math.random() * 900000).toString();
      setStudentCode(`${year}${rand}`);
    }
  };

  // Handle Create Single Student Submit
  const handleCreateStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateStudentError('');
    setCreateStudentLoading(true);

    try {
      const res = await fetchApi('/auth/admin/students', {
        method: 'POST',
        body: JSON.stringify({
          student_code: studentCode.trim() || undefined,
          full_name: studentFullName,
          email: studentEmail || undefined,
          phone: studentPhone || undefined,
          class_name: studentClass || undefined,
          major: studentMajor || undefined,
        }),
      });

      if (res.success) {
        setSuccessMsg(res.message || 'Tạo tài khoản sinh viên thành công!');
        setShowCreateStudentModal(false);
        setStudentCode('');
        setStudentFullName('');
        setStudentEmail('');
        setStudentPhone('');
        setStudentClass('');
        setStudentMajor('');
        await loadData();
      }
    } catch (err: any) {
      setCreateStudentError(err.message || 'Không thể tạo sinh viên.');
    } finally {
      setCreateStudentLoading(false);
    }
  };

  // Handle Batch Import Students Submit
  const handleImportStudentsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportLoading(true);
    setImportResult(null);

    // Parse CSV or newline text
    // Format per line: student_code, full_name, email (optional)
    const lines = importText.split('\n').map((l) => l.trim()).filter(Boolean);
    const parsedStudents = lines.map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      return {
        student_code: parts[0] || '',
        full_name: parts[1] || parts[0] || '',
        email: parts[2] || undefined,
      };
    });

    try {
      const res = await fetchApi('/auth/admin/students/import', {
        method: 'POST',
        body: JSON.stringify({ students: parsedStudents }),
      });

      if (res.success) {
        setImportResult(res.data);
        setSuccessMsg(res.message);
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Lỗi import danh sách sinh viên.');
    } finally {
      setImportLoading(false);
    }
  };

  // Handle Reset Student Password
  const handleResetStudentPassword = async (id: string, name: string) => {
    const confirmed = await showConfirm({
      title: 'Đặt lại mật khẩu sinh viên',
      message: `Bạn có chắc chắn muốn đặt lại mật khẩu cho sinh viên "${name}" về mật khẩu mặc định (123456789)?\nSinh viên sẽ bắt buộc đổi mật khẩu ở lần đăng nhập tiếp theo.`,
      type: 'warning',
      confirmText: 'Đặt lại mật khẩu',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/auth/admin/students/${id}/reset-password`, {
        method: 'POST',
      });
      if (res.success) {
        setSuccessMsg(res.message);
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Không thể đặt lại mật khẩu.');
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

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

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

  // Filtered Users
  const filteredUsers = usersList.filter((u) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      u.full_name.toLowerCase().includes(q) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.student_code && u.student_code.toLowerCase().includes(q)) ||
      (u.instructor_code && u.instructor_code.toLowerCase().includes(q));

    if (roleFilter === 'PENDING_INSTRUCTOR') {
      return matchesSearch && u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING';
    }

    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const totalCount = usersList.length;
  const studentCount = usersList.filter((u) => u.role === 'STUDENT').length;
  const instructorCount = usersList.filter((u) => u.role === 'INSTRUCTOR').length;
  const adminCount = usersList.filter((u) => u.role === 'ADMIN').length;
  const pendingCount = usersList.filter((u) => u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING').length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-purple-100 text-purple-800 text-xs font-black uppercase tracking-wider mb-2">
            <ShieldCheck className="w-4 h-4 text-purple-700" />
            Admin Management Console
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {adminTab === 'USERS' ? 'Quản Trị Người Dùng & Học Viên (RBAC)' : adminTab === 'AI' ? 'Thống Kê & Cấu Hình AI' : 'Quản Lý Danh Mục Khóa Học'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {adminTab === 'USERS'
              ? 'Quản lý sinh viên theo mã số, import danh sách hàng loạt, phê duyệt giảng viên & kiểm soát bảo mật.'
              : adminTab === 'AI'
                ? 'Lượt dùng, token, tỷ lệ lỗi, độ trễ, đánh giá của sinh viên; hạn mức mỗi ngày và bật/tắt AI theo khóa.'
                : 'Thiết lập danh mục chuyên ngành chuẩn hóa cho toàn hệ thống để Giảng viên chọn khi tạo khóa học.'}
          </p>
        </div>

        {adminTab === 'USERS' && (
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Quick Add Student */}
            <button
              onClick={() => setShowCreateStudentModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 transition-all"
            >
              <GraduationCap className="w-4 h-4" />
              + Thêm Sinh Viên
            </button>

            {/* Import Students CSV */}
            <button
              onClick={() => {
                setShowImportStudentsModal(true);
                setImportResult(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-500/20 transition-all"
            >
              <Upload className="w-4 h-4" />
              📥 Import Danh Sách SV
            </button>

            {/* General User */}
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 transition-all"
            >
              <UserPlus className="w-4 h-4" />
              + Tạo Tài Khoản Khác
            </button>

            <button
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-700 shadow-sm transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Module Switcher Tabs */}
      <div className="flex items-center gap-2 mb-6 border-b border-slate-200 pb-3">
        <button
          onClick={() => setAdminTab('USERS')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
            adminTab === 'USERS'
              ? 'bg-slate-900 text-white shadow-md shadow-slate-900/10'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          Tài Khoản & Sinh Viên
          <span className={`px-2 py-0.5 rounded-full text-[10px] ${adminTab === 'USERS' ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-600'}`}>
            {totalCount}
          </span>
        </button>

        <button
          onClick={() => setAdminTab('CATEGORIES')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
            adminTab === 'CATEGORIES'
              ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <FolderTree className="w-4 h-4" />
          Danh Mục Khóa Học
        </button>

        <button
          onClick={() => setAdminTab('AI')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
            adminTab === 'AI'
              ? 'bg-violet-600 text-white shadow-md shadow-violet-600/20'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Bot className="w-4 h-4" />
          Thống Kê AI
        </button>
      </div>

      {adminTab === 'USERS' ? (
        <>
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

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div
          onClick={() => setRoleFilter('ALL')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            roleFilter === 'ALL'
              ? 'bg-slate-900 text-white border-slate-900 shadow-lg shadow-slate-900/10'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-[11px] uppercase tracking-wider font-extrabold opacity-75">Tất Cả Tài Khoản</p>
          <h3 className="text-2xl font-black mt-1">{totalCount}</h3>
        </div>

        <div
          onClick={() => setRoleFilter('STUDENT')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            roleFilter === 'STUDENT'
              ? 'bg-blue-600 text-white border-blue-600 shadow-lg shadow-blue-500/20'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] uppercase tracking-wider font-extrabold opacity-75">Học Viên (Student)</p>
            <GraduationCap className="w-4 h-4 text-blue-500" />
          </div>
          <h3 className="text-2xl font-black mt-1">{studentCount}</h3>
        </div>

        <div
          onClick={() => setRoleFilter('INSTRUCTOR')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            roleFilter === 'INSTRUCTOR'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-500/20'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] uppercase tracking-wider font-extrabold opacity-75">Giảng Viên (Instructor)</p>
            <Briefcase className="w-4 h-4 text-emerald-500" />
          </div>
          <h3 className="text-2xl font-black mt-1">{instructorCount}</h3>
        </div>

        <div
          onClick={() => setRoleFilter('PENDING_INSTRUCTOR')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            roleFilter === 'PENDING_INSTRUCTOR'
              ? 'bg-amber-600 text-white border-amber-600 shadow-lg shadow-amber-500/20'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] uppercase tracking-wider font-extrabold opacity-75">Chờ Phê Duyệt</p>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <h3 className="text-2xl font-black mt-1">{pendingCount}</h3>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden mb-8">
        {/* Table Search & Filter Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo Mã SV, họ tên, email..."
              className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-all text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            {(['ALL', 'STUDENT', 'INSTRUCTOR', 'ADMIN'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  roleFilter === r
                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                {r === 'ALL' ? 'Tất Cả' : r === 'STUDENT' ? 'Sinh Viên' : r === 'INSTRUCTOR' ? 'Giảng Viên' : 'Admin'}
              </button>
            ))}
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs font-medium">
            Đang nạp danh sách tài khoản...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-xs">
            Không tìm thấy tài khoản người dùng nào phù hợp.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-extrabold text-[11px]">
                <tr>
                  <th className="py-3.5 px-4 sm:px-6">Người Dùng / Mã Định Danh</th>
                  <th className="py-3.5 px-4">Vai Trò</th>
                  <th className="py-3.5 px-4">Trạng Thái First Login</th>
                  <th className="py-3.5 px-4">Tài Khoản</th>
                  <th className="py-3.5 px-4 sm:px-6 text-right">Hành Động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredUsers.map((u) => {
                  const isPending = u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING';
                  const isStudent = u.role === 'STUDENT';

                  return (
                    <tr
                      key={u.id}
                      className={`transition-colors ${
                        u.is_locked ? 'bg-red-50/30 hover:bg-red-50/50' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      {/* Name & Identifiers */}
                      <td className="py-3.5 px-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <img
                            src={
                              u.avatar_url ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(u.full_name)}&background=random`
                            }
                            alt={u.full_name}
                            className="w-10 h-10 rounded-2xl object-cover ring-1 ring-slate-200"
                          />
                          <div>
                            <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                              {u.full_name}
                              {u.is_locked && (
                                <span className="text-[10px] text-red-600 font-semibold bg-red-100 px-1.5 py-0.5 rounded border border-red-200">
                                  Bị Khóa
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                              {u.student_code && (
                                <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                                  MSSV: {u.student_code}
                                </span>
                              )}
                              {u.instructor_code && (
                                <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                  MSGV: {u.instructor_code}
                                </span>
                              )}
                              <span className="text-slate-500 flex items-center gap-1">
                                <Mail className="w-3 h-3 text-slate-400" />
                                {u.email || <em className="text-amber-600">Chưa có email</em>}
                              </span>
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

                      {/* First Login & Security State */}
                      <td className="py-3.5 px-4">
                        {isStudent ? (
                          u.must_change_password || !u.first_login_completed ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                              <KeyRound className="w-3 h-3 text-amber-600" /> Chưa kích hoạt (Cần đổi MK)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Đã Kích Hoạt
                            </span>
                          )
                        ) : isPending ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200 animate-pulse">
                            <Clock className="w-3 h-3 text-amber-600" /> Chờ Admin Duyệt
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Bình Thường
                          </span>
                        )}
                      </td>

                      {/* Account Status */}
                      <td className="py-3.5 px-4">
                        {u.is_locked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-100/90 px-2.5 py-1 rounded-full border border-red-200">
                            <Lock className="w-3 h-3 text-red-600" /> Bị Khóa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Hoạt Động
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 sm:px-6 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Student Reset Password Action */}
                          {isStudent && (
                            <button
                              onClick={() => handleResetStudentPassword(u.id, u.full_name)}
                              title="Đặt lại mật khẩu mặc định (123456789)"
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-bold rounded-lg text-xs flex items-center gap-1 transition-all"
                            >
                              <KeyRound className="w-3 h-3 text-amber-600" /> Reset Pass
                            </button>
                          )}

                          {/* Pending Instructor Actions */}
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

                          {/* Lock / Unlock / Delete */}
                          {u.id === user.id ? (
                            <span className="text-purple-600 font-bold text-[11px] bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
                              Bạn
                            </span>
                          ) : (
                            <>
                              {u.is_locked ? (
                                <button
                                  onClick={() => setConfirmAction({ type: 'UNLOCK', user: u })}
                                  title="Gỡ khóa tài khoản"
                                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold rounded-lg text-xs flex items-center gap-1 transition-all"
                                >
                                  <Unlock className="w-3 h-3 text-emerald-600" /> Mở
                                </button>
                              ) : (
                                <button
                                  onClick={() => setConfirmAction({ type: 'LOCK', user: u, reason: '' })}
                                  title="Khóa tài khoản"
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-amber-200 text-slate-700 hover:text-amber-800 font-bold rounded-lg text-xs flex items-center gap-1 transition-all"
                                >
                                  <Lock className="w-3 h-3 text-slate-500" /> Khóa
                                </button>
                              )}

                              <button
                                onClick={() => setConfirmAction({ type: 'DELETE', user: u })}
                                title="Xóa vĩnh viễn"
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
        </>
      ) : adminTab === 'AI' ? (
        <AiUsageDashboard />
      ) : (
        <CategoryManagementView />
      )}

      {/* MODAL 1: CREATE SINGLE STUDENT */}
      {showCreateStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative animate-in zoom-in-95">
            <button
              onClick={() => setShowCreateStudentModal(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Thêm Học Viên Mới</h3>
                <p className="text-xs text-slate-500">Mật khẩu mặc định: <code className="bg-slate-100 px-1 py-0.5 rounded font-bold">123456789</code></p>
              </div>
            </div>

            {createStudentError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {createStudentError}
              </div>
            )}

            <form onSubmit={handleCreateStudentSubmit} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">Mã Số Học Viên (Student ID)</label>
                  <button
                    type="button"
                    onClick={handleAutoGenerateStudentCode}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-blue-500" /> Tự động tạo mã
                  </button>
                </div>
                <input
                  type="text"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="Để trống để hệ thống tự cấp mã (VD: 26xxxxxx)"
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Mã sinh viên gồm 8 chữ số, 2 chữ số đầu là 2 số cuối của năm hiện tại (năm 2026: 26xxxxxx).
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Họ và Tên Học Viên *</label>
                <input
                  type="text"
                  required
                  value={studentFullName}
                  onChange={(e) => setStudentFullName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn An"
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Địa Chỉ Email (Tùy chọn - sinh viên có thể cập nhật sau)</label>
                <input
                  type="email"
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  placeholder="sinhvien@lms.edu.vn"
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Số Điện Thoại</label>
                  <input
                    type="tel"
                    value={studentPhone}
                    onChange={(e) => setStudentPhone(e.target.value)}
                    placeholder="090..."
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Lớp Sinh Hoạt</label>
                  <input
                    type="text"
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    placeholder="DHKTPM18A"
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-[11px] text-blue-900 leading-relaxed">
                ℹ️ Sinh viên sẽ đăng nhập bằng <strong>Mã sinh viên</strong> với mật khẩu ban đầu là <strong>123456789</strong>. Khi đăng nhập lần đầu, sinh viên sẽ được hướng dẫn đổi mật khẩu mới và xác nhận email để kích hoạt tài khoản.
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateStudentModal(false)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={createStudentLoading}
                  className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-500/20 transition-all disabled:opacity-60"
                >
                  {createStudentLoading ? 'Đang tạo...' : 'Tạo Tài Khoản Sinh Viên'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: BATCH IMPORT STUDENTS */}
      {showImportStudentsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative animate-in zoom-in-95">
            <button
              onClick={() => setShowImportStudentsModal(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Import Danh Sách Học Viên Hàng Loạt</h3>
                <p className="text-xs text-slate-500">Dán danh sách định dạng: <code>Mã SV, Họ Tên, Email (tùy chọn)</code></p>
              </div>
            </div>

            {importResult && (
              <div className="mb-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs">
                <h4 className="font-extrabold text-slate-900">Kết quả import:</h4>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200">
                    <span className="font-extrabold text-lg">{importResult.addedCount}</span>
                    <p className="text-[10px]">Thành công</p>
                  </div>
                  <div className="p-2 bg-amber-50 text-amber-800 rounded-xl border border-amber-200">
                    <span className="font-extrabold text-lg">{importResult.duplicateCount}</span>
                    <p className="text-[10px]">Đã tồn tại</p>
                  </div>
                  <div className="p-2 bg-red-50 text-red-800 rounded-xl border border-red-200">
                    <span className="font-extrabold text-lg">{importResult.invalidCount}</span>
                    <p className="text-[10px]">Lỗi định dạng</p>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleImportStudentsSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nhập hoặc Dán Danh Sách Sinh Viên (Mỗi dòng 1 sinh viên)
                </label>
                <textarea
                  rows={7}
                  required
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="22692271, Nguyen Van A, a@gmail.com&#10;22692272, Tran Van B&#10;22692273, Le Van C, c@lms.edu.vn"
                  className="w-full p-3 font-mono text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800"
                />
              </div>

              <div className="p-3 bg-emerald-50/70 border border-emerald-100 rounded-xl text-[11px] text-emerald-900 leading-relaxed">
                🔒 Các tài khoản sinh viên được tạo sẽ có mật khẩu ban đầu là <strong>123456789</strong>. Sinh viên cần đổi mật khẩu mới và xác nhận email trong lần đầu đăng nhập.
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImportStudentsModal(false)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={importLoading}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md shadow-emerald-500/20 transition-all disabled:opacity-60"
                >
                  {importLoading ? 'Đang xử lý import...' : 'Thực Hiện Import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: CREATE GENERAL USER (ADMIN / INSTRUCTOR) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative animate-in zoom-in-95">
            <button
              onClick={() => setShowCreateModal(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center">
                <UserPlus className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Tạo Tài Khoản Mới</h3>
                <p className="text-xs text-slate-500">Khởi tạo tài khoản Giảng viên hoặc Quản trị viên</p>
              </div>
            </div>

            {createError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateUserSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Vai Trò Tài Khoản</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['INSTRUCTOR', 'ADMIN'] as Role[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCreateRole(r)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all ${
                        createRole === r
                          ? r === 'ADMIN'
                            ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r === 'ADMIN' ? '🛡️ Quản Trị Viên' : '👨‍🏫 Giảng Viên'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Họ và Tên</label>
                <input
                  type="text"
                  required
                  value={createFullName}
                  onChange={(e) => setCreateFullName(e.target.value)}
                  placeholder="Ví dụ: TS. Nguyễn Văn A"
                  className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 text-slate-800"
                />
              </div>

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

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={createLoading}
                  className="flex-1 py-2.5 px-4 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs shadow-md shadow-purple-500/20 transition-all disabled:opacity-60"
                >
                  {createLoading ? 'Đang tạo...' : 'Khởi Tạo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM ACTION MODAL (LOCK / UNLOCK / DELETE) */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center shadow-2xl border border-slate-100">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 ring-8 ${
                confirmAction.type === 'DELETE'
                  ? 'bg-red-50 text-red-600 ring-red-50/50'
                  : confirmAction.type === 'LOCK'
                  ? 'bg-amber-50 text-amber-600 ring-amber-50/50'
                  : 'bg-emerald-50 text-emerald-600 ring-emerald-50/50'
              }`}
            >
              {confirmAction.type === 'DELETE' && <Trash2 className="w-7 h-7" />}
              {confirmAction.type === 'LOCK' && <Lock className="w-7 h-7" />}
              {confirmAction.type === 'UNLOCK' && <Unlock className="w-7 h-7" />}
            </div>

            <h3 className="text-lg font-extrabold text-slate-900 mb-2">
              {confirmAction.type === 'DELETE' && 'Xác nhận xóa tài khoản'}
              {confirmAction.type === 'LOCK' && 'Xác nhận khóa tài khoản'}
              {confirmAction.type === 'UNLOCK' && 'Xác nhận gỡ khóa tài khoản'}
            </h3>

            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Thao tác trên tài khoản: <strong>{confirmAction.user.full_name}</strong>
            </p>

            {confirmAction.type === 'LOCK' && (
              <div className="mb-4 text-left">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Lý do khóa tài khoản:</label>
                <input
                  type="text"
                  value={confirmAction.reason || ''}
                  onChange={(e) => setConfirmAction({ ...confirmAction, reason: e.target.value })}
                  placeholder="Ví dụ: Vi phạm quy định sử dụng..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                />
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="flex-1 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={executeConfirmAction}
                disabled={actionLoading}
                className={`flex-1 py-2.5 px-3 text-white font-bold rounded-xl text-xs shadow-md transition-all ${
                  confirmAction.type === 'DELETE'
                    ? 'bg-red-600 hover:bg-red-700 shadow-red-500/20'
                    : confirmAction.type === 'LOCK'
                    ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20'
                    : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
                }`}
              >
                {actionLoading ? 'Đang xử lý...' : 'Xác Nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
