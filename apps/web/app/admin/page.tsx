'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, Role } from '../../lib/auth-context';
import { useModal } from '../../lib/modal-context';
import { fetchApi } from '../../lib/api';
import { Bot, Briefcase, Check, Clock, FileSpreadsheet, FolderTree, GraduationCap, KeyRound, Lock, MoreHorizontal, RefreshCw, Search, Sparkles, Trash2, Unlock, Upload, UserPlus, Users, X } from 'lucide-react';
import { isStrongPassword } from '@khoaluanlms/ui-semantics';
import { notify } from '../../lib/notify';
import {
  ActionMenu,
  Alert,
  Avatar,
  Button,
  Chip,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  InfoTip,
  Input,
  Modal,
  PasswordChecklist,
  RoleChip,
  SegmentedBar,
  SegmentedControl,
  SkeletonList,
  SplitButton,
  StatTile,
  Tabs,
  Textarea,
  type MenuItem,
} from '../../components/ui';
import { TempPasswordDialog, type IssuedPassword } from '../../components/admin/TempPasswordDialog';
import dynamic from 'next/dynamic';

// Tab Danh mục và AI (biểu đồ recharts) chỉ tải khi mở; tab mặc định là Người dùng.
const CategoryManagementView = dynamic(() => import('../../components/CategoryManagementView'), { ssr: false, loading: () => <SkeletonList count={3} /> });
const AiUsageDashboard = dynamic(() => import('../../components/admin/AiUsageDashboard'), { ssr: false, loading: () => <SkeletonList count={3} /> });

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
  const [issuedPasswords, setIssuedPasswords] = useState<IssuedPassword[] | null>(null);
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

  const isCreatePasswordStrong = isStrongPassword(createPassword);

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
        notify.success(`Đã phê duyệt quyền Giảng viên thành công cho ${name}!`);
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Phê duyệt thất bại.');
    }
  };

  // Handle Reject Instructor
  const handleRejectInstructor = async (id: string, name: string) => {
    const confirmed = await showConfirm({
      title: `Từ chối giảng viên “${name}”?`,
      message: `${name} sẽ không tạo được khóa học.`,
      type: 'danger',
      confirmText: 'Từ chối',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/auth/instructors/${id}/reject`, {
        method: 'PUT',
      });
      if (res.success) {
        notify.success(`Đã từ chối cấp quyền Giảng viên cho ${name}.`);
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
      setCreateError('Mật khẩu chưa đủ mạnh.');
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
        notify.success(res.message || 'Khởi tạo tài khoản mới thành công!');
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
        notify.success(res.message || 'Đã tạo tài khoản sinh viên.');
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
        notify.success(res.message);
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
        notify.success(res.message);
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
    try {
      if (confirmAction.type === 'LOCK') {
        const res = await fetchApi(`/auth/users/${confirmAction.user.id}/lock`, {
          method: 'PUT',
          body: JSON.stringify({
            reason: confirmAction.reason?.trim(),
          }),
        });
        if (res.success) {
          notify.success(res.message || `Đã khóa tài khoản của ${confirmAction.user.full_name}.`);
          await loadData();
        }
      } else if (confirmAction.type === 'UNLOCK') {
        const res = await fetchApi(`/auth/users/${confirmAction.user.id}/unlock`, {
          method: 'PUT',
        });
        if (res.success) {
          notify.success(res.message || `Đã gỡ khóa tài khoản cho ${confirmAction.user.full_name}.`);
          await loadData();
        }
      } else if (confirmAction.type === 'DELETE') {
        const res = await fetchApi(`/auth/users/${confirmAction.user.id}`, {
          method: 'DELETE',
        });
        if (res.success) {
          notify.success(res.message || `Đã xóa tài khoản ${confirmAction.user.full_name} khỏi hệ thống.`);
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <SkeletonList count={4} />
      </div>
    );
  }

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <EmptyState
          icon={Lock}
          title="Chỉ dành cho quản trị viên"
          body="Đăng nhập bằng tài khoản quản trị để tiếp tục."
          action={<Button onClick={() => router.push('/login')}>Đăng nhập</Button>}
        />
      </div>
    );
  }

  const filteredUsers = usersList.filter((u) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      u.full_name.toLowerCase().includes(q) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.student_code && u.student_code.toLowerCase().includes(q)) ||
      (u.instructor_code && u.instructor_code.toLowerCase().includes(q));
    if (roleFilter === 'PENDING_INSTRUCTOR') return matchesSearch && u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING';
    return matchesSearch && (roleFilter === 'ALL' || u.role === roleFilter);
  });

  const totalCount = usersList.length;
  const studentCount = usersList.filter((u) => u.role === 'STUDENT').length;
  const instructorCount = usersList.filter((u) => u.role === 'INSTRUCTOR').length;
  const adminCount = usersList.filter((u) => u.role === 'ADMIN').length;
  const pendingCount = usersList.filter((u) => u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING').length;

  const statusChip = (u: ManagedUser) => {
    if (u.is_locked) return <Chip tone="danger" icon={Lock} title={u.lock_reason || undefined}>Đã khóa</Chip>;
    if (u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING') return <Chip tone="warning" icon={Clock}>Chờ duyệt</Chip>;
    if (u.role === 'INSTRUCTOR' && u.instructor_status === 'REJECTED') return <Chip tone="neutral">Bị từ chối</Chip>;
    if (u.role === 'STUDENT' && (u.must_change_password || !u.first_login_completed)) return <Chip tone="neutral" icon={KeyRound}>Chưa kích hoạt</Chip>;
    return null;
  };

  const rowActions = (u: ManagedUser): MenuItem[] => {
    const items: MenuItem[] = [];
    if (u.role === 'STUDENT') items.push({ label: 'Cấp mật khẩu tạm', icon: KeyRound, onSelect: () => handleResetStudentPassword(u.id, u.full_name) });
    if (u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING') items.push({ label: 'Từ chối giảng viên', icon: X, onSelect: () => handleRejectInstructor(u.id, u.full_name) });
    items.push(
      u.is_locked
        ? { label: 'Mở khóa tài khoản', icon: Unlock, onSelect: () => setConfirmAction({ type: 'UNLOCK', user: u }) }
        : { label: 'Khóa tài khoản', icon: Lock, onSelect: () => setConfirmAction({ type: 'LOCK', user: u, reason: '' }) },
    );
    items.push({ label: 'Xóa tài khoản', icon: Trash2, danger: true, onSelect: () => setConfirmAction({ type: 'DELETE', user: u }) });
    return items;
  };

  const tabTitle = adminTab === 'USERS' ? 'Người dùng' : adminTab === 'AI' ? 'AI' : 'Danh mục';
  const deleteKey = confirmAction?.type === 'DELETE' ? confirmAction.user.student_code || confirmAction.user.email || confirmAction.user.full_name : undefined;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{tabTitle}</h1>
        {adminTab === 'USERS' ? (
          <div className="flex items-center gap-2">
            <IconButton icon={RefreshCw} label="Tải lại" onClick={loadData} disabled={loading} />
            <SplitButton
              label="Thêm sinh viên"
              icon={GraduationCap}
              onClick={() => setShowCreateStudentModal(true)}
              menuLabel="Thêm người dùng khác"
              items={[
                { label: 'Import danh sách', icon: Upload, onSelect: () => { setShowImportStudentsModal(true); setImportResult(null); } },
                { label: 'Giảng viên / quản trị', icon: UserPlus, onSelect: () => setShowCreateModal(true) },
              ]}
            />
          </div>
        ) : null}
      </header>

      <Tabs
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
        <div className="space-y-5">
          {error ? (
            <Alert tone="danger" role="alert" action={<IconButton icon={X} label="Đóng" size="sm" onClick={() => setError('')} />}>
              {error}
            </Alert>
          ) : null}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatTile icon={Users} label="Tất cả" value={totalCount} onClick={() => setRoleFilter('ALL')} active={roleFilter === 'ALL'} />
            <StatTile icon={GraduationCap} label="Sinh viên" value={studentCount} onClick={() => setRoleFilter('STUDENT')} active={roleFilter === 'STUDENT'} />
            <StatTile icon={Briefcase} label="Giảng viên" value={instructorCount} onClick={() => setRoleFilter('INSTRUCTOR')} active={roleFilter === 'INSTRUCTOR'} />
            <StatTile icon={Lock} label="Quản trị viên" value={adminCount} onClick={() => setRoleFilter('ADMIN')} active={roleFilter === 'ADMIN'} />
            <StatTile icon={Clock} label="Chờ duyệt" value={pendingCount} tone={pendingCount ? 'warning' : 'neutral'} onClick={() => setRoleFilter('PENDING_INSTRUCTOR')} active={roleFilter === 'PENDING_INSTRUCTOR'} />
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Tên, email, MSSV" aria-label="Tìm người dùng" className="pl-9" />
          </div>

          {loading ? (
            <SkeletonList count={5} />
          ) : filteredUsers.length === 0 ? (
            <EmptyState icon={Users} title="Không có người dùng phù hợp" compact />
          ) : (
            <div className="overflow-x-auto rounded-card border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/60 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Người dùng</th>
                    <th className="px-4 py-2.5">Vai trò</th>
                    <th className="px-4 py-2.5">Trạng thái</th>
                    <th className="w-24 px-4 py-2.5"><span className="sr-only">Hành động</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const isPending = u.role === 'INSTRUCTOR' && u.instructor_status === 'PENDING';
                    const code = u.student_code || u.instructor_code;
                    return (
                      <tr key={u.id} className={u.is_locked ? 'bg-rose-50/30' : undefined}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar name={u.full_name} src={u.avatar_url} size={36} />
                            <div className="min-w-0">
                              <Link href={`/profile/${u.id}`} className="block truncate font-semibold text-slate-900 hover:text-brand-700">{u.full_name}</Link>
                              <span className="block truncate text-xs text-slate-500">
                                {code ? <span className="font-mono">{code}</span> : null}
                                {code && u.email ? ' · ' : null}
                                {u.email}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3"><RoleChip role={u.role} /></td>
                        <td className="px-4 py-3">{statusChip(u)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {isPending ? (
                              <Button size="sm" icon={Check} onClick={() => handleApproveInstructor(u.id, u.full_name)}>Duyệt</Button>
                            ) : null}
                            {u.id === user.id ? <Chip tone="primary">Bạn</Chip> : <ActionMenu items={rowActions(u)} trigger={MoreHorizontal} label={`Hành động cho ${u.full_name}`} />}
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
      ) : adminTab === 'AI' ? (
        <AiUsageDashboard />
      ) : (
        <CategoryManagementView />
      )}

      <Modal
        open={showCreateStudentModal}
        onClose={() => setShowCreateStudentModal(false)}
        title="Thêm sinh viên"
        dismissable={false}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateStudentModal(false)}>Hủy</Button>
            <Button type="submit" form="create-student-form" loading={createStudentLoading}>Tạo tài khoản</Button>
          </>
        }
      >
        <form id="create-student-form" onSubmit={handleCreateStudentSubmit} className="space-y-4">
          {createStudentError ? <Alert tone="danger">{createStudentError}</Alert> : null}
          <Field
            label="MSSV"
            optional
            info={<InfoTip label="Định dạng MSSV">8 chữ số, 2 số đầu là năm nhập học (2026: 26xxxxxx). Để trống để hệ thống tự cấp.</InfoTip>}
          >
            {(props) => (
              <div className="flex gap-2">
                <Input {...props} value={studentCode} onChange={(e) => setStudentCode(e.target.value)} placeholder="26xxxxxx" className="font-mono" />
                <IconButton icon={Sparkles} label="Tạo mã tự động" onClick={handleAutoGenerateStudentCode} />
              </div>
            )}
          </Field>
          <Field label="Họ và tên">
            {(props) => <Input {...props} required value={studentFullName} onChange={(e) => setStudentFullName(e.target.value)} placeholder="Nguyễn Văn An" />}
          </Field>
          <Field label="Email" optional>
            {(props) => <Input {...props} type="email" value={studentEmail} onChange={(e) => setStudentEmail(e.target.value)} placeholder="ten@gmail.com" />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Số điện thoại" optional>
              {(props) => <Input {...props} type="tel" value={studentPhone} onChange={(e) => setStudentPhone(e.target.value)} />}
            </Field>
            <Field label="Lớp" optional>
              {(props) => <Input {...props} value={studentClass} onChange={(e) => setStudentClass(e.target.value)} placeholder="DHKTPM18A" />}
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={showImportStudentsModal}
        onClose={() => setShowImportStudentsModal(false)}
        title="Import sinh viên"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowImportStudentsModal(false)}>Đóng</Button>
            <Button type="submit" form="import-students-form" icon={FileSpreadsheet} loading={importLoading}>Import</Button>
          </>
        }
      >
        <form id="import-students-form" onSubmit={handleImportStudentsSubmit} className="space-y-4">
          {importResult ? (
            <SegmentedBar
              segments={[
                { key: 'added', label: 'Thêm mới', value: importResult.addedCount ?? 0, tone: 'success' },
                { key: 'duplicate', label: 'Đã có', value: importResult.duplicateCount ?? 0, tone: 'warning' },
                { key: 'invalid', label: 'Lỗi', value: importResult.invalidCount ?? 0, tone: 'danger' },
              ]}
            />
          ) : null}
          <Field label="Mỗi dòng: MSSV, họ tên, email" info={<InfoTip label="Định dạng">Email không bắt buộc. Mật khẩu tạm của từng sinh viên hiện sau khi import.</InfoTip>}>
            {(props) => (
              <Textarea
                {...props}
                rows={7}
                required
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'22692271, Nguyen Van A, a@gmail.com\n22692272, Tran Van B'}
                className="font-mono text-xs"
              />
            )}
          </Field>
        </form>
      </Modal>

      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Tạo tài khoản"
        dismissable={false}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>Hủy</Button>
            <Button type="submit" form="create-user-form" loading={createLoading}>Tạo tài khoản</Button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={handleCreateUserSubmit} className="space-y-4">
          {createError ? <Alert tone="danger">{createError}</Alert> : null}
          <SegmentedControl<Role>
            label="Vai trò"
            value={createRole}
            onChange={setCreateRole}
            options={[
              { value: 'INSTRUCTOR' as Role, label: 'Giảng viên', icon: Briefcase },
              { value: 'ADMIN' as Role, label: 'Quản trị viên', icon: Lock },
            ]}
          />
          <Field label="Họ và tên">
            {(props) => <Input {...props} required value={createFullName} onChange={(e) => setCreateFullName(e.target.value)} placeholder="TS. Nguyễn Văn A" />}
          </Field>
          <Field label="Email">
            {(props) => <Input {...props} type="email" required value={createEmail} onChange={(e) => setCreateEmail(e.target.value)} placeholder="ten@lms.edu.vn" />}
          </Field>
          <Field label="Mật khẩu ban đầu">
            {(props) => <Input {...props} type="password" autoComplete="new-password" required value={createPassword} onChange={(e) => setCreatePassword(e.target.value)} />}
          </Field>
          {createPassword ? <PasswordChecklist password={createPassword} /> : null}
        </form>
      </Modal>

      <Modal
        open={confirmAction?.type === 'LOCK'}
        onClose={() => setConfirmAction(null)}
        title={confirmAction ? `Khóa tài khoản “${confirmAction.user.full_name}”?` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmAction(null)}>Hủy</Button>
            <Button variant="danger" icon={Lock} loading={actionLoading} disabled={!confirmAction?.reason?.trim()} onClick={executeConfirmAction}>Khóa tài khoản</Button>
          </>
        }
      >
        <Field label="Lý do" hint="Người dùng sẽ thấy lý do này khi đăng nhập.">
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              autoFocus
              value={confirmAction?.reason || ''}
              onChange={(e) => confirmAction && setConfirmAction({ ...confirmAction, reason: e.target.value })}
            />
          )}
        </Field>
      </Modal>

      <ConfirmDialog
        open={confirmAction?.type === 'UNLOCK'}
        title={confirmAction ? `Mở khóa “${confirmAction.user.full_name}”?` : ''}
        body="Người dùng đăng nhập lại được ngay."
        confirmLabel="Mở khóa"
        loading={actionLoading}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction?.type === 'DELETE'}
        title={confirmAction ? `Xóa tài khoản “${confirmAction.user.full_name}”?` : ''}
        body="Tài khoản bị ẩn và không đăng nhập được; điểm và bài nộp vẫn được giữ."
        confirmLabel="Xóa tài khoản"
        danger
        requireText={deleteKey}
        loading={actionLoading}
        onConfirm={executeConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />

      <TempPasswordDialog rows={issuedPasswords} onClose={() => setIssuedPasswords(null)} />
    </div>
  );
}
