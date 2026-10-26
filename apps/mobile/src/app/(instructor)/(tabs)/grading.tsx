import { useQueries, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ClipboardCheck, FileQuestion, PartyPopper } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AppText, Badge, Chip, ChipRow, EmptyState, ErrorState, PressableScale, Screen, SegmentedControl, SkeletonList } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { dueLabel, dueUrgency, formatDateTime } from '@/lib/format';
import { gradingQueue } from '@/lib/instructor';
import { partitionAttemptAnswers } from '@/lib/quiz-attempt-review';
import { qk } from '@/lib/query-keys';
import { coursesService } from '@/services/courses';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';

type Mode = 'assignments' | 'quizzes';

/** Hàng đợi chấm gộp mọi khóa đang dạy (tính ở client, mỗi khóa một truy vấn). */
export default function GradingQueue() {
  const router = useRouter();
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>('assignments');
  const [courseFilter, setCourseFilter] = useState<string | 'ALL'>('ALL');
  const courses = useQuery({ queryKey: qk.teaching, queryFn: teachingService.myCourses });
  const active = useMemo(() => (courses.data ?? []).filter((c) => c.status !== 'DRAFT'), [courses.data]);
  const assignmentQueries = useQueries({ queries: active.map((c) => ({ queryKey: qk.teachingAssignments(c.id), queryFn: () => teachingService.assignments(c.id), enabled: mode === 'assignments' })) });
  const details = useQueries({ queries: active.map((c) => ({ queryKey: qk.course(c.id), queryFn: () => coursesService.detail(c.id), enabled: mode === 'quizzes' })) });
  const quizIds = details.flatMap((d) => (d.data?.quizzes ?? []).map((q) => ({ quiz: q, courseId: d.data?.id as string, courseTitle: d.data?.title as string })));
  const reviews = useQueries({ queries: quizIds.map(({ quiz }) => ({ queryKey: qk.quizReview(quiz.id), queryFn: () => teachingService.quizReview(quiz.id), enabled: mode === 'quizzes' })) });

  const queue = gradingQueue(assignmentQueries.flatMap((q) => q.data ?? [])).filter((item) => courseFilter === 'ALL' || item.assignment.course_id === courseFilter);
  const quizQueue = quizIds
    .map((item, i) => ({ ...item, pending: (reviews[i]?.data?.attempts ?? []).filter((a) => partitionAttemptAnswers(a.answers).needsGrading.length > 0).length }))
    .filter((item) => item.pending > 0 && (courseFilter === 'ALL' || item.courseId === courseFilter));
  const courseTitle = (id: string) => active.find((c) => c.id === id)?.course_code ?? active.find((c) => c.id === id)?.title ?? '';

  const loading = courses.isPending || (mode === 'assignments' ? assignmentQueries.some((q) => q.isPending) : details.some((q) => q.isPending) || reviews.some((q) => q.isPending));
  const failed = courses.error ?? (mode === 'assignments' ? assignmentQueries.find((q) => q.isError)?.error : reviews.find((q) => q.isError)?.error ?? details.find((q) => q.isError)?.error);
  const refetchAll = () => {
    void courses.refetch();
    assignmentQueries.forEach((q) => void q.refetch());
    details.forEach((q) => void q.refetch());
    reviews.forEach((q) => void q.refetch());
  };

  return (
    <Screen title="Chấm điểm" large scroll={false}>
      <View className="mb-3 gap-3 border-b border-border px-4 pb-3">
        <SegmentedControl<Mode>
          segments={[
            { value: 'assignments', label: `Bài tập${queue.length ? ` (${queue.reduce((s, i) => s + i.pending, 0)})` : ''}` },
            { value: 'quizzes', label: 'Quiz tự luận' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <ChipRow>
          <Chip label="Tất cả khóa" selected={courseFilter === 'ALL'} onPress={() => setCourseFilter('ALL')} />
          {active.map((c) => (
            <Chip key={c.id} label={c.course_code ?? c.title} selected={courseFilter === c.id} onPress={() => setCourseFilter(c.id)} />
          ))}
        </ChipRow>
      </View>
      <ScrollView contentContainerClassName="gap-3 px-4 pb-10" refreshControl={<RefreshControl refreshing={false} onRefresh={refetchAll} tintColor={colors.primary} />}>
        {loading ? (
          <SkeletonList count={4} withMedia={false} />
        ) : failed ? (
          <ErrorState message={errorMessage(failed)} onRetry={refetchAll} />
        ) : mode === 'assignments' ? (
          queue.length === 0 ? (
            <EmptyState icon={PartyPopper} tone="success" title="Đã chấm hết bài tập" body="Bài nộp mới sẽ xuất hiện ở đây." />
          ) : (
            queue.map(({ assignment, pending }) => {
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
                    <AppText variant="caption" tone="muted">
                      {courseTitle(assignment.course_id)} · {urgency === 'overdue' ? `hạn ${formatDateTime(assignment.due_date)}` : dueLabel(assignment.due_date)}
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
          quizQueue.map(({ quiz, courseId, pending }) => (
            <PressableScale key={quiz.id} onPress={() => router.push(`/manage/quiz/${quiz.id}`)} accessibilityLabel={`${quiz.title}, ${pending} lượt làm chờ chấm`} className="flex-row items-center gap-3 rounded-card border border-border bg-surface p-3">
              <View className="h-11 w-11 items-center justify-center rounded-md bg-primary-soft">
                <FileQuestion size={20} color={colors.violet} />
              </View>
              <View className="flex-1 gap-0.5">
                <AppText variant="bodyStrong" numberOfLines={2}>
                  {quiz.title}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {courseTitle(courseId)}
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
