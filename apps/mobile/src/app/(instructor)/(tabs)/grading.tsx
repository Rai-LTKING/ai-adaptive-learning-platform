import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ClipboardCheck, FileQuestion, PartyPopper } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AppText, Badge, EmptyState, ErrorState, PressableScale, Screen, SegmentedControl, Select, SkeletonList } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { dueLabel, dueUrgency, formatDateTime } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';

type Mode = 'assignments' | 'quizzes';

/** Hàng đợi chấm gộp mọi khóa đang dạy: một request tới /grading/queue (trước đây 1 + N + số quiz request). */
export default function GradingQueue() {
  const router = useRouter();
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>('assignments');
  const [courseFilter, setCourseFilter] = useState<string | 'ALL'>('ALL');
  const query = useQuery({ queryKey: qk.gradingQueue(), queryFn: () => teachingService.gradingQueue() });
  const data = query.data;
  const inCourse = (id: string) => courseFilter === 'ALL' || id === courseFilter;
  const queue = useMemo(() => (data?.assignments ?? []).filter((item) => inCourse(item.course.id)), [data, courseFilter]);
  const quizQueue = useMemo(() => (data?.quizzes ?? []).filter((item) => inCourse(item.course.id)), [data, courseFilter]);
  const active = data?.courses ?? [];

  const loading = query.isPending;
  const failed = query.isError && !data ? query.error : null;
  const refetchAll = () => void query.refetch();

  return (
    <Screen title="Chấm điểm" large scroll={false}>
      <View className="mb-3 gap-3 border-b border-border px-4 pb-3">
        <SegmentedControl<Mode>
          segments={[
            { value: 'assignments', label: `Bài tập${data?.totals.assignments ? ` (${data.totals.assignments})` : ''}` },
            { value: 'quizzes', label: `Quiz tự luận${data?.totals.quizzes ? ` (${data.totals.quizzes})` : ''}` },
          ]}
          value={mode}
          onChange={setMode}
        />
        <Select
          label="Khóa học"
          value={courseFilter}
          onChange={setCourseFilter}
          options={[{ value: 'ALL', label: 'Tất cả khóa đang dạy' }, ...active.map((c) => ({ value: c.id, label: c.title, description: c.course_code ?? undefined }))]}
        />
      </View>
      <ScrollView contentContainerClassName="gap-3 px-4 pb-10" refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refetchAll} tintColor={colors.primary} />}>
        {loading ? (
          <SkeletonList count={4} withMedia={false} />
        ) : failed ? (
          <ErrorState message={errorMessage(failed)} onRetry={refetchAll} />
        ) : mode === 'assignments' ? (
          queue.length === 0 ? (
            <EmptyState icon={PartyPopper} tone="success" title="Đã chấm hết bài tập" body="Bài nộp mới sẽ xuất hiện ở đây." />
          ) : (
            queue.map(({ assignment, course, pending }) => {
              const urgency = dueUrgency(assignment.due_date);
              return (
                <PressableScale key={assignment.id} onPress={() => router.push(`/manage/assignment/${assignment.id}`)} accessibilityLabel={`${assignment.title}, ${pending} bài chờ chấm`} className="flex-row items-center gap-3 rounded-card border border-border bg-surface p-3">
                  <View className="h-11 w-11 items-center justify-center rounded-md bg-warning-soft">
                    <ClipboardCheck size={20} color={colors.warning} />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <AppText variant="bodyStrong" numberOfLines={2}>
                      {assignment.title}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {course.title} · {urgency === 'overdue' ? `hạn ${formatDateTime(assignment.due_date)}` : dueLabel(assignment.due_date)}
                    </AppText>
                  </View>
                  <Badge label={`${pending} chờ chấm`} tone="warning" />
                </PressableScale>
              );
            })
          )
        ) : quizQueue.length === 0 ? (
          <EmptyState icon={PartyPopper} tone="success" title="Không có câu tự luận chờ chấm" body="Câu tự luận và nộp tệp trong bài kiểm tra sẽ xuất hiện ở đây." />
        ) : (
          quizQueue.map(({ quiz, course, pending }) => (
            <PressableScale key={quiz.id} onPress={() => router.push(`/manage/quiz/${quiz.id}`)} accessibilityLabel={`${quiz.title}, ${pending} lượt làm chờ chấm`} className="flex-row items-center gap-3 rounded-card border border-border bg-surface p-3">
              <View className="h-11 w-11 items-center justify-center rounded-md bg-primary-soft">
                <FileQuestion size={20} color={colors.violet} />
              </View>
              <View className="flex-1 gap-0.5">
                <AppText variant="bodyStrong" numberOfLines={2}>
                  {quiz.title}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={1}>
                  {course.title}
                </AppText>
              </View>
              <Badge label={`${pending} lượt chờ`} tone="primary" />
            </PressableScale>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
