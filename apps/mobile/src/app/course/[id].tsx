import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BookOpen, CalendarDays, CalendarX2, ClipboardList, FileText, GraduationCap, Info, Layers, PlayCircle, Sparkles, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgendaRow, eventHref } from '@/components/calendar/AgendaRow';
import { AssignmentRow } from '@/components/course/AssignmentRow';
import { CourseCover } from '@/components/course/CourseCards';
import { Curriculum } from '@/components/course/Curriculum';
import { CourseAnalyticsTab, CourseGradesTab } from '@/components/course/CourseTabs';
import {
  AppButton,
  AppCard,
  AppText,
  Avatar,
  Badge,
  ConfirmSheet,
  Divider,
  EmptyState,
  ErrorState,
  Header,
  IconButton,
  ListItem,
  OfflineBanner,
  ProgressBar,
  QueryView,
  Section,
  Skeleton,
  SkeletonList,
  StatTile,
  StickyFooter,
  TopTabs,
  useToast,
} from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { nextLessonId } from '@/lib/course-progress';
import { formatDate } from '@/lib/format';
import { materialHref } from '@/lib/links';
import { haptics } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { assignmentsService } from '@/services/assignments';
import { coursesService, LEVEL_LABEL } from '@/services/courses';
import { calendarService } from '@/services/engagement';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

type Tab = 'overview' | 'content' | 'tasks' | 'grades' | 'calendar' | 'analytics';

