'use client';

import AuthGate from '../../components/AuthGate';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import { useModal } from '../../lib/modal-context';
import { fetchApi } from '../../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { qk, useAdminUsers } from '../../lib/queries';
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
import { PillTabs, SkeletonList, StatCard } from '../../components/ui';
import { TempPasswordDialog, type IssuedPassword } from '../../components/admin/TempPasswordDialog';
import dynamic from 'next/dynamic';
import { useEscapeClose } from '../../components/ui/Overlay';

// Tab Danh mục và AI (biểu đồ recharts) chỉ tải khi mở; tab mặc định là Người dùng.
const CategoryManagementView = dynamic(() => import('../../components/CategoryManagementView'), { ssr: false, loading: () => <SkeletonList count={3} /> });
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AiUsageDashboard = dynamic(() => import('../../components/admin/AiUsageDashboard'), { ssr: false, loading: () => <SkeletonList count={3} /> });
const AiReindexCard = dynamic(() => import('../../components/admin/AiReindexCard'), { ssr: false });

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


function AdminDashboardPage() {
  const router = useRouter();
  const { user, token, isLoading: authLoading } = useAuth();
  const { showAlert, showConfirm } = useModal();

  const queryClient = useQueryClient();
  const usersQuery = useAdminUsers<ManagedUser>(!authLoading && user?.role === 'ADMIN');
  const usersList = usersQuery.data ?? [];
  const loading = usersQuery.isFetching;
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [issuedPasswords, setIssuedPasswords] = useState<IssuedPassword[] | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'INSTRUCTOR' | 'STUDENT' | 'PENDING_INSTRUCTOR'>('ALL');
  const [adminTab, setAdminTab] = useState<'USERS' | 'CATEGORIES' | 'AI'>('USERS');

  // Modal: General Create User
  const [showCreateModal, setShowCreateModal] = useState(false);
  useEscapeClose(showCreateModal, () => setShowCreateModal(false));
  const [createFullName, setCreateFullName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<Role>('INSTRUCTOR');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');

  // Modal: Add Single Student
  const [showCreateStudentModal, setShowCreateStudentModal] = useState(false);
  useEscapeClose(showCreateStudentModal, () => setShowCreateStudentModal(false));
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
  useEscapeClose(showImportStudentsModal, () => setShowImportStudentsModal(false));
  const [importText, setImportText] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);

  // Password criteria for Admin user creation
  const hasMinLength = createPassword.length >= 8;
  const hasLowerAndUpper = /[a-z]/.test(createPassword) && /[A-Z]/.test(createPassword);
  const hasNumber = /\d/.test(createPassword);
  const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(createPassword);
  const isCreatePasswordStrong = hasMinLength && hasLowerAndUpper && hasNumber && hasSpecialChar;

  // Danh sách người dùng nằm trong TanStack Query; sau mỗi thao tác chỉ cần đánh dấu cũ để tải lại.
  const loadData = () => queryClient.invalidateQueries({ queryKey: qk.adminUsers });

  useEffect(() => {
    if (usersQuery.error) setError(usersQuery.error instanceof Error ? usersQuery.error.message : 'Không thể tải danh sách tài khoản.');
  }, [usersQuery.error]);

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
  const [importError, setImportError] = useState('');

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');

    if (!createFullName.trim()) {
      setCreateError('Vui lòng nhập họ và tên.');
      return;
    }
    if (!EMAIL_PATTERN.test(createEmail.trim())) {
      setCreateError('Email chưa đúng định dạng.');
      return;
    }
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
    if (!studentFullName.trim()) {
      setCreateStudentError('Vui lòng nhập họ tên sinh viên.');
      return;
    }
    if (studentEmail.trim() && !EMAIL_PATTERN.test(studentEmail.trim())) {
      setCreateStudentError('Email chưa đúng định dạng.');
      return;
    }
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
        setSuccessMsg(res.message || 'Đã tạo tài khoản sinh viên.');
        const created = res.data?.student;
        if (created && res.data?.temporaryPassword) {
          setIssuedPasswords([{ student_code: created.student_code ?? null, full_name: created.full_name, temporaryPassword: res.data.temporaryPassword }]);
        }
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
    if (!importText.trim()) {
      setImportError('Dán danh sách sinh viên vào ô bên dưới (mỗi dòng một sinh viên).');
      return;
    }
    setImportError('');
    setImportLoading(true);
    setImportResult(null);

    // Parse CSV or newline text
    // Format per line: student_code, full_name, email (optional)
    const lines = importText.split('\n').map((l) => l.trim()).filter(Boolean);
    const parsedStudents = lines.map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      return {
        student_code: parts[0] || '',
        full_name: parts[1] || '',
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
        const issued = (res.data?.successful ?? []).filter((row: Partial<IssuedPassword>) => row.temporaryPassword) as IssuedPassword[];
        if (issued.length) setIssuedPasswords(issued);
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
      title: `Cấp mật khẩu tạm mới cho ${name}?`,
      message: 'Mật khẩu cũ hết hiệu lực. Sinh viên phải đổi mật khẩu khi đăng nhập.',
      type: 'warning',
      confirmText: 'Cấp mật khẩu',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/auth/admin/students/${id}/reset-password`, {
        method: 'POST',
      });
      if (res.success) {
        setSuccessMsg(res.message);
        const student = usersList.find((u) => u.id === id);
        if (res.data?.temporaryPassword) {
          setIssuedPasswords([{ student_code: student?.student_code ?? null, full_name: name, temporaryPassword: res.data.temporaryPassword }]);
        }
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Không thể đặt lại mật khẩu.');
    }
  };

  // Action Confirmation State (Lock / unlock / delete)
  const [confirmAction, setConfirmAction] = useState<{
    type: 'LOCK' | 'UNLOCK' | 'DELETE';
    user: ManagedUser;
    reason?: string;
  } | null>(null);
  useEscapeClose(Boolean(confirmAction), () => setConfirmAction(null));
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
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Quyền truy cập bị giới hạn</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Trang này chỉ dành cho <strong className="text-purple-600">Quản trị viên</strong>.
          </p>
          <div className="space-y-3">
            <Link
              href="/login"
              className="w-full py-3 px-4 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl shadow-lg shadow-purple-500/20 transition-ui flex items-center justify-center gap-2 text-sm"
            >
              <ShieldCheck className="w-4 h-4" />
              Đăng nhập với quyền quản trị viên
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
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 animate-fade-up">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden className="hidden sm:grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-600 to-brand-600 text-white shadow-glow-brand">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-violet-700">Quản trị</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {adminTab === 'USERS' ? 'Người dùng' : adminTab === 'AI' ? 'AI' : 'Danh mục khóa học'}
            </h1>
          </div>
        </div>

        {adminTab === 'USERS' && (
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {/* Quick Add Student */}
            <button
              onClick={() => setShowCreateStudentModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-500/20 transition-ui hover:-translate-y-0.5 whitespace-nowrap"
            >
              <GraduationCap className="w-4 h-4" />
              Thêm sinh viên
            </button>

            {/* Import Students CSV */}
            <button
              onClick={() => {
                setShowImportStudentsModal(true);
                setImportResult(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-500/20 transition-ui hover:-translate-y-0.5 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Import CSV
            </button>

            {/* General User */}
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 transition-ui hover:-translate-y-0.5 whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              Tạo GV / Admin
            </button>

            <button
              onClick={loadData}
              disabled={loading}
              aria-label="Tải lại danh sách"
              title="Tải lại danh sách"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-bold text-slate-700 shadow-sm transition-ui"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Module Switcher Tabs */}
      <PillTabs
        className="mb-6 w-fit"
        label="Khu vực quản trị"
        value={adminTab}
        onChange={setAdminTab}
        items={[
          { value: 'USERS', label: 'Người dùng', icon: Users, count: totalCount },
          { value: 'CATEGORIES', label: 'Danh mục', icon: FolderTree },
          { value: 'AI', label: 'AI', icon: Bot },
        ]}
      />

      {adminTab === 'USERS' ? (
        <>
          {/* Success / error Banners */}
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

      {/* KPI Stats Grid — bấm để lọc bảng */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <StatCard icon={Users} tone="neutral" label="Tất cả" value={totalCount} active={roleFilter === 'ALL'} onClick={() => setRoleFilter('ALL')} />
        <StatCard icon={GraduationCap} tone="info" label="Sinh viên" value={studentCount} active={roleFilter === 'STUDENT'} onClick={() => setRoleFilter('STUDENT')} />
        <StatCard icon={Briefcase} tone="success" label="Giảng viên" value={instructorCount} active={roleFilter === 'INSTRUCTOR'} onClick={() => setRoleFilter('INSTRUCTOR')} />
        <StatCard icon={Clock} tone="accent" label="Chờ duyệt" value={pendingCount} active={roleFilter === 'PENDING_INSTRUCTOR'} onClick={() => setRoleFilter('PENDING_INSTRUCTOR')} />
      </div>

      {/* Main Table Container */}
      <div className="bg-white border border-slate-200/80 rounded-3xl shadow-card overflow-hidden mb-8">
        {/* Table Search & filter Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo Mã SV, họ tên, email..."
              className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition-ui text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            {(['ALL', 'STUDENT', 'INSTRUCTOR', 'ADMIN'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-ui ${
                  roleFilter === r
                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                {r === 'ALL' ? 'Tất cả' : r === 'STUDENT' ? 'Sinh viên' : r === 'INSTRUCTOR' ? 'Giảng viên' : 'Admin'}
              </button>
            ))}
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-12 text-center text-slate-500 text-xs font-medium">
            Đang tải…
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-xs">
            Không có tài khoản phù hợp.
          </div>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold text-xs">
                <tr>
                  <th className="py-3.5 px-4 sm:px-6">Người dùng</th>
                  <th className="py-3.5 px-4">Vai trò</th>
                  <th className="py-3.5 px-4">Kích hoạt</th>
                  <th className="py-3.5 px-4">Trạng thái</th>
                  <th className="py-3.5 px-4 sm:px-6 text-right"><span className="sr-only">Thao tác</span></th>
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
                      {/* Name & identifiers */}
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
                            </div>

                            <div className="flex items-center gap-2 mt-0.5 text-xs">
                              {u.student_code && (
                                <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                                  MSSV: {u.student_code}
                                </span>
                              )}
                              {u.instructor_code && (
                                <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                  MSGV: {u.instructor_code}
                                </span>
                              )}
                              <span className="text-slate-500 flex items-center gap-1">
                                <Mail className="w-3 h-3 text-slate-500" />
                                {u.email || <em className="text-amber-600">Chưa có email</em>}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-bold tracking-wide ${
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

                      {/* First Login & security State */}
                      <td className="py-3.5 px-4">
                        {isStudent ? (
                          u.must_change_password || !u.first_login_completed ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                              <KeyRound className="w-3 h-3 text-amber-600" /> Chưa đổi MK
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Đã kích hoạt
                            </span>
                          )
                        ) : isPending ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                            <Clock className="w-3 h-3 text-amber-600" /> Chờ duyệt
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Đã kích hoạt
                          </span>
                        )}
                      </td>

                      {/* Account Status */}
                      <td className="py-3.5 px-4">
                        {u.is_locked ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-red-700 bg-red-100/90 px-2.5 py-1 rounded-full border border-red-200">
                            <Lock className="w-3 h-3 text-red-600" /> Bị khóa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Hoạt động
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
                              title="Cấp mật khẩu tạm mới"
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-bold rounded-lg text-xs flex items-center gap-1 whitespace-nowrap transition-ui"
                            >
                              <KeyRound className="w-3 h-3 text-amber-600" /> Reset MK
                            </button>
                          )}

                          {/* Pending Instructor Actions */}
                          {isPending && (
                            <>
                              <button
                                onClick={() => handleApproveInstructor(u.id, u.full_name)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 whitespace-nowrap transition-ui shadow-sm"
                                title="Phê duyệt giảng viên"
                              >
                                <Check className="w-3 h-3" /> Duyệt
                              </button>
                              <button
                                onClick={() => handleRejectInstructor(u.id, u.full_name)}
                                className="px-2 py-1 bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-700 font-bold rounded-lg text-xs transition-ui"
                                title="Từ chối giảng viên"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </>
                          )}

                          {/* Lock / unlock / delete */}
                          {u.id === user.id ? (
                            <span className="text-purple-600 font-bold text-xs bg-purple-50 px-2 py-0.5 rounded-lg border border-purple-200">
                              Bạn
                            </span>
                          ) : (
                            <>
                              {u.is_locked ? (
                                <button
                                  onClick={() => setConfirmAction({ type: 'UNLOCK', user: u })}
                                  title="Gỡ khóa tài khoản"
                                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold rounded-lg text-xs flex items-center gap-1 whitespace-nowrap transition-ui"
                                >
                                  <Unlock className="w-3 h-3 text-emerald-600" /> Mở
                                </button>
                              ) : (
                                <button
                                  onClick={() => setConfirmAction({ type: 'LOCK', user: u, reason: '' })}
                                  title="Khóa tài khoản"
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-amber-200 text-slate-700 hover:text-amber-800 font-bold rounded-lg text-xs flex items-center gap-1 whitespace-nowrap transition-ui"
                                >
                                  <Lock className="w-3 h-3 text-slate-500" /> Khóa
                                </button>
                              )}

                              <button
                                onClick={() => setConfirmAction({ type: 'DELETE', user: u })}
                                title="Xóa vĩnh viễn"
                                className="p-1.5 bg-slate-50 hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-500 hover:text-red-600 rounded-lg text-xs transition-ui"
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
        <div className="space-y-4">
          <AiReindexCard />
          <AiUsageDashboard />
        </div>
      ) : (
        <CategoryManagementView />
      )}

      {/* MODAL 1: CREATE SINGLE STUDENT */}
      {showCreateStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative animate-pop">
            <button
              onClick={() => setShowCreateStudentModal(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Thêm sinh viên</h3>
              </div>
            </div>

            {createStudentError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {createStudentError}
              </div>
            )}

            <form noValidate onSubmit={handleCreateStudentSubmit} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">Mã sinh viên</label>
                  <button
                    type="button"
                    onClick={handleAutoGenerateStudentCode}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-blue-500" /> Tự tạo mã
                  </button>
                </div>
                <input
                  type="text"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="Trống = tự cấp (26xxxxxx)"
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Họ tên *</label>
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
                <label className="block text-xs font-bold text-slate-700 mb-1">Email</label>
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
                  <label className="block text-xs font-bold text-slate-700 mb-1">Số điện thoại</label>
                  <input
                    type="tel"
                    value={studentPhone}
                    onChange={(e) => setStudentPhone(e.target.value)}
                    placeholder="090..."
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Lớp sinh hoạt</label>
                  <input
                    type="text"
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    placeholder="DHKTPM18A"
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <p className="text-xs text-slate-500">Mật khẩu tạm hiện sau khi tạo.</p>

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
                  className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-500/20 transition-ui disabled:opacity-60"
                >
                  {createStudentLoading ? 'Đang tạo…' : 'Tạo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: BATCH IMPORT STUDENTS */}
      {showImportStudentsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative animate-pop">
            <button
              onClick={() => setShowImportStudentsModal(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Import sinh viên</h3>
                <p className="text-xs text-slate-500">Mỗi dòng: <code>Mã SV, Họ tên, Email</code></p>
              </div>
            </div>

            {importResult && (
              <div className="mb-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs">
                <h4 className="font-bold text-slate-900">Kết quả import:</h4>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200">
                    <span className="font-bold text-lg">{importResult.addedCount}</span>
                    <p className="text-xs">Thành công</p>
                  </div>
                  <div className="p-2 bg-amber-50 text-amber-800 rounded-xl border border-amber-200">
                    <span className="font-bold text-lg">{importResult.duplicateCount}</span>
                    <p className="text-xs">Đã tồn tại</p>
                  </div>
                  <div className="p-2 bg-red-50 text-red-800 rounded-xl border border-red-200">
                    <span className="font-bold text-lg">{importResult.invalidCount}</span>
                    <p className="text-xs">Lỗi định dạng</p>
                  </div>
                </div>
                {Array.isArray(importResult.invalid) && importResult.invalid.length > 0 && (
                  <ul className="max-h-32 overflow-y-auto space-y-1 text-red-700">
                    {importResult.invalid.map((row: { item?: { student_code?: string }; reason?: string }, index: number) => (
                      <li key={index}>
                        <span className="font-mono">{row.item?.student_code || '—'}</span>: {row.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <form noValidate onSubmit={handleImportStudentsSubmit} className="space-y-4">
              {importError && <p className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700" role="alert">{importError}</p>}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Danh sách</label>
                <textarea
                  rows={7}
                  required
                  value={importText}
                  onChange={(e) => { setImportText(e.target.value); setImportError(''); }}
                  placeholder="22692271, Nguyen Van A, a@gmail.com&#10;22692272, Tran Van B&#10;22692273, Le Van C, c@lms.edu.vn"
                  className="w-full p-3 font-mono text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-800"
                />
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
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md shadow-emerald-500/20 transition-ui disabled:opacity-60"
                >
                  {importLoading ? 'Đang import…' : 'Import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: CREATE GENERAL USER (ADMIN / INSTRUCTOR) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 relative animate-pop">
            <button
              onClick={() => setShowCreateModal(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center">
                <UserPlus className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Tạo tài khoản</h3>
              </div>
            </div>

            {createError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {createError}
              </div>
            )}

            <form noValidate onSubmit={handleCreateUserSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Vai trò tài khoản</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['INSTRUCTOR', 'ADMIN'] as Role[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCreateRole(r)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold border transition-ui ${
                        createRole === r
                          ? r === 'ADMIN'
                            ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                            : 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r === 'ADMIN' ? '🛡️ Quản trị viên' : '👨‍🏫 Giảng viên'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Họ và tên</label>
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
                <label className="block text-xs font-bold text-slate-700 mb-1">Địa chỉ email</label>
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
                <label className="block text-xs font-bold text-slate-700 mb-1">Mật khẩu cấp ban đầu</label>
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
                  className="flex-1 py-2.5 px-4 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs shadow-md shadow-purple-500/20 transition-ui disabled:opacity-60"
                >
                  {createLoading ? 'Đang tạo...' : 'Khởi tạo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM ACTION MODAL (LOCK / UNLOCK / DELETE) */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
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

            <h3 className="text-lg font-bold text-slate-900 mb-2">
              {confirmAction.type === 'DELETE' && 'Xác nhận xóa tài khoản'}
              {confirmAction.type === 'LOCK' && 'Xác nhận khóa tài khoản'}
              {confirmAction.type === 'UNLOCK' && 'Xác nhận gỡ khóa tài khoản'}
            </h3>

            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Thao tác trên tài khoản: <strong>{confirmAction.user.full_name}</strong>
            </p>

            {confirmAction.type === 'LOCK' && (
              <div className="mb-4 text-left">
                <label className="block text-xs font-bold text-slate-700 mb-1">Lý do khóa tài khoản:</label>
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
                className={`flex-1 py-2.5 px-3 text-white font-bold rounded-xl text-xs shadow-md transition-ui ${
                  confirmAction.type === 'DELETE'
                    ? 'bg-red-600 hover:bg-red-700 shadow-red-500/20'
                    : confirmAction.type === 'LOCK'
                    ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20'
                    : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
                }`}
              >
                {actionLoading ? 'Đang xử lý...' : 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}

      <TempPasswordDialog rows={issuedPasswords} onClose={() => setIssuedPasswords(null)} />
    </div>
  );
}

/** Chặn theo đăng nhập/vai trò bằng AuthGate dùng chung. */
export default function GuardedAdminDashboardPage(props: any) {
  return (
    <AuthGate roles={['ADMIN']}>
      <AdminDashboardPage {...props} />
    </AuthGate>
  );
}
