import { useQuery } from '@tanstack/react-query';
import { usePollInterval } from '@/hooks/usePolling';
import { useRouter } from 'expo-router';
import { Activity, CalendarPlus, CalendarRange, ClipboardCheck, Library, MessagesSquare, ShieldAlert, Users, Zap, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ActivityRow, CourseSelect, RiskStudentCard } from '@/components/instructor/InstructorParts';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import {
  AppText,
  Divider,
  EmptyState,
  ErrorState,
  HeroBanner,
  HeroPill,
  HeroStatusCover,
  IconTile,
  OfflineBanner,
  PressableScale,
  Section,
  Skeleton,
  SkeletonDashboard,
  StatTile,
  Enter,
} from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { firstName, greeting } from '@/lib/format';
import { summarizeOverview } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { insightService, teachingService } from '@/services/instructor';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

function QuickAction({ icon: Icon, label, onPress, tone }: { icon: LucideIcon; label: string; onPress: () => void; tone: 'primary' | 'violet' | 'cyan' | 'success' }) {
  return (
    <PressableScale onPress={onPress} accessibilityLabel={label} className="flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-bg px-2 py-3" style={{ minWidth: '45%', minHeight: 100 }}>
      <IconTile icon={Icon} tone={tone} size={40} />
      <AppText variant="caption" tone="fg2" align="center" numberOfLines={2}>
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
  const feedInterval = usePollInterval(30_000);

  const overview = useQuery({ queryKey: qk.instructorOverview, queryFn: insightService.overview });
  const active = useMemo(() => (overview.data ?? []).filter((i) => i.course.status === 'PUBLISHED').map((i) => i.course.id), [overview.data]);
  // Hai request gộp thay cho 2 request mỗi khóa (danh sách sinh viên + bài tập của từng khóa).
  const risk = useQuery({ queryKey: qk.highRisk, queryFn: () => insightService.highRisk(3) });
  const queue = useQuery({ queryKey: qk.gradingQueue(), queryFn: () => teachingService.gradingQueue() });
  const courseId = feedCourse ?? active[0] ?? null;
  const feed = useQuery({ queryKey: qk.activity(courseId ?? ''), queryFn: () => insightService.activity(courseId as string), enabled: !!courseId, refetchInterval: feedInterval });

  const summary = useMemo(() => summarizeOverview(overview.data ?? []), [overview.data]);
  const pending = queue.data ? queue.data.totals.assignments + queue.data.totals.quizzes : null;
  const highRisk = risk.data?.students ?? [];
  const highRiskTotal = risk.data?.total ?? 0;
  const feedCourses = useMemo(() => (overview.data ?? []).map((i) => i.course), [overview.data]);

  const refresh = () => {
    void overview.refetch();
    void risk.refetch();
    void queue.refetch();
    void feed.refetch();
  };

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerClassName="pb-10" refreshControl={<RefreshControl refreshing={overview.isRefetching} onRefresh={refresh} tintColor={colors.primary} />}>
        <HeroBanner
          name={user?.full_name}
          avatarUrl={user?.avatar_url}
          overlap={0}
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
        <View className="gap-5 pt-4">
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
                <StatTile label="Bài chờ chấm" value={pending ?? '…'} icon={ClipboardCheck} tone="warning" onPress={() => router.push('/(instructor)/(tabs)/grading')} />
                <StatTile label="Tiến độ TB" value={summary.avgCompletion == null ? '—' : `${summary.avgCompletion}%`} icon={Activity} tone="success" />
              </View>
            </View>

            <View className="px-4">
              <Section
                title="Sinh viên cần chú ý"
                subtitle={highRiskTotal ? `${highRiskTotal} sinh viên nguy cơ cao — liên hệ sớm giúp các em quay lại lộ trình` : 'Mô hình AI chưa phát hiện sinh viên nguy cơ cao'}
                icon={ShieldAlert}
                tone={highRiskTotal ? 'danger' : 'success'}
                actionLabel="Xem tất cả"
                onAction={() => router.push('/(instructor)/(tabs)/analytics')}
              >
                {risk.isPending ? (
                  <Skeleton height={72} radius={16} />
                ) : highRisk.length ? (
                  highRisk.slice(0, 3).map((row) => <RiskStudentCard key={`${row.courseId}-${row.student.id}`} row={row} onPress={() => router.push(`/manage/risk/${row.courseId}/${row.student.id}`)} />)
                ) : (
                  <AppText variant="body" tone="muted">
                    Tuyệt vời! Các lớp đang theo đúng lộ trình.
                  </AppText>
                )}
              </Section>
            </View>

            <View className="px-4">
              <Enter index={1}>
<Section title="Thao tác nhanh" subtitle="Các việc giảng viên làm thường xuyên" icon={Zap} tone="violet">
                <View className="flex-row flex-wrap gap-3">
                  <QuickAction icon={ClipboardCheck} label="Chấm bài" tone="primary" onPress={() => router.push('/(instructor)/(tabs)/grading')} />
                  <QuickAction icon={CalendarPlus} label="Tạo buổi học trực tuyến" tone="cyan" onPress={() => router.push('/manage/event/new')} />
                  <QuickAction icon={CalendarRange} label="Lịch dạy" tone="violet" onPress={() => router.push('/schedule')} />
                  <QuickAction icon={MessagesSquare} label="Tin nhắn & nhóm" tone="success" onPress={() => router.push('/inbox')} />
                </View>
              </Section>
</Enter>
            </View>

            <View className="px-4">
              <Enter index={2}>
<Section title="Hoạt động gần đây" subtitle="Sinh viên học, nộp bài, làm quiz theo thời gian thực" icon={Activity} tone="info">
                <CourseSelect value={courseId} onChange={setFeedCourse} courses={feedCourses} />
                <View className="rounded-xl bg-bg px-3">
                  {feed.isPending ? (
                    <View className="py-3">
                      <Skeleton height={48} radius={12} />
                    </View>
                  ) : feed.isError && !feed.data ? (
                    <ErrorState compact message={errorMessage(feed.error)} onRetry={() => void feed.refetch()} />
                  ) : (feed.data ?? []).length === 0 ? (
                    <EmptyState compact icon={Activity} title="Chưa có hoạt động" body="Hoạt động học của sinh viên sẽ hiện ở đây theo thời gian thực." />
                  ) : (
                    (feed.data ?? []).map((item, index) => (
                      <View key={item.event_id}>
                        {index ? <Divider /> : null}
                        <ActivityRow item={item} />
                      </View>
                    ))
                  )}
                </View>
              </Section>
</Enter>
            </View>
          </>
        )}
        </View>
      </ScrollView>
      <HeroStatusCover />
    </View>
  );
}
