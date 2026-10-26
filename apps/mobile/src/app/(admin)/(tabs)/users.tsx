import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Users } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { AppText, Avatar, Badge, Chip, ChipRow, EmptyState, PressableScale, QueryView, Screen, SearchBar, useDebounced } from '@/components/ui';
import { countByStatus, filterUsers, USER_STATUS_META, userStatus, type UserStatus } from '@/lib/admin';
import { relativeTime } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { ROLE_LABEL } from '@/lib/roles';
import { usersAdminService } from '@/services/admin';
import { useTheme } from '@/theme/ThemeProvider';
import type { Role } from '@/types/auth';

/** Danh sách người dùng: tìm theo tên/email/mã, lọc vai trò & trạng thái (gồm "Chờ duyệt"). */
export default function AdminUsersScreen() {
  const params = useLocalSearchParams<{ status?: UserStatus }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | 'ALL'>('ALL');
  const [status, setStatus] = useState<UserStatus | 'ALL'>(params.status ?? 'ALL');
  const search = useDebounced(q, 250);
  const query = useQuery({ queryKey: qk.adminUsers, queryFn: usersAdminService.list });

  useEffect(() => {
    if (params.status) setStatus(params.status);
  }, [params.status]);

  const list = useMemo(() => filterUsers(query.data ?? [], { q: search, role, status }), [query.data, search, role, status]);
  const counts = countByStatus(query.data ?? []);

  return (
    <Screen title="Người dùng" large scroll={false}>
      <View className="gap-3 px-4 pb-3">
        <SearchBar value={q} onChangeText={setQ} placeholder="Tên, email, MSSV hoặc mã GV" label="Tìm người dùng" />
        <ChipRow>
          <Chip label="Mọi vai trò" selected={role === 'ALL'} onPress={() => setRole('ALL')} />
          {(['STUDENT', 'INSTRUCTOR', 'ADMIN'] as Role[]).map((r) => (
            <Chip key={r} label={ROLE_LABEL[r]} selected={role === r} onPress={() => setRole(r)} />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip label="Mọi trạng thái" selected={status === 'ALL'} onPress={() => setStatus('ALL')} />
          {(Object.keys(USER_STATUS_META) as UserStatus[]).map((s) => (
            <Chip key={s} label={USER_STATUS_META[s].label} selected={status === s} onPress={() => setStatus(s)} count={counts[s]} />
          ))}
        </ChipRow>
      </View>
      <QueryView query={query} empty={{ icon: Users, title: 'Chưa có người dùng', body: 'Tạo tài khoản hoặc nhập danh sách sinh viên trên bản web.' }}>
        {() => (
          <FlatList
            data={list}
            keyExtractor={(u) => u.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
            refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.primary} />}
            ListHeaderComponent={
              <AppText variant="caption" tone="muted">
                {list.length} người dùng
              </AppText>
            }
            ListEmptyComponent={<EmptyState compact icon={Users} title="Không có người dùng phù hợp" body="Thử bỏ bớt bộ lọc hoặc từ khóa khác." />}
            renderItem={({ item }) => {
              const s = userStatus(item);
              return (
                <PressableScale onPress={() => router.push(`/manage/user/${item.id}`)} accessibilityLabel={`${item.full_name}, ${ROLE_LABEL[item.role]}, ${USER_STATUS_META[s].label}`} className="flex-row items-center gap-3 rounded-card border border-border bg-surface p-3">
                  <Avatar name={item.full_name} uri={item.avatar_url} size={44} />
                  <View className="flex-1 gap-1">
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {item.full_name}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {[item.student_code ?? item.instructor_code, item.email].filter(Boolean).join(' · ') || 'Chưa có email'}
                    </AppText>
                    <View className="flex-row flex-wrap gap-1.5">
                      <Badge label={ROLE_LABEL[item.role]} tone="primary" />
                      {s !== 'ACTIVE' ? <Badge label={USER_STATUS_META[s].label} tone={USER_STATUS_META[s].tone} /> : null}
                    </View>
                  </View>
                  <AppText variant="caption" tone="muted">
                    {item.last_login_at ? relativeTime(item.last_login_at) : 'Chưa đăng nhập'}
                  </AppText>
                </PressableScale>
              );
            }}
          />
        )}
      </QueryView>
    </Screen>
  );
}