export default function CourseDetailScreen() {
  const { id, tab: tabParam } = useLocalSearchParams<{ id: string; tab?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [tab, setTab] = useState<Tab>((['overview', 'content', 'tasks', 'grades', 'calendar', 'analytics'] as Tab[]).includes(tabParam as Tab) ? (tabParam as Tab) : 'overview');
  const [confirmEnroll, setConfirmEnroll] = useState(false);
  const now = new Date();

  const course = useQuery({ queryKey: qk.course(id), queryFn: () => coursesService.detail(id) });
  const status = useQuery({ queryKey: qk.enrollment(id), queryFn: () => coursesService.enrollmentStatus(id) });
  const enrolled = !!status.data?.isEnrolled;
  const assignments = useQuery({ queryKey: qk.assignments(id), queryFn: () => assignmentsService.list(id), enabled: enrolled });
  const events = useQuery({ queryKey: qk.calendar(now.getMonth() + 1, now.getFullYear(), id), queryFn: () => calendarService.events(now.getMonth() + 1, now.getFullYear(), id), enabled: enrolled && tab === 'calendar' });

  const completed = useMemo(() => new Set(status.data?.completedLessonIds ?? []), [status.data]);
  const current = course.data ? nextLessonId(course.data.lessons, completed) : null;
  const progress = status.data?.enrollment?.progress_percentage ?? 0;

  const enroll = useMutation({
    mutationFn: () => coursesService.enroll(id),
    onSuccess: async () => {
      setConfirmEnroll(false);
      haptics.success();
      toast('Ghi danh thành công. Chúc bạn học tốt!', 'success');
      await Promise.all([queryClient.invalidateQueries({ queryKey: qk.enrollment(id) }), queryClient.invalidateQueries({ queryKey: qk.myCourses })]);
      setTab('content');
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const openLesson = (lessonId: string) => router.push(`/lesson/${lessonId}?courseId=${id}`);
  const askEnroll = () => {
    toast('Ghi danh để mở nội dung này', 'info');
    setConfirmEnroll(true);
  };

  if (course.isPending) {
    return (
      <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
        <View className="gap-4 p-4">
          <Skeleton height={190} radius={16} />
          <Skeleton width="70%" height={24} />
          <Skeleton width="40%" />
        </View>
        <SkeletonList count={3} />
      </View>
    );
  }
  if (course.isError || !course.data) {
    return (
      <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
        <View className="px-2">
          <IconButton icon={ArrowLeft} label="Quay lại" onPress={() => router.back()} />
        </View>
        <ErrorState message={errorMessage(course.error)} onRetry={() => void course.refetch()} retrying={course.isRefetching} />
      </View>
    );
  }

  const c = course.data;
  const tabs = [
    { value: 'overview' as Tab, label: 'Tổng quan' },
    { value: 'content' as Tab, label: 'Nội dung' },
    ...(enrolled
      ? [
          { value: 'tasks' as Tab, label: 'Bài tập' },
          { value: 'grades' as Tab, label: 'Điểm' },
          { value: 'calendar' as Tab, label: 'Lịch' },
          { value: 'analytics' as Tab, label: 'Phân tích' },
        ]
      : []),
  ];

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <Header back title={c.title} subtitle={c.course_code ?? undefined} />
      <OfflineBanner />
      <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: 24 }}>
        <View className="px-4 pt-4">
          <AppCard padded={false} className="overflow-hidden">
            <CourseCover course={c} height={170} radius={0} />
            <View className="gap-3 p-4">
              <View className="flex-row flex-wrap gap-2">
                {c.course_code ? <Badge label={c.course_code} /> : null}
                <Badge label={LEVEL_LABEL[c.level]} tone="info" />
                {c.category ? <Badge label={c.category.name} tone="violet" /> : null}
                {c.ai_enabled ? <Badge label="Có AI Tutor" tone="cyan" icon={Sparkles} /> : null}
              </View>
              <AppText variant="h1" accessibilityRole="header">
                {c.title}
              </AppText>
              <View className="flex-row items-center gap-2">
                <Avatar name={c.instructor.full_name} uri={c.instructor.avatar_url} size={30} />
                <AppText variant="caption" tone="muted">
                  Giảng viên:{' '}
                  <AppText variant="caption" tone="fg" style={{ fontFamily: fonts.bold }}>
                    {c.instructor.full_name}
                  </AppText>
                </AppText>
              </View>
              {enrolled ? (
                <View className="gap-1.5 rounded-xl bg-bg p-3">
                  <View className="flex-row justify-between">
                    <AppText variant="caption" tone="fg2" style={{ fontFamily: fonts.bold }}>
                      Tiến độ hoàn thành
                    </AppText>
                    <AppText variant="caption" tone={progress >= 100 ? 'success' : 'primary'} style={{ fontFamily: fonts.bold }}>
                      {Math.round(progress)}%
                    </AppText>
                  </View>
                  <ProgressBar value={progress} label="Tiến độ khóa học" tone={progress >= 100 ? 'success' : 'primary'} />
                  <AppText variant="caption" tone="muted">
                    {progress >= 100 ? 'Đã hoàn thành khóa học 🎉' : `${completed.size}/${c.lessons.length} bài đã hoàn thành`}
                  </AppText>
                </View>
              ) : null}
            </View>
          </AppCard>
        </View>
        <View className="bg-bg pt-3">
          <TopTabs tabs={tabs} value={tab} onChange={setTab} />
        </View>

        <View className="gap-4 px-4 pt-4">
          {tab === 'overview' ? (
            <>
              <View className="flex-row gap-3">
                <StatTile label="Bài học" value={c.lessons.length} icon={BookOpen} tone="primary" />
                <StatTile label="Học viên" value={c._count?.enrollments ?? 0} icon={Users} tone="info" />
              </View>
              <View className="flex-row gap-3">
                <StatTile label="Bài kiểm tra" value={c.quizzes.length} icon={Layers} tone="violet" />
                <StatTile label="Tài liệu" value={c.materials.length} icon={FileText} tone="cyan" />
              </View>
              <Section title="Giới thiệu khóa học" icon={Info} tone="primary">
                <AppText variant="body" tone="fg2">
                  {c.description || 'Giảng viên chưa thêm mô tả cho khóa học.'}
                </AppText>
                {c.start_date || c.end_date ? (
                  <View className="flex-row items-center gap-2 rounded-xl bg-bg px-3 py-2">
                    <CalendarDays size={16} color={colors.muted} />
                    <AppText variant="caption" tone="fg2">
                      {formatDate(c.start_date)} – {formatDate(c.end_date)}
                    </AppText>
                  </View>
                ) : null}
              </Section>
              {c.materials.filter((m) => !m.lesson_id).length > 0 ? (
                <Section title="Tài liệu chung" subtitle="Đề cương, slide dùng cho cả khóa" icon={FileText} tone="cyan" flush>
                  {c.materials
                    .filter((m) => !m.lesson_id)
                    .map((m, index) => (
                      <View key={m.id}>
                        {index ? <Divider inset={68} /> : null}
                        <ListItem icon={FileText} iconTone="cyan" title={m.file_name} subtitle={`Tải lên ${formatDate(m.uploaded_at)}`} onPress={() => (enrolled ? router.push(materialHref(m) as never) : askEnroll())} chevron />
                      </View>
                    ))}
                </Section>
              ) : null}
            </>
          ) : null}

          {tab === 'content' ? (
            c.lessons.length === 0 ? (
              <AppCard>
                <EmptyState icon={BookOpen} title="Chưa có bài học" body="Giảng viên đang soạn nội dung cho khóa này." compact />
              </AppCard>
            ) : (
              <Curriculum
                lessons={c.lessons}
                materials={c.materials}
                quizzes={c.quizzes}
                assignments={assignments.data ?? []}
                enrolled={enrolled}
                completed={completed}
                currentId={enrolled ? current : null}
                onOpenLesson={(lesson) => openLesson(lesson.id)}
                onOpenQuiz={(quiz) => router.push(`/quiz/${quiz.id}?courseId=${id}`)}
                onOpenMaterial={(material) => router.push(materialHref(material) as never)}
                onOpenAssignment={(assignment) => router.push(`/assignment/${assignment.id}`)}
                onLocked={askEnroll}
              />
            )
          ) : null}

          {tab === 'tasks' ? (
            <>
              {c.quizzes.length ? (
                <Section title="Bài kiểm tra" subtitle={`${c.quizzes.length} bài trong khóa`} icon={GraduationCap} tone="violet" flush>
                  {c.quizzes.map((quiz, index) => (
                    <View key={quiz.id}>
                      {index ? <Divider inset={68} /> : null}
                      <ListItem icon={GraduationCap} iconTone="violet" title={quiz.title} subtitle={`Thời gian: ${quiz.time_limit} phút · Điểm đạt: ${quiz.pass_percentage}%`} onPress={() => router.push(`/quiz/${quiz.id}?courseId=${id}`)} chevron />
                    </View>
                  ))}
                </Section>
              ) : null}
              <Section title="Bài tập" subtitle="Hạn nộp và trạng thái bài làm" icon={ClipboardList} tone="warning" flush>
                <QueryView
                  query={assignments}
                  compact
                  skeleton={
                    <View className="p-4">
                      <SkeletonList count={2} withMedia={false} />
                    </View>
                  }
                  empty={{ icon: ClipboardList, title: 'Chưa có bài tập', body: 'Bài tập của khóa sẽ xuất hiện tại đây.', compact: true }}
                >
                  {(list) =>
                    list.map((a, index) => (
                      <View key={a.id}>
                        {index ? <Divider inset={72} /> : null}
                        <AssignmentRow assignment={a} variant="row" onPress={() => router.push(`/assignment/${a.id}`)} />
                      </View>
                    ))
                  }
                </QueryView>
              </Section>
            </>
          ) : null}

          {tab === 'grades' ? <CourseGradesTab courseId={id} /> : null}
          {tab === 'analytics' ? <CourseAnalyticsTab courseId={id} /> : null}

          {tab === 'calendar' ? (
            <Section title="Lịch của khóa" subtitle="Buổi học trực tuyến và hạn nộp" icon={CalendarDays} tone="info" flush>
              <QueryView
                query={events}
                compact
                skeleton={
                  <View className="p-4">
                    <SkeletonList count={2} withMedia={false} />
                  </View>
                }
                empty={{ icon: CalendarX2, title: 'Chưa có lịch', body: 'Buổi học trực tuyến và hạn nộp của khóa sẽ hiện ở đây.', compact: true }}
              >
                {(list) =>
                  list.map((event, index) => (
                    <View key={event.id}>
                      {index ? <Divider inset={76} /> : null}
                      <AgendaRow event={event} variant="row" onPress={() => router.push(eventHref(event) as never)} />
                    </View>
                  ))
                }
              </QueryView>
            </Section>
          ) : null}
        </View>
      </ScrollView>

      {status.isSuccess ? (
        <StickyFooter>
          <View className="flex-1">
            {enrolled ? (
              <AppButton label={progress >= 100 ? 'Ôn lại khóa học' : completed.size ? 'Tiếp tục học' : 'Bắt đầu học'} icon={PlayCircle} size="lg" fullWidth onPress={() => current && openLesson(current)} disabled={!current} />
            ) : (
              <AppButton label="Ghi danh khóa học" size="lg" fullWidth onPress={() => setConfirmEnroll(true)} />
            )}
          </View>
        </StickyFooter>
      ) : null}

      <ConfirmSheet
        visible={confirmEnroll}
        title="Ghi danh khóa học?"
        message={`Bạn sẽ tham gia "${c.title}" do ${c.instructor.full_name} giảng dạy và nhận thông báo về bài tập, lịch học của khóa.`}
        confirmLabel="Ghi danh"
        loading={enroll.isPending}
        onConfirm={() => enroll.mutate()}
        onCancel={() => setConfirmEnroll(false)}
      />
    </View>
  );
}
