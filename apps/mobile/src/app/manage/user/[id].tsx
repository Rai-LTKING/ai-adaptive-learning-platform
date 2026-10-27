import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { KeyRound, Lock, LockOpen, ShieldCheck, ShieldX, Trash2, UserX } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { AppButton, AppCard, AppInput, AppText, Avatar, Badge, BottomSheet, ConfirmSheet, Divider, KeyValue, ListItem, QueryView, Screen, useToast } from '@/components/ui';
import { canModerate, USER_STATUS_META, userStatus, validateLockReason } from '@/lib/admin';
import { errorMessage } from '@/lib/api/errors';
import { formatDate, relativeTime } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { ROLE_LABEL } from '@/lib/roles';
import { TempPasswordCard } from '@/components/admin/TempPasswordCard';
import { usersAdminService } from '@/services/admin';
import { useAuth } from '@/stores/auth';
import type { IssuedPassword } from '@/types/admin';

type Confirm = 'reset' | 'delete' | 'reject' | null;

/** Hồ sơ người dùng & thao tác quản trị: duyệt GV, khóa (bắt buộc lý do), mở khóa, đặt lại mật khẩu SV, xóa (gõ lại tên). */
export default function AdminUserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const adminId = useAuth((s) => s.user?.id);
  const query = useQuery({ queryKey: qk.adminUsers, queryFn: usersAdminService.list });
  const user = query.data?.find((u) => u.id === id);
  const [lockOpen, setLockOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [issued, setIssued] = useState<IssuedPassword | null>(null);

  const run = useMutation({
    mutationFn: async (action: 'lock' | 'unlock' | 'approve' | 'reject' | 'reset' | 'delete') => {
      if (action === 'lock') return usersAdminService.lock(id, reason);
      if (action === 'unlock') return usersAdminService.unlock(id);
      if (action === 'approve') return usersAdminService.approve(id);
      if (action === 'reject') return usersAdminService.reject(id);
      if (action === 'reset') return usersAdminService.resetStudentPassword(id);
      return usersAdminService.remove(id);
    },
    onSuccess: (result, action) => {
      haptics.success();
      if (action === 'reset' && typeof result === 'string' && user) setIssued({ student_code: user.student_code, full_name: user.full_name, temporaryPassword: result });
      const messages = { lock: 'Đã khóa tài khoản', unlock: 'Đã mở khóa tài khoản', approve: 'Đã duyệt giảng viên', reject: 'Đã từ chối hồ sơ giảng viên', delete: 'Đã xóa tài khoản', reset: 'Đã cấp mật khẩu tạm mới' };
      toast(messages[action], 'success');
      setLockOpen(false);
      setConfirm(null);
      void queryClient.invalidateQueries({ queryKey: qk.adminUsers });
      void queryClient.invalidateQueries({ queryKey: qk.adminOverview });
      if (action === 'delete') router.back();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const lockError = touched ? validateLockReason(reason) : null;

  return (
    <Screen back title="Chi tiết người dùng" onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <QueryView query={query} isEmpty={(list) => !list.some((u) => u.id === id)} empty={{ icon: UserX, title: 'Không tìm thấy người dùng', body: 'Tài khoản có thể đã bị xóa.', actionLabel: 'Quay lại', onAction: () => router.back() }}>
        {() => {
          if (!user) return null;
          const status = userStatus(user);
          const self = !canModerate(user, adminId);
          return (
            <View className="gap-4 px-4 pt-2">
              <View className="items-center gap-2">
                <Avatar name={user.full_name} uri={user.avatar_url} size={80} />
                <AppText variant="h1" align="center">
                  {user.full_name}
                </AppText>
                <View className="flex-row flex-wrap justify-center gap-2">
                  <Badge label={ROLE_LABEL[user.role]} tone="primary" />
                  <Badge label={USER_STATUS_META[status].label} tone={USER_STATUS_META[status].tone} />
                  {user.must_change_password ? <Badge label="Phải đổi mật khẩu" tone="warning" /> : null}
                </View>
              </View>

              {issued ? <TempPasswordCard rows={[issued]} /> : null}

              {user.is_locked && user.lock_reason ? (
                <AppCard className="gap-1 border-danger bg-danger-soft">
                  <AppText variant="label" tone="danger">
                    LÝ DO KHÓA
                  </AppText>
                  <AppText variant="body">{user.lock_reason}</AppText>
                </AppCard>
              ) : null}

              <AppCard>
                <KeyValue label="Email" value={user.email ?? '—'} />
                {user.student_code ? <KeyValue label="Mã sinh viên" value={user.student_code} /> : null}
                {user.instructor_code ? <KeyValue label="Mã giảng viên" value={user.instructor_code} /> : null}
                {user.department ? <KeyValue label="Khoa" value={user.department} /> : null}
                {user.academic_title ? <KeyValue label="Học vị" value={user.academic_title} /> : null}
                {user.specialization ? <KeyValue label="Chuyên môn" value={user.specialization} /> : null}
                <KeyValue label="Tạo lúc" value={formatDate(user.created_at)} />
                <KeyValue label="Đăng nhập gần nhất" value={user.last_login_at ? relativeTime(user.last_login_at) : 'Chưa đăng nhập'} />
                {user._count ? <KeyValue label={user.role === 'INSTRUCTOR' ? 'Khóa phụ trách' : 'Khóa đã ghi danh'} value={String(user.role === 'INSTRUCTOR' ? user._count.instructed_courses : user._count.enrollments)} /> : null}
              </AppCard>

              {status === 'PENDING' || status === 'REJECTED' ? (
                <View className="gap-2">
                  <AppText variant="h2">Duyệt giảng viên</AppText>
                  <AppButton label="Phê duyệt quyền giảng dạy" icon={ShieldCheck} loading={run.isPending && run.variables === 'approve'} onPress={() => run.mutate('approve')} />
                  {status === 'PENDING' ? <AppButton label="Từ chối hồ sơ" icon={ShieldX} variant="secondary" onPress={() => setConfirm('reject')} /> : null}
                </View>
              ) : null}

              {self ? (
                <AppText variant="caption" tone="muted" align="center">
                  Đây là tài khoản của bạn — không thể tự khóa hoặc xóa.
                </AppText>
              ) : (
                <AppCard padded={false}>
                  {user.is_locked ? (
                    <ListItem icon={LockOpen} iconTone="success" title={run.isPending && run.variables === 'unlock' ? 'Đang mở khóa…' : 'Mở khóa tài khoản'} onPress={() => run.mutate('unlock')} />
                  ) : (
                    <ListItem icon={Lock} iconTone="warning" title="Khóa tài khoản" subtitle="Bắt buộc nhập lý do" onPress={() => { setReason(''); setTouched(false); setLockOpen(true); }} />
                  )}
                  {user.role === 'STUDENT' ? (
                    <>
                      <Divider inset={68} />
                      <ListItem icon={KeyRound} title="Cấp mật khẩu tạm mới" onPress={() => setConfirm('reset')} />
                    </>
                  ) : null}
                  <Divider inset={68} />
                  <ListItem icon={Trash2} iconTone="danger" title="Xóa tài khoản" destructive onPress={() => setConfirm('delete')} />
                </AppCard>
              )}
            </View>
          );
        }}
      </QueryView>

      <BottomSheet
        visible={lockOpen}
        onClose={() => setLockOpen(false)}
        title="Khóa tài khoản"
        subtitle="Người dùng bị đăng xuất ngay và thấy lý do khi mở app"
        footer={
          <AppButton
            label="Khóa tài khoản"
            icon={Lock}
            variant="danger"
            size="lg"
            fullWidth
            loading={run.isPending && run.variables === 'lock'}
            onPress={() => {
              setTouched(true);
              if (!validateLockReason(reason)) run.mutate('lock');
            }}
          />
        }
      >
        <AppInput label="Lý do khóa" value={reason} onChangeText={setReason} onBlur={() => setTouched(true)} multiline textAlignVertical="top" placeholder="VD: Vi phạm quy chế thi giữa kỳ" error={lockError} maxLength={500} />
      </BottomSheet>

      <ConfirmSheet
        visible={confirm === 'reset'}
        title="Cấp mật khẩu tạm mới?"
        message="Mật khẩu cũ hết hiệu lực. Sinh viên phải đổi mật khẩu khi đăng nhập."
        confirmLabel="Cấp mật khẩu"
        loading={run.isPending && run.variables === 'reset'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run.mutate('reset')}
      />
      <ConfirmSheet
        visible={confirm === 'reject'}
        title="Từ chối hồ sơ giảng viên?"
        message={`${user?.full_name ?? ''} sẽ không được cấp quyền giảng dạy. Bạn vẫn có thể phê duyệt lại sau.`}
        confirmLabel="Từ chối"
        tone="danger"
        loading={run.isPending && run.variables === 'reject'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run.mutate('reject')}
      />
      <ConfirmSheet
        visible={confirm === 'delete'}
        title={`Xóa tài khoản “${user?.full_name ?? ''}”?`}
        message="Tài khoản bị ẩn và không đăng nhập được; điểm và bài nộp vẫn được giữ. Gõ MSSV hoặc email để xác nhận."
        typeToConfirm={user?.student_code || user?.email || user?.full_name || ''}
        confirmLabel="Xóa tài khoản"
        tone="danger"
        loading={run.isPending && run.variables === 'delete'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run.mutate('delete')}
      />
    </Screen>
  );
}
