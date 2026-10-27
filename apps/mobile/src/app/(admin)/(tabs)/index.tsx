import { useQuery } from '@tanstack/react-query';
import { usePollInterval } from '@/hooks/usePolling';
import { useRouter } from 'expo-router';
import { Activity, BookOpen, CircleCheck, CircleX, GraduationCap, HeartPulse, RefreshCw, UserCheck, Users } from 'lucide-react-native';
import { RefreshControl, ScrollView, View } from 'react-native';
import { LineChart } from '@/components/charts/Charts';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import {
  AppCard,
  AppText,
  Badge,
  Divider,
  ErrorState,
  HeroBanner,
  HeroStatusCover,
  IconButton,
  IconTile,
  OfflineBanner,
  Section,
  Skeleton,
  SkeletonDashboard,
  StatTile,
} from '@/components/ui';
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
  const healthInterval = usePollInterval(60_000);
  const health = useQuery({ queryKey: qk.health, queryFn: systemAdminService.health, refetchInterval: healthInterval });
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
          overlap={0}
          title={`Xin chào, ${firstName(user?.full_name) || 'Quản trị viên'}`}
          right={
            <>
              <ThemeToggle onDark />
              <NotificationBell onDark />
            </>
          }
        />
        <OfflineBanner />
        <View className="gap-5 pt-4">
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
                  <IconTile icon={UserCheck} tone="warning" size={40} />
                  <View className="flex-1">
                    <AppText variant="bodyStrong">Chờ duyệt giảng viên ({pending})</AppText>
                  </View>
                </AppCard>
              </View>
            ) : null}

            <View className="px-4">
              <Section title="Hoạt động học tập 14 ngày" icon={Activity} tone="primary">
                {o.events_per_day.length > 1 ? (
                  <LineChart values={o.events_per_day.map((d) => d.events)} labels={o.events_per_day.map((d) => d.date.slice(5).split('-').reverse().join('/'))} tone="primary" />
                ) : (
                  <AppText variant="body" tone="muted">
                    Chưa có dữ liệu.
                  </AppText>
                )}
              </Section>
            </View>
          </>
        ) : null}

        <View className="px-4">
          <Section title="Sức khỏe dịch vụ" icon={HeartPulse} tone="success" right={<IconButton icon={RefreshCw} label="Kiểm tra lại" onPress={() => void health.refetch()} />} flush>
          {health.isPending ? (
            <View className="p-4">
              <Skeleton height={140} radius={16} />
            </View>
          ) : (
            <View>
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
            </View>
          )}
          </Section>
        </View>
        </View>
      </ScrollView>
      <HeroStatusCover />
    </View>
  );
}
