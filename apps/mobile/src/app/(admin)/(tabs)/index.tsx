import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Activity, BookOpen, CircleCheck, CircleX, GraduationCap, RefreshCw, UserCheck, Users } from 'lucide-react-native';
import { RefreshControl, ScrollView, View } from 'react-native';
import { LineChart } from '@/components/charts/Charts';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { AppCard, AppText, Badge, Divider, ErrorState, HeroBanner, HeroPill, IconButton, OfflineBanner, Skeleton, SkeletonDashboard, StatTile } from '@/components/ui';
import { compactNumber, countByStatus } from '@/lib/admin';
import { errorMessage } from '@/lib/api/errors';
import { firstName } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { systemAdminService, usersAdminService } from '@/services/admin';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function AdminOverviewScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuth((s) => s.user);
  const overview = useQuery({ queryKey: qk.adminOverview, queryFn: systemAdminService.overview });
  const users = useQuery({ queryKey: qk.adminUsers, queryFn: usersAdminService.list });
  const health = useQuery({ queryKey: qk.health, queryFn: systemAdminService.health, refetchInterval: 60_000 });
  const pending = countByStatus(users.data ?? []).PENDING;
  const o = overview.data;
  const totalUsers = o ? Object.values(o.users).reduce((s, n) => s + (n ?? 0), 0) : 0;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView
        contentContainerClassName="gap-5 pb-10"
        refreshControl={
          <RefreshControl
            refreshing={overview.isRefetching}
            onRefresh={() => {
              void overview.refetch();
              void users.refetch();
              void health.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <HeroBanner
          name={user?.full_name}
          avatarUrl={user?.avatar_url}
          overlap={o ? 28 : 0}
          pills={<HeroPill label="Quản trị hệ thống" />}
          title={`Xin chào, ${firstName(user?.full_name) || 'Quản trị viên'}! 👋`}
          subtitle="Theo dõi người dùng, khóa học, AI và tình trạng các dịch vụ."
          right={
            <>
              <ThemeToggle onDark />
              <NotificationBell onDark />
            </>
          }
        />
        <OfflineBanner />
        <View className="gap-5" style={{ marginTop: o ? -48 : 0 }}>
        {overview.isPending ? (
          <SkeletonDashboard />
        ) : overview.isError && !o ? (
          <ErrorState message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} retrying={overview.isRefetching} />
        ) : o ? (
          <>
            <View className="gap-3 px-4">
              <View className="flex-row gap-3">
                <StatTile label="Người dùng" value={compactNumber(totalUsers)} icon={Users} tone="info" hint={`${o.users.STUDENT ?? 0} SV · ${o.users.INSTRUCTOR ?? 0} GV`} onPress={() => router.push('/(admin)/(tabs)/users')} />
                <StatTile label="Hoạt động 7 ngày" value={compactNumber(o.active_users_7d)} icon={Activity} tone="success" hint={totalUsers ? `${Math.round((o.active_users_7d / totalUsers) * 100)}% người dùng` : undefined} />
              </View>
              <View className="flex-row gap-3">
                <StatTile label="Khóa đang mở" value={o.courses.PUBLISHED ?? 0} icon={BookOpen} tone="cyan" hint={`${o.courses.DRAFT ?? 0} nháp · ${o.courses.ARCHIVED ?? 0} lưu trữ`} onPress={() => router.push('/(admin)/(tabs)/catalog')} />
                <StatTile label="Lượt ghi danh" value={compactNumber(o.enrollments)} icon={GraduationCap} tone="violet" hint={o.avg_engagement != null ? `Gắn kết TB ${o.avg_engagement}` : undefined} />
              </View>
            </View>

            {pending > 0 ? (
              <View className="px-4">
                <AppCard className="flex-row items-center gap-3 border-warning bg-warning-soft" onPress={() => router.push('/(admin)/(tabs)/users?status=PENDING')} accessibilityRole="button">
                  <UserCheck size={22} color={colors.warning} />
                  <View className="flex-1">
                    <AppText variant="bodyStrong">Chờ duyệt giảng viên ({pending})</AppText>
                    <AppText variant="caption" tone="fg2">
                      Giảng viên mới đăng ký đang chờ cấp quyền dạy học.
                    </AppText>
                  </View>
                </AppCard>
              </View>
            ) : null}

            <AppCard className="mx-4 gap-2">
              <AppText variant="h2">Hoạt động học tập 14 ngày</AppText>
              <AppText variant="caption" tone="muted">
                Số sự kiện học (xem bài, nộp bài, làm quiz…) mỗi ngày
              </AppText>
              {o.events_per_day.length > 1 ? (
                <LineChart values={o.events_per_day.map((d) => d.events)} labels={o.events_per_day.map((d) => d.date.slice(5).split('-').reverse().join('/'))} tone="primary" />
              ) : (
                <AppText variant="body" tone="muted">
                  Chưa có dữ liệu.
                </AppText>
              )}
            </AppCard>
          </>
        ) : null}

        <View className="gap-2 px-4">
          <View className="flex-row items-center">
            <AppText variant="h2" className="flex-1">
              Sức khỏe dịch vụ
            </AppText>
            <IconButton icon={RefreshCw} label="Kiểm tra lại" onPress={() => void health.refetch()} />
          </View>
          {health.isPending ? (
            <Skeleton height={160} radius={16} />
          ) : (
            <AppCard padded={false}>
              {(health.data ?? []).map((service, i) => (
                <View key={service.key}>
                  {i ? <Divider inset={52} /> : null}
                  <View className="flex-row items-center gap-3 px-4 py-3" accessibilityLabel={`${service.name}: ${service.status}`}>
                    {service.ok ? <CircleCheck size={22} color={colors.success} /> : <CircleX size={22} color={colors.danger} />}
                    <View className="flex-1">
                      <AppText variant="bodyStrong">{service.name}</AppText>
                      {service.detail ? (
                        <AppText variant="caption" tone="muted">
                          {service.detail}
                        </AppText>
                      ) : null}
                    </View>
                    <View className="items-end gap-0.5">
                      <Badge label={service.status} tone={service.ok ? 'success' : 'danger'} />
                      {service.latencyMs != null ? (
                        <AppText variant="caption" tone="muted">
                          {service.latencyMs} ms
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                </View>
              ))}
            </AppCard>
          )}
        </View>
        </View>
      </ScrollView>
    </View>
  );
}
