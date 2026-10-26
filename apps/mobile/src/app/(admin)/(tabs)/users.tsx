import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, GraduationCap, ShieldCheck, Upload, UserCheck, UserPlus, Users } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { CreateStudentSheet, CreateUserSheet, ImportStudentsSheet } from '@/components/admin/AdminSheets';
import { AppButton, AppText, Avatar, Badge, EmptyState, ErrorState, PageIntro, Screen, SearchBar, Select, SkeletonList, StatTile, useDebounced } from '@/components/ui';
import { countByStatus, filterUsers, USER_STATUS_META, userStatus, type UserStatus } from '@/lib/admin';
import { errorMessage } from '@/lib/api/errors';
import { relativeTime } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { ROLE_LABEL } from '@/lib/roles';
import { usersAdminService } from '@/services/admin';
import { useTheme } from '@/theme/ThemeProvider';
import type { AdminUser } from '@/types/admin';
import type { Role } from '@/types/auth';

const ROLE_TONE: Record<Role, 'info' | 'success' | 'violet'> = { STUDENT: 'info', INSTRUCTOR: 'success', ADMIN: 'violet' };

/** Quản trị người dùng như trang Admin web: đầu trang + nút thao tác, KPI, rồi bảng (khung) có thanh tìm kiếm & lọc. */
export default function AdminUsersScreen() {
  const params = useLocalSearchParams<{ status?: UserStatus }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | 'ALL'>('ALL');
  const [status, setStatus] = useState<UserStatus | 'ALL'>(params.status ?? 'ALL');
  const [sheet, setSheet] = useState<'student' | 'user' | 'import' | null>(null);
  const search = useDebounced(q, 250);
  const query = useQuery({ queryKey: qk.adminUsers, queryFn: usersAdminService.list });

  useEffect(() => {
    if (params.status) setStatus(params.status);
  }, [params.status]);

  const all = query.data ?? [];
  const list = useMemo(() => filterUsers(all, { q: search, role, status }), [all, search, role, status]);
  const counts = countByStatus(all);
  const students = all.filter((u) => u.role === 'STUDENT').length;
  const instructors = all.filter((u) => u.role === 'INSTRUCTOR').length;

  const header = (
    <View className="gap-4">
      <PageIntro
        badge="Admin Management Console"
        badgeIcon={ShieldCheck}
        title="Quản trị người dùng"
        subtitle="Quản lý sinh viên theo mã số, import danh sách, phê duyệt giảng viên và kiểm soát bảo mật."
        actions={
          <>
            <AppButton label="Thêm SV" icon={GraduationCap} size="sm" variant="soft" onPress={() => setSheet('student')} />
            <AppButton label="Import" icon={Upload} size="sm" variant="soft" onPress={() => setSheet('import')} />
            <AppButton label="Tạo tài khoản" icon={UserPlus} size="sm" onPress={() => setSheet('user')} />
          </>
        }
      />
      <View className="gap-3 px-4">
        <View className="flex-row gap-3">
          <StatTile label="Tất cả tài khoản" value={all.length} icon={Users} tone="primary" onPress={() => { setRole('ALL'); setStatus('ALL'); }} />
          <StatTile label="Học viên" value={students} icon={GraduationCap} tone="info" onPress={() => setRole('STUDENT')} />
        </View>
        <View className="flex-row gap-3">
          <StatTile label="Giảng viên" value={instructors} icon={UserCheck} tone="success" onPress={() => setRole('INSTRUCTOR')} />
          <StatTile label="Chờ phê duyệt" value={counts.PENDING} icon={ShieldCheck} tone="warning" onPress={() => setStatus('PENDING')} />
        </View>
      </View>
      {/* Đầu "bảng": thanh tìm kiếm & bộ lọc nằm trong khung như web. */}
      <View className="mx-4 gap-3 rounded-t-3xl border-x border-t border-border bg-surface px-4 pb-3 pt-4">
        <SearchBar value={q} onChangeText={setQ} placeholder="Tên, email, MSSV hoặc mã GV" label="Tìm người dùng" />
        <View className="flex-row gap-2">
          <Select
            className="flex-1"
            label="Vai trò"
            value={role}
            onChange={setRole}
            options={[{ value: 'ALL' as const, label: 'Mọi vai trò', count: all.length }, ...(['STUDENT', 'INSTRUCTOR', 'ADMIN'] as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r], count: all.filter((u) => u.role === r).length }))]}
          />
          <Select
            className="flex-1"
            label="Trạng thái"
            value={status}
            onChange={setStatus}
            options={[{ value: 'ALL' as const, label: 'Mọi trạng thái', count: all.length }, ...(Object.keys(USER_STATUS_META) as UserStatus[]).map((s) => ({ value: s, label: USER_STATUS_META[s].label, count: counts[s] }))]}
          />
        </View>
        <AppText variant="label" tone="muted">
          {list.length} người dùng
        </AppText>
      </View>
      <View className="mx-4 -mt-4 h-px bg-border" />
    </View>
  );

  const renderRow = ({ item, index }: { item: AdminUser; index: number }) => {
    const s = userStatus(item);
    const last = index === list.length - 1;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.full_name}, ${ROLE_LABEL[item.role]}, ${USER_STATUS_META[s].label}`}
        onPress={() => router.push(`/manage/user/${item.id}`)}
        className={`mx-4 flex-row items-center gap-3 border-x border-border bg-surface px-4 py-3 active:bg-bg ${index ? 'border-t' : ''} ${last ? 'rounded-b-3xl border-b' : ''}`}
      >
        <Avatar name={item.full_name} uri={item.avatar_url} size={42} rounded={14} />
        <View className="flex-1 gap-1">
          <AppText variant="bodyStrong" numberOfLines={1}>
            {item.full_name}
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {[item.student_code ?? item.instructor_code, item.email].filter(Boolean).join(' · ') || 'Chưa có email'}
          </AppText>
          <View className="flex-row flex-wrap items-center gap-1.5">
            <Badge label={ROLE_LABEL[item.role]} tone={ROLE_TONE[item.role]} />
            {s !== 'ACTIVE' ? <Badge label={USER_STATUS_META[s].label} tone={USER_STATUS_META[s].tone} /> : null}
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {item.last_login_at ? `· ${relativeTime(item.last_login_at)}` : '· Chưa đăng nhập'}
            </AppText>
          </View>
        </View>
        <ChevronRight size={18} color={colors.muted} />
      </Pressable>
    );
  };

  return (
    <Screen title="Người dùng" large scroll={false}>
      {query.isPending ? (
        <View className="px-4">
          <SkeletonList count={6} />
        </View>
      ) : query.isError && !query.data ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(u) => u.id}
          ListHeaderComponent={header}
          renderItem={renderRow}
          contentContainerStyle={{ paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.primary} />}
          ListEmptyComponent={
            <View className="mx-4 rounded-b-3xl border-x border-b border-border bg-surface">
              <EmptyState compact icon={Users} title={all.length ? 'Không có người dùng phù hợp' : 'Chưa có người dùng'} body={all.length ? 'Thử bỏ bớt bộ lọc hoặc từ khóa khác.' : 'Thêm sinh viên hoặc tạo tài khoản bằng các nút phía trên.'} />
            </View>
          }
        />
      )}
      <CreateStudentSheet visible={sheet === 'student'} onClose={() => setSheet(null)} />
      <CreateUserSheet visible={sheet === 'user'} onClose={() => setSheet(null)} />
      <ImportStudentsSheet visible={sheet === 'import'} onClose={() => setSheet(null)} />
    </Screen>
  );
}
