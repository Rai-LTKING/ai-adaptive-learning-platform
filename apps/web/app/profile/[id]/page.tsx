'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../lib/auth-context';
import { fetchApi, fetchCollabApi } from '../../../lib/api';
import {
  ArrowLeft,
  Award,
  BookCheck,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  GraduationCap,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Shield,
  TrendingUp,
  Unlock,
  User,
  Users,
} from 'lucide-react';
import { notify } from '../../../lib/notify';
import { TempPasswordDialog, type IssuedPassword } from '../../../components/admin/TempPasswordDialog';
import {
  Avatar,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  InfoTip,
  Modal,
  ProgressBar,
  RoleChip,
  SkeletonList,
  StatChip,
  StatTile,
  Tabs,
  Textarea,
  type TabItem,
} from '../../../components/ui';

type ProfileTab = 'OVERVIEW' | 'COURSES' | 'ACADEMICS';

export default function UserPublicProfilePage() {
  const params = useParams();
  const router = useRouter();
  const { user: currentUser, isLoading: authLoading } = useAuth();
  const userId = params?.id as string;

  const [targetUser, setTargetUser] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ProfileTab>('OVERVIEW');
  // Quản trị viên: khóa/mở khóa, cấp mật khẩu tạm ngay trên hồ sơ.
  const [lockReason, setLockReason] = useState<string | null>(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [issuedPasswords, setIssuedPasswords] = useState<IssuedPassword[] | null>(null);
  const [startingChat, setStartingChat] = useState(false);

  const handleStartChat = async () => {
    setStartingChat(true);
    try {
      const res = await fetchCollabApi('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: userId }),
      });
      if (res.success && res.data) {
        router.push(`/messages?conversation=${res.data.id}`);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setStartingChat(false);
    }
  };

  // Academic transcript data (if viewing a student and authorized)
  const [transcript, setTranscript] = useState<any>(null);
  const [loadingTranscript, setLoadingTranscript] = useState<boolean>(false);

  // If viewing self, redirect to /profile
  useEffect(() => {
    if (currentUser && userId && currentUser.id === userId) {
      router.replace('/profile');
    }
  }, [currentUser, userId, router]);

  // Load target user profile
  useEffect(() => {
    if (authLoading) return;
    if (!currentUser) {
      router.push('/login');
      return;
    }

    const loadProfile = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchApi(`/auth/profile/${userId}`);
        if (res.success && res.data?.profile) {
          setTargetUser(res.data.profile);
        } else {
          setError(res.message || 'Không tìm thấy hồ sơ người dùng.');
        }
      } catch (err: any) {
        setError(err.message || 'Lỗi khi tải thông tin hồ sơ.');
      } finally {
        setLoading(false);
      }
    };

    if (userId) loadProfile();
  }, [userId, currentUser, authLoading, router]);

  // Load academic transcript if student profile and viewer is Instructor/Admin
  useEffect(() => {
    const canViewGrades =
      targetUser?.role === 'STUDENT' &&
      (currentUser?.role === 'INSTRUCTOR' || currentUser?.role === 'ADMIN' || currentUser?.id === targetUser?.id);

    if (activeTab === 'ACADEMICS' && canViewGrades && !transcript) {
      const loadTranscript = async () => {
        setLoadingTranscript(true);
        try {
          const res = await fetchApi(`/grades/student/academic-transcript?student_id=${userId}`);
          if (res.success && res.data) {
            setTranscript(res.data);
          }
        } catch (err) {
          console.error('Error fetching student transcript:', err);
        } finally {
          setLoadingTranscript(false);
        }
      };
      loadTranscript();
    }
  }, [activeTab, targetUser, currentUser, userId, transcript]);

  const reloadProfile = async () => {
    const res = await fetchApi(`/auth/profile/${userId}`);
    if (res.success && res.data?.profile) setTargetUser(res.data.profile);
  };

  const runAdminAction = async (action: () => Promise<void>) => {
    setAdminBusy(true);
    try {
      await action();
      await reloadProfile();
    } catch (err: any) {
      notify.error(err.message || 'Thao tác không thành công.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleLock = () =>
    runAdminAction(async () => {
      await fetchApi(`/auth/users/${userId}/lock`, { method: 'PUT', body: JSON.stringify({ reason: lockReason?.trim() }) });
      notify.success('Đã khóa tài khoản');
      setLockReason(null);
    });

  const handleUnlock = () =>
    runAdminAction(async () => {
      await fetchApi(`/auth/users/${userId}/unlock`, { method: 'PUT' });
      notify.success('Đã mở khóa tài khoản');
      setUnlockOpen(false);
    });

  const handleResetPassword = () =>
    runAdminAction(async () => {
      const res = await fetchApi(`/auth/admin/students/${userId}/reset-password`, { method: 'POST' });
      setResetOpen(false);
      if (res.data?.temporaryPassword) {
        setIssuedPasswords([{ student_code: targetUser?.student_code ?? null, full_name: targetUser?.full_name || '', temporaryPassword: res.data.temporaryPassword }]);
      }
    });

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-10">
        <SkeletonList count={3} />
      </div>
    );
  }

  if (error || !targetUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <ErrorState message={error || 'Người dùng không tồn tại hoặc đã bị xóa.'} />
        <div className="mt-4 text-center">
          <Button variant="secondary" icon={ArrowLeft} onClick={() => router.back()}>Quay lại</Button>
        </div>
      </div>
    );
  }

  const isTargetInstructor = targetUser.role === 'INSTRUCTOR';
  const isTargetStudent = targetUser.role === 'STUDENT';
  const isAdminViewer = currentUser?.role === 'ADMIN';
  const canViewGrades =
    isTargetStudent && (currentUser?.role === 'INSTRUCTOR' || isAdminViewer || currentUser?.id === targetUser.id);
  const code = targetUser.student_code || targetUser.instructor_code;
  const courseCount = isTargetInstructor ? targetUser.instructed_courses?.length || 0 : targetUser.enrollments?.length || 0;

  // Chỉ hiện dòng có dữ liệu thật; không điền giá trị mặc định.
  const details: Array<{ icon: typeof Mail; label: string; value?: string | null }> = [
    { icon: Briefcase, label: 'Học hàm / học vị', value: isTargetInstructor ? targetUser.academic_title || targetUser.instructor?.academic_title : null },
    { icon: Layers, label: 'Khoa', value: targetUser.department || targetUser.instructor?.department },
    { icon: BookOpen, label: 'Chuyên ngành', value: isTargetInstructor ? targetUser.specialization || targetUser.instructor?.specialization : targetUser.student?.major },
    { icon: GraduationCap, label: 'Lớp', value: targetUser.student?.class_name },
    { icon: Phone, label: 'Điện thoại', value: targetUser.phone },
    { icon: User, label: 'Giới tính', value: targetUser.gender },
    { icon: MapPin, label: 'Địa chỉ', value: targetUser.address },
  ].filter((row) => row.value);

  const tabs: TabItem<ProfileTab>[] = [
    { value: 'OVERVIEW', label: 'Tổng quan', icon: User },
    { value: 'COURSES', label: 'Khóa học', icon: BookOpen, count: courseCount },
    ...(canViewGrades ? [{ value: 'ACADEMICS' as const, label: 'Kết quả học tập', icon: Award }] : []),
  ];

  const scoreText = (value: number | null | undefined) => (value === null || value === undefined ? '—' : String(value));

  return (
    <div className="min-h-screen bg-slate-50/60 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <button type="button" onClick={() => router.back()} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-brand-700">
          <ArrowLeft className="w-4 h-4" aria-hidden /> Quay lại
        </button>

        <Card className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar name={targetUser.full_name} src={targetUser.avatar_url} size={72} />
            <div className="min-w-0 space-y-1">
              <h1 className="truncate text-2xl font-bold text-slate-900">
                {targetUser.academic_title ? <span className="font-semibold text-slate-600">{targetUser.academic_title} </span> : null}
                {targetUser.full_name}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <RoleChip role={targetUser.role} />
                {code ? <Chip tone="neutral"><span className="font-mono">{code}</span></Chip> : null}
                {targetUser.is_locked ? <Chip tone="danger" icon={Lock} title={targetUser.lock_reason || undefined}>Đã khóa</Chip> : null}
              </div>
              {targetUser.email ? <p className="truncate text-sm text-slate-500">{targetUser.email}</p> : null}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button icon={MessageSquare} onClick={handleStartChat} loading={startingChat}>Nhắn tin</Button>
            {targetUser.email ? (
              <a href={`mailto:${targetUser.email}`} aria-label="Gửi email" title="Gửi email" className="inline-grid h-10 w-10 place-items-center rounded-control border border-slate-200 text-slate-600 hover:bg-slate-50">
                <Mail className="h-4 w-4" aria-hidden />
              </a>
            ) : null}
          </div>
        </Card>

        {isAdminViewer && targetUser.id !== currentUser?.id ? (
          <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Shield className="h-4 w-4 text-slate-500" aria-hidden /> Quản trị
              {targetUser.is_locked && targetUser.lock_reason ? <span className="font-normal text-slate-500">· {targetUser.lock_reason}</span> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {isTargetStudent ? <Button variant="secondary" icon={KeyRound} onClick={() => setResetOpen(true)}>Cấp mật khẩu tạm</Button> : null}
              {targetUser.is_locked ? (
                <Button variant="secondary" icon={Unlock} onClick={() => setUnlockOpen(true)}>Mở khóa</Button>
              ) : (
                <Button variant="danger" icon={Lock} onClick={() => setLockReason('')}>Khóa tài khoản</Button>
              )}
            </div>
          </Card>
        ) : null}

        <Tabs label="Hồ sơ" value={activeTab} onChange={setActiveTab} items={tabs} />

        {activeTab === 'OVERVIEW' && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <Card className="space-y-3 md:col-span-2">
              <h2 className="text-sm font-bold text-slate-900">Giới thiệu</h2>
              {targetUser.bio || targetUser.instructor?.bio ? (
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">{targetUser.bio || targetUser.instructor?.bio}</p>
              ) : (
                <p className="text-sm text-slate-500">—</p>
              )}
            </Card>
            <Card className="space-y-4">
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {isTargetInstructor ? (
                  <>
                    <StatChip icon={BookOpen} value={courseCount} label="Khóa giảng dạy" />
                    <StatChip icon={Users} value={targetUser.instructed_courses?.reduce((acc: number, c: any) => acc + (c._count?.enrollments || 0), 0) || 0} label="Sinh viên" />
                  </>
                ) : (
                  <>
                    <StatChip icon={BookOpen} value={courseCount} label="Khóa đã ghi danh" />
                    <StatChip icon={CheckCircle2} value={targetUser.enrollments?.filter((e: any) => e.status === 'COMPLETED').length || 0} label="Đã hoàn thành" tone="success" />
                  </>
                )}
              </div>
              {details.length ? (
                <dl className="space-y-2.5 text-sm">
                  {details.map((row) => (
                    <div key={row.label} className="flex items-start gap-2.5">
                      <row.icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                      <dt className="sr-only">{row.label}</dt>
                      <dd className="min-w-0 text-slate-700" title={row.label}>{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </Card>
          </div>
        )}

        {activeTab === 'COURSES' && (
          isTargetInstructor ? (
            targetUser.instructed_courses?.length ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {targetUser.instructed_courses.map((c: any) => (
                  <Link key={c.id} href={`/courses/${c.id}`} className="group flex flex-col overflow-hidden rounded-card border border-slate-200 bg-white hover:shadow-md">
                    <div className="relative h-32 bg-slate-100">
                      {c.thumbnail_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.thumbnail_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <BookOpen className="absolute inset-0 m-auto h-8 w-8 text-slate-300" aria-hidden />
                      )}
                    </div>
                    <div className="flex flex-1 flex-col gap-2 p-4">
                      <h3 className="line-clamp-2 text-sm font-bold text-slate-900 group-hover:text-brand-700">{c.title}</h3>
                      <div className="mt-auto flex items-center gap-3">
                        {c.course_code ? <span className="font-mono text-xs text-slate-500">{c.course_code}</span> : null}
                        <StatChip icon={Users} value={c._count?.enrollments || 0} label="Sinh viên" />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState icon={BookOpen} title="Chưa có khóa học công khai" compact />
            )
          ) : targetUser.enrollments?.length ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {targetUser.enrollments.map((enr: any) => {
                const progress = Math.round(enr.progress_percentage || 0);
                return (
                  <Card key={enr.id} className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 text-sm font-bold text-slate-900">{enr.course?.title}</h3>
                      {enr.status === 'COMPLETED' ? <Chip tone="success" icon={CheckCircle2}>Xong</Chip> : null}
                    </div>
                    {enr.course?.instructor ? <p className="text-xs text-slate-500">{enr.course.instructor.academic_title || ''} {enr.course.instructor.full_name}</p> : null}
                    <div className="mt-auto flex items-center gap-2">
                      <ProgressBar value={progress} tone={progress >= 100 ? 'success' : 'primary'} className="flex-1" label={`Tiến độ ${progress}%`} />
                      <span className="w-9 text-right text-xs font-bold text-slate-700">{progress}%</span>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <EmptyState icon={BookOpen} title="Chưa ghi danh khóa nào" compact />
          )
        )}

        {activeTab === 'ACADEMICS' && canViewGrades && (
          loadingTranscript ? (
            <SkeletonList count={3} />
          ) : transcript ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile icon={Award} label={transcript.summary?.ranking ? `GPA hệ 10 · ${transcript.summary.ranking}` : 'GPA hệ 10'} value={scoreText(transcript.summary?.gpa10)} />
                <StatTile icon={TrendingUp} label="GPA hệ 4" value={scoreText(transcript.summary?.gpa4)} />
                <StatTile icon={BookCheck} label="Tín chỉ đạt" value={transcript.summary?.totalPassedCredits || 0} />
                <StatTile icon={Clock} label="Môn có điểm" value={`${transcript.summary?.gradedCoursesCount || 0}/${transcript.summary?.totalCourses || 0}`} />
              </div>

              {transcript.courses?.length ? (
                <Card padded={false} className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/60 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Môn học</th>
                        <th className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-1">
                            TK · GK · CK
                            <InfoTip label="Cơ cấu điểm">Thường kỳ 20% · Giữa kỳ 30% · Cuối kỳ 50%.</InfoTip>
                          </span>
                        </th>
                        <th className="px-4 py-2.5 text-right">Tổng kết</th>
                        <th className="px-4 py-2.5">Kết quả</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {transcript.courses.map((item: any) => {
                        const calc = item.calculation || {};
                        return (
                          <tr key={item.course_id}>
                            <td className="px-4 py-3">
                              <span className="block font-semibold text-slate-900">{item.course_title}</span>
                              <span className="text-xs text-slate-500">
                                {item.course_code ? <span className="font-mono">{item.course_code}</span> : null}
                                {item.course_code && item.instructor ? ' · ' : null}
                                {item.instructor ? `${item.instructor.academic_title || ''} ${item.instructor.full_name}`.trim() : null}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">
                              {scoreText(calc.regularAvg)} · {scoreText(calc.midtermScore)} · {scoreText(calc.finalExamScore)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              {calc.finalScore !== null && calc.finalScore !== undefined ? (
                                <span className="font-bold text-slate-900">
                                  {calc.finalScore}
                                  {item.conversion?.letter ? <span className="ml-1.5 text-xs font-semibold text-slate-500">{item.conversion.letter}</span> : null}
                                </span>
                              ) : calc.isPendingFinal ? (
                                <Chip tone="warning">Chờ cuối kỳ</Chip>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {calc.finalScore === null || calc.finalScore === undefined ? (
                                <Chip tone="neutral">Đang học</Chip>
                              ) : (
                                <Chip tone={item.conversion?.isPassed ? 'success' : 'danger'}>{item.conversion?.classification || (item.conversion?.isPassed ? 'Đạt' : 'Chưa đạt')}</Chip>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Card>
              ) : (
                <EmptyState icon={Award} title="Chưa có điểm" compact />
              )}
            </div>
          ) : null
        )}
      </div>

      <Modal
        open={lockReason !== null}
        onClose={() => setLockReason(null)}
        title={`Khóa tài khoản “${targetUser.full_name}”?`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLockReason(null)}>Hủy</Button>
            <Button variant="danger" icon={Lock} loading={adminBusy} disabled={!lockReason?.trim()} onClick={handleLock}>Khóa tài khoản</Button>
          </>
        }
      >
        <Field label="Lý do" hint="Người dùng sẽ thấy lý do này khi đăng nhập.">
          {(props) => <Textarea {...props} rows={3} autoFocus value={lockReason || ''} onChange={(e) => setLockReason(e.target.value)} />}
        </Field>
      </Modal>

      <ConfirmDialog
        open={unlockOpen}
        title={`Mở khóa “${targetUser.full_name}”?`}
        body="Người dùng đăng nhập lại được ngay."
        confirmLabel="Mở khóa"
        loading={adminBusy}
        onConfirm={handleUnlock}
        onCancel={() => setUnlockOpen(false)}
      />

      <ConfirmDialog
        open={resetOpen}
        title={`Cấp mật khẩu tạm cho “${targetUser.full_name}”?`}
        body="Mật khẩu cũ hết hiệu lực; sinh viên phải đổi mật khẩu khi đăng nhập."
        confirmLabel="Cấp mật khẩu"
        loading={adminBusy}
        onConfirm={handleResetPassword}
        onCancel={() => setResetOpen(false)}
      />

      <TempPasswordDialog rows={issuedPasswords} onClose={() => setIssuedPasswords(null)} />
    </div>
  );
}
