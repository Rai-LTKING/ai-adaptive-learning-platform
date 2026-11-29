import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { BookOpen, Bot, CalendarClock, CheckCircle2, Clock, Compass, Flame, Sparkles, Timer, TrendingUp } from 'lucide-react-native';
import { useMemo } from 'react';
import { FlatList, RefreshControl, ScrollView, View } from 'react-native';
import { AgendaRow, eventHref } from '@/components/calendar/AgendaRow';
import { ContinueCourseCard } from '@/components/course/CourseCards';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { ActiveQuizBanner } from '@/components/student/ActiveQuizBanner';
import { HeroAction } from '@/components/student/HeroAction';
import {
  AppCard,
  AppText,
  Divider,
  EmptyState,
  ErrorState,
  Fab,
  HeroBanner,
  HeroPill,
  HeroStatusCover,
  OfflineBanner,
  PressableFade,
  ProgressRing,
  QueryView,
  Section,
  SectionHeader,
  Skeleton,
  SkeletonDashboard,
  StatTile,
  useToast,
  Enter,
} from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { firstName, formatMinutes, greeting, parseServerDate } from '@/lib/format';
import { DAILY_GOAL_MINUTES, learningStreak, minutesOn, pickHeroRecommendation } from '@/lib/learning-stats';
import { qk } from '@/lib/query-keys';
import { recommendationHref } from '@/lib/recommendations';
import { coursesService } from '@/services/courses';
import { adaptiveService, analyticsService, calendarService } from '@/services/engagement';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function StudentHome() {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const user = useAuth((state) => state.user);
  const now = new Date();

  const courses = useQuery({ queryKey: qk.myCourses, queryFn: coursesService.myCourses });
  const recs = useQuery({ queryKey: qk.recommendations(), queryFn: () => adaptiveService.recommendations() });
  const calendar = useQuery({ queryKey: qk.calendar(now.getMonth() + 1, now.getFullYear()), queryFn: () => calendarService.events(now.getMonth() + 1, now.getFullYear()) });
  const active = (courses.data ?? []).filter((e) => e.status === 'ACTIVE');
  // Một request cộng sẵn phút học mọi khóa (trước đây gọi chi tiết phân tích của từng khóa).
  const myDaily = useQuery({ queryKey: qk.myDaily, queryFn: () => analyticsService.myDaily(14), retry: false });

  const daily = myDaily.data ?? [];
  const streak = learningStreak(daily);
  const today = minutesOn(daily);
  const hero = pickHeroRecommendation(recs.data ?? []);
  const upcoming = useMemo(
    () => (calendar.data ?? []).filter((e) => (parseServerDate(e.end_time)?.getTime() ?? 0) >= Date.now()).slice(0, 4),
    [calendar.data],
  );

  const skip = useMutation({
    mutationFn: adaptiveService.skip,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recommendations'] }),
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const refreshing = courses.isRefetching || recs.isRefetching;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: qk.myCourses });
    void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
    void queryClient.invalidateQueries({ queryKey: ['calendar'] });
    void queryClient.invalidateQueries({ queryKey: qk.analyticsMe });
  };

  const enrolled = courses.data ?? [];
  const completedCount = enrolled.filter((e) => e.status === 'COMPLETED' || e.progress_percentage >= 100).length;
  const avgProgress = enrolled.length ? Math.round(enrolled.reduce((sum, e) => sum + e.progress_percentage, 0) / enrolled.length) : 0;
  const ready = !!courses.data && enrolled.length > 0;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerClassName="pb-28" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
        <HeroBanner
          name={user?.full_name}
          avatarUrl={user?.avatar_url}
          overlap={0}
          pills={
            <>
              <HeroPill label="Cổng sinh viên" />
              {user?.student_code ? <HeroPill mono label={`MSSV: ${user.student_code}`} /> : null}
            </>
          }
          title={`Xin chào, ${firstName(user?.full_name)}! 👋`}
          subtitle={`${greeting(now)} • Chúc bạn một ngày học tập hiệu quả!`}
          right={
            <>
              <ThemeToggle onDark />
              <NotificationBell onDark />
            </>
          }
        />
        <OfflineBanner />
        <View className="gap-5 px-4 pt-4">
          {courses.isPending ? (
            <View className="-mx-4">
              <SkeletonDashboard />
            </View>
          ) : courses.isError && !courses.data ? (
            <ErrorState message={errorMessage(courses.error)} onRetry={() => void courses.refetch()} retrying={courses.isRefetching} />
          ) : !ready ? (
            <AppCard>
              <EmptyState icon={Compass} title="Bắt đầu hành trình học" body="Bạn chưa ghi danh khóa học nào. Khám phá danh mục và chọn môn phù hợp." actionLabel="Khám phá khóa học" onAction={() => router.push('/(student)/(tabs)/courses?view=explore')} compact />
            </AppCard>
          ) : (
            <>
              <View className="gap-3">
                <View className="flex-row gap-3">
                  <StatTile label="Khóa đã đăng ký" value={enrolled.length} icon={BookOpen} tone="info" onPress={() => router.push('/(student)/(tabs)/courses')} />
                  <StatTile label="Đang học" value={enrolled.length - completedCount} icon={Clock} tone="warning" />
                </View>
                <View className="flex-row gap-3">
                  <StatTile label="Hoàn thành" value={completedCount} icon={CheckCircle2} tone="success" />
                  <StatTile label="Tiến độ TB" value={`${avgProgress}%`} icon={TrendingUp} tone="primary" onPress={() => router.push('/learning-analytics')} />
                </View>
              </View>

              <ActiveQuizBanner />

              <Enter index={1}>
<Section title="Việc nên làm tiếp" subtitle="Lộ trình gợi ý bởi trợ lý học tập AI" icon={Sparkles} tone="violet">
                {recs.isPending ? (
                  <Skeleton height={180} radius={20} />
                ) : recs.isError ? (
                  <AppText variant="body" tone="muted">
                    Chưa tải được gợi ý từ trợ lý AI. Kéo xuống để thử lại.
                  </AppText>
                ) : hero ? (
                  <HeroAction
                    item={hero}
                    skipping={skip.isPending}
                    onSkip={() => skip.mutate(hero.id)}
                    onStart={() => {
                      void adaptiveService.accept(hero.id).catch(() => undefined);
                      const href = recommendationHref(hero);
                      if (href) router.push(href as never);
                    }}
                  />
                ) : (
                  <View className="flex-row items-center gap-3">
                    <CheckCircle2 size={20} color={colors.success} />
                    <AppText variant="body" tone="fg2" className="flex-1">
                      Bạn đã hoàn thành mọi việc ưu tiên. Tuyệt vời!
                    </AppText>
                  </View>
                )}
                {(recs.data ?? [])
                  .filter((r) => r.id !== hero?.id)
                  .slice(0, 2)
                  .map((item) => (
                                        <PressableFade
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={item.reasoning}
                      onPress={() => recommendationHref(item) && router.push(recommendationHref(item) as never)}
                      className="gap-0.5 rounded-xl border border-border bg-bg px-3 py-2.5"
                    >
                      <AppText variant="label" tone="primary" numberOfLines={1}>
                        {item.course_title}
                      </AppText>
                      <AppText variant="body" numberOfLines={2}>
                        {item.reasoning}
                      </AppText>
                    </PressableFade>
                  ))}
              </Section>
</Enter>

              <Enter index={2}>
<Section title="Thói quen học tập" subtitle="Chuỗi ngày học và thời gian hôm nay" icon={Flame} tone="warning">
                <View className="flex-row gap-3">
                  <View className="flex-1 flex-row items-center gap-3 rounded-xl bg-accent-soft p-3" accessibilityLabel={`Chuỗi ${streak} ngày học liên tục`}>
                    <Flame size={22} color={colors.accent} />
                    <View className="flex-1">
                      <AppText variant="h1" tone="accent" numberOfLines={1}>
                        {streak}
                      </AppText>
                      <AppText variant="caption" tone="fg2" numberOfLines={1}>
                        ngày liên tục
                      </AppText>
                    </View>
                  </View>
                  <View className="flex-1 flex-row items-center gap-3 rounded-xl bg-success-soft p-3" accessibilityLabel={`Hôm nay học ${today} phút trên mục tiêu ${DAILY_GOAL_MINUTES} phút`}>
                    <ProgressRing value={(today / DAILY_GOAL_MINUTES) * 100} size={46} stroke={5} label={`${Math.min(99, Math.round((today / DAILY_GOAL_MINUTES) * 100))}`} tone="success" />
                    <View className="flex-1">
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {formatMinutes(today)}
                      </AppText>
                      <AppText variant="caption" tone="fg2" numberOfLines={1}>
                        Mục tiêu {DAILY_GOAL_MINUTES} phút
                      </AppText>
                    </View>
                  </View>
                </View>
              </Section>
</Enter>

              {active.length > 0 ? (
                <View className="-mx-4 gap-3">
                  <SectionHeader title="Khóa học đang theo học" subtitle="Tiếp tục từ bài bạn đang học dở" actionLabel="Xem tất cả" onAction={() => router.push('/(student)/(tabs)/courses')} />
                  <FlatList
                    horizontal
                    data={active}
                    keyExtractor={(item) => item.id}
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 4 }}
                    renderItem={({ item }) => <ContinueCourseCard course={item.course} progress={item.progress_percentage} onPress={() => router.push(`/course/${item.course_id}`)} />}
                  />
                </View>
              ) : null}

              <Enter index={3}>
<Section title="Lịch sắp tới" subtitle="Hạn nộp, bài kiểm tra và buổi học trực tuyến" icon={CalendarClock} tone="info" actionLabel="Mở lịch" onAction={() => router.push('/(student)/(tabs)/calendar')} flush>
                <QueryView
                  query={calendar}
                  compact
                  skeleton={
                    <View className="p-4">
                      <Skeleton height={64} radius={12} />
                    </View>
                  }
                  isEmpty={() => upcoming.length === 0}
                  empty={{ icon: Timer, title: 'Không có lịch sắp tới', body: 'Hạn nộp và buổi học trực tuyến sẽ hiện ở đây.', compact: true }}
                >
                  {() =>
                    upcoming.map((event, index) => (
                      <View key={event.id}>
                        {index ? <Divider inset={76} /> : null}
                        <AgendaRow event={event} variant="row" onPress={() => router.push(eventHref(event) as never)} />
                      </View>
                    ))
                  }
                </QueryView>
              </Section>
</Enter>
            </>
          )}
        </View>
      </ScrollView>
      <HeroStatusCover />
      <Fab icon={Bot} label="Mở trợ lý học tập AI" onPress={() => router.push('/tutor')} />
    </View>
  );
}
