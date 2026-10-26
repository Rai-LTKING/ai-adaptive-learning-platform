import { useQueries, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Activity, CalendarPlus, CalendarRange, ClipboardCheck, Library, MessagesSquare, ShieldAlert, Users, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ActivityRow, CourseChips, RiskStudentCard } from '@/components/instructor/InstructorParts';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { AppCard, AppText, EmptyState, ErrorState, HeroBanner, HeroPill, OfflineBanner, PressableScale, SectionHeader, Skeleton, SkeletonDashboard, StatTile } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { firstName, greeting } from '@/lib/format';
import { gradingQueue, sortByRisk, summarizeOverview } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { insightService, teachingService } from '@/services/instructor';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

function QuickAction({ icon: Icon, label, onPress, tone }: { icon: LucideIcon; label: string; onPress: () => void; tone: 'primary' | 'violet' | 'cyan' | 'success' }) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} accessibilityLabel={label} className="flex-1 items-center gap-2 rounded-card border border-border bg-surface px-2 py-3" style={{ minWidth: '45%' }}>
      <Icon size={22} color={colors[tone]} />
      <AppText variant="caption" tone="fg2" align="center">
        {label}
      </AppText>
    </PressableScale>
  );
}

export default function InstructorOverview() {
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuth((s) => s.user);
  const [feedCourse, setFeedCourse] = useState<string | null>(null);

  const overview = useQuery({ queryKey: qk.instructorOverview, queryFn: insightService.overview });
  const active = useMemo(() => (overview.data ?? []).filter((i) => i.course.status === 'PUBLISHED').map((i) => i.course.id), [overview.data]);
  const risk = useQueries({ queries: active.map((id) => ({ queryKey: qk.riskStudents(id), queryFn: () => insightService.students(id) })) });
  const work = useQueries({ queries: active.map((id) => ({ queryKey: qk.teachingAssignments(id), queryFn: () => teachingService.assignments(id) })) });
  const courseId = feedCourse ?? active[0] ?? null;
  const feed = useQuery({ queryKey: qk.activity(courseId ?? ''), queryFn: () => insightService.activity(courseId as string), enabled: !!courseId, refetchInterval: 30_000 });

  const summary = summarizeOverview(overview.data ?? []);
  const pending = gradingQueue(work.flatMap((q) => q.data ?? [])).reduce((sum, item) => sum + item.pending, 0);
  const highRisk = sortByRisk(risk.flatMap((q, i) => (q.data ?? []).map((row) => ({ ...row, courseId: active[i] })))).filter((r) => r.metrics?.risk_level === 'HIGH');

  const refresh = () => {
    void overview.refetch();
    risk.forEach((q) => void q.refetch());
    work.forEach((q) => void q.refetch());
    void feed.refetch();
  };

  const ready = (overview.data ?? []).length > 0;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerClassName="pb-10" refreshControl={<RefreshControl refreshing={overview.isRefetching} onRefresh={refresh} tintColor={colors.primary} />}>
        <HeroBanner
          name={user?.full_name}
          avatarUrl={user?.avatar_url}
          overlap={ready ? 28 : 0}
          pills={
            <>
              <HeroPill label="Cổng giảng viên" />
              {user?.instructor_code ? <HeroPill mono label={`Mã GV: ${user.instructor_code}`} /> : null}
            </>
          }
          title={`Xin chào, ${user?.academic_title ? `${user.academic_title} ` : ''}${firstName(user?.full_name)}! 👋`}
          subtitle={`${greeting()} • Theo dõi lớp học, chấm bài và hỗ trợ sinh viên kịp thời.`}
          right={
            <>
              <ThemeToggle onDark />
              <NotificationBell onDark />
            </>
          }
        />
        <OfflineBanner />
        <View className="gap-6" style={{ marginTop: ready ? -28 : 16 }}>
        {overview.isPending ? (
          <SkeletonDashboard />
        ) : overview.isError && !overview.data ? (
          <ErrorState message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} retrying={overview.isRefetching} />
        ) : (overview.data ?? []).length === 0 ? (
          <EmptyState icon={Library} title="Chưa có khóa học" body="Tạo khóa học trên bản web, sau đó quản lý và chấm bài ngay trên điện thoại." />
        ) : (
          <>
            <View className="gap-3 px-4">
              <View className="flex-row gap-3">
                <StatTile label="Khóa đang mở" value={summary.activeCourses} icon={Library} onPress={() => router.push('/(instructor)/(tabs)/courses')} />
                <StatTile label="Sinh viên" value={summary.students} icon={Users} tone="info" />
              </View>
              <View className="flex-row gap-3">
                <StatTile label="Bài chờ chấm" value={work.some((q) => q.isPending) ? '…' : pending} icon={ClipboardCheck} tone="warning" onPress={() => router.push('/(instructor)/(tabs)/grading')} />
                <StatTile label="Tiến độ TB" value={summary.avgCompletion == null ? '—' : `${summary.avgCompletion}%`} icon={Activity} tone="success" />
              </View>
            </View>

            {highRisk.length ? (
              <View className="gap-3 px-4">
                <AppCard className="flex-row items-center gap-3 border-danger bg-danger-soft" onPress={() => router.push('/(instructor)/(tabs)/analytics')} accessibilityRole="alert">
                  <ShieldAlert size={22} color={colors.danger} />
                  <View className="flex-1">
                    <AppText variant="bodyStrong" tone="danger">
                      {highRisk.length} sinh viên nguy cơ cao
                    </AppText>
                    <AppText variant="caption" tone="fg2">
                      Liên hệ sớm giúp các em quay lại đúng lộ trình.
                    </AppText>
                  </View>
                </AppCard>
                {highRisk.slice(0, 3).map((row) => (
                  <RiskStudentCard key={`${row.courseId}-${row.student.id}`} row={row} onPress={() => router.push(`/manage/risk/${row.courseId}/${row.student.id}`)} />
                ))}
              </View>
            ) : risk.some((q) => q.isPending) ? (
              <View className="px-4">
                <Skeleton height={72} radius={16} />
              </View>
            ) : null}

            <View className="gap-3 px-4">
              <AppText variant="h2" accessibilityRole="header">
                Thao tác nhanh
              </AppText>
              <View className="flex-row flex-wrap gap-3">
                <QuickAction icon={ClipboardCheck} label="Chấm bài" tone="primary" onPress={() => router.push('/(instructor)/(tabs)/grading')} />
                <QuickAction icon={CalendarPlus} label="Tạo buổi học trực tuyến" tone="cyan" onPress={() => router.push('/manage/event/new')} />
                <QuickAction icon={CalendarRange} label="Lịch dạy" tone="violet" onPress={() => router.push('/schedule')} />
                <QuickAction icon={MessagesSquare} label="Tin nhắn & nhóm" tone="success" onPress={() => router.push('/inbox')} />
              </View>
            </View>

            <View className="gap-3">
              <SectionHeader title="Hoạt động gần đây" />
              <View className="px-4">
                <CourseChips value={courseId} onChange={setFeedCourse} />
              </View>
              <View className="mx-4 rounded-card border border-border bg-surface px-3">
                {feed.isPending ? (
                  <View className="py-3">
                    <Skeleton height={48} radius={12} />
                  </View>
                ) : feed.isError && !feed.data ? (
                  <ErrorState compact message={errorMessage(feed.error)} onRetry={() => void feed.refetch()} />
                ) : (feed.data ?? []).length === 0 ? (
                  <EmptyState compact icon={Activity} title="Chưa có hoạt động" body="Hoạt động học của sinh viên sẽ hiện ở đây theo thời gian thực." />
                ) : (
                  (feed.data ?? []).map((item) => <ActivityRow key={item.event_id} item={item} />)
                )}
              </View>
            </View>
          </>
        )}
        </View>
      </ScrollView>
    </View>
  );
}
