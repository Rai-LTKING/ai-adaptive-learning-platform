import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BookOpen, CalendarX2, ClipboardList, FileText, GraduationCap, Layers, PlayCircle, Sparkles, Users } from 'lucide-react-native';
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
  EmptyState,
  ErrorState,
  IconButton,
  ListItem,
  OfflineBanner,
  ProgressBar,
  QueryView,
  Skeleton,
  SkeletonList,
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
    <View className="flex-1 bg-bg">
      <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ paddingTop: insets.top }}>
          <View className="px-4 pt-2">
            <CourseCover course={c} height={180} radius={18} />
            <View className="absolute left-6 top-4 rounded-full bg-surface">
              <IconButton icon={ArrowLeft} label="Quay lại" onPress={() => router.back()} />
            </View>
          </View>
          <OfflineBanner />
          <View className="gap-2 px-4 pt-4">
            <View className="flex-row flex-wrap gap-2">
              {c.course_code ? <Badge label={c.course_code} /> : null}
              <Badge label={LEVEL_LABEL[c.level]} tone="primary" />
              {c.category ? <Badge label={c.category.name} /> : null}
              {c.ai_enabled ? <Badge label="Có AI Tutor" tone="cyan" icon={Sparkles} /> : null}
            </View>
            <AppText variant="display" accessibilityRole="header">
              {c.title}
            </AppText>
            <View className="flex-row items-center gap-2">
              <Avatar name={c.instructor.full_name} uri={c.instructor.avatar_url} size={28} />
              <AppText variant="body" tone="fg2">
                {c.instructor.full_name}
              </AppText>
            </View>
            {enrolled ? (
              <View className="mt-2 gap-1.5">
                <ProgressBar value={progress} label="Tiến độ khóa học" tone={progress >= 100 ? 'success' : 'primary'} />
                <AppText variant="caption" tone="muted">
                  {progress >= 100 ? 'Đã hoàn thành khóa học 🎉' : `Đã hoàn thành ${Math.round(progress)}% · ${completed.size}/${c.lessons.length} bài`}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
        <View className="pt-3">
          <TopTabs tabs={tabs} value={tab} onChange={setTab} />
        </View>

        <View className="gap-3 px-4 pt-4">
          {tab === 'overview' ? (
            <>
              <View className="flex-row gap-3">
                <AppCard className="flex-1 items-center gap-1">
                  <BookOpen size={18} color={colors.primary} />
                  <AppText variant="h2">{c.lessons.length}</AppText>
                  <AppText variant="caption" tone="muted">
                    bài học
                  </AppText>
                </AppCard>
                <AppCard className="flex-1 items-center gap-1">
                  <Users size={18} color={colors.violet} />
                  <AppText variant="h2">{c._count?.enrollments ?? 0}</AppText>
                  <AppText variant="caption" tone="muted">
                    học viên
                  </AppText>
                </AppCard>
                <AppCard className="flex-1 items-center gap-1">
                  <Layers size={18} color={colors.cyan} />
                  <AppText variant="h2">{c.quizzes.length}</AppText>
                  <AppText variant="caption" tone="muted">
                    bài kiểm tra
                  </AppText>
                </AppCard>
              </View>
              <AppCard className="gap-2">
                <AppText variant="h2">Giới thiệu</AppText>
                <AppText variant="body" tone="fg2">
                  {c.description || 'Giảng viên chưa thêm mô tả cho khóa học.'}
                </AppText>
                {c.start_date || c.end_date ? (
                  <AppText variant="caption" tone="muted">
                    Thời gian: {formatDate(c.start_date)} – {formatDate(c.end_date)}
                  </AppText>
                ) : null}
              </AppCard>
              {c.materials.filter((m) => !m.lesson_id).length > 0 ? (
                <AppCard padded={false}>
                  <AppText variant="h2" className="px-4 pt-4">
                    Tài liệu chung
                  </AppText>
                  {c.materials
                    .filter((m) => !m.lesson_id)
                    .map((m) => (
                      <ListItem key={m.id} icon={FileText} iconTone="cyan" title={m.file_name} subtitle={`Tải lên ${formatDate(m.uploaded_at)}`} onPress={() => (enrolled ? router.push(materialHref(m) as never) : askEnroll())} />
                    ))}
                </AppCard>
              ) : null}
            </>
          ) : null}

          {tab === 'content' ? (
            c.lessons.length === 0 ? (
              <EmptyState icon={BookOpen} title="Chưa có bài học" body="Giảng viên đang soạn nội dung cho khóa này." compact />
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
            <QueryView query={assignments} empty={{ icon: ClipboardList, title: 'Chưa có bài tập', body: 'Bài tập của khóa sẽ xuất hiện tại đây.', compact: true }} compact>
              {(list) => (
                <View className="gap-2">
                  {c.quizzes.map((quiz) => (
                    <ListItem key={quiz.id} icon={GraduationCap} iconTone="violet" title={quiz.title} subtitle={`${quiz.time_limit} phút · Đạt từ ${quiz.pass_percentage}%`} onPress={() => router.push(`/quiz/${quiz.id}?courseId=${id}`)} className="rounded-card border border-border bg-surface" />
                  ))}
                  {list.map((a) => (
                    <AssignmentRow key={a.id} assignment={a} onPress={() => router.push(`/assignment/${a.id}`)} />
                  ))}
                </View>
              )}
            </QueryView>
          ) : null}

          {tab === 'grades' ? <CourseGradesTab courseId={id} /> : null}
          {tab === 'analytics' ? <CourseAnalyticsTab courseId={id} /> : null}

          {tab === 'calendar' ? (
            <QueryView query={events} empty={{ icon: CalendarX2, title: 'Chưa có lịch', body: 'Buổi học trực tuyến và hạn nộp của khóa sẽ hiện ở đây.', compact: true }} compact>
              {(list) => (
                <View className="gap-2">
                  {list.map((event) => (
                    <AgendaRow key={event.id} event={event} onPress={() => router.push(eventHref(event) as never)} />
                  ))}
                </View>
              )}
            </QueryView>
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
