import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlarmClock, FileQuestion, History, PlayCircle, RotateCcw, ShieldAlert, Target, Timer } from 'lucide-react-native';
import { View } from 'react-native';
import { AppButton, AppCard, AppText, Badge, Divider, ErrorState, ListItem, QueryView, Screen, Skeleton, SkeletonList, StickyFooter } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { dueLabel, dueUrgency, formatDateTime, formatScore } from '@/lib/format';
import { integrityRuleText } from '@/lib/quiz-integrity';
import { qk } from '@/lib/query-keys';
import { ATTEMPT_STATUS_META, PASS_META } from '@/lib/semantics';
import { quizzesService } from '@/services/quizzes';
import { useAuth } from '@/stores/auth';
import { useQuizDrafts } from '@/stores/quiz-draft';
import { useTheme } from '@/theme/ThemeProvider';


export default function QuizOverviewScreen() {
  const { id, courseId } = useLocalSearchParams<{ id: string; courseId?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const isStudent = useAuth((state) => state.user?.role) === 'STUDENT';
  const query = useQuery({ queryKey: qk.quiz(id), queryFn: () => quizzesService.detail(id) });
  const drafts = useQuizDrafts((state) => state.drafts);

  const quiz = query.data;
  const active = quiz?.my_attempts.find((a) => a.status === 'IN_PROGRESS');
  const availability = quiz?.availability;
  const attemptsLeft = quiz && quiz.max_attempts > 0 ? Math.max(0, quiz.max_attempts - quiz.my_attempts_count) : null;
  // Đã nộp bài và không thể làm thêm (hết hạn / hết lượt): báo "Đã hoàn thành" thay vì "quá hạn", ẩn quy chế làm bài.
  const submittedAttempts = quiz?.my_attempts.filter((a) => a.status !== 'IN_PROGRESS') ?? [];
  const bestScore = submittedAttempts.reduce<number | null>((best, a) => (a.score != null && (best == null || a.score > best) ? a.score : best), null);
  const finished = submittedAttempts.length > 0 && !active && !availability?.canStart;
  const draftCount = active ? Object.keys(drafts[active.id]?.answers ?? {}).length : 0;

  return (
    <Screen
      back
      title="Bài kiểm tra"
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
      footer={
        quiz && isStudent ? (
          <StickyFooter>
            <View className="flex-1 gap-2">
              {availability && !availability.canStart && !active ? (
                <AppText variant="caption" tone="danger" align="center">
                  {availability.message}
                </AppText>
              ) : null}
              <AppButton
                label={active ? 'Tiếp tục làm bài' : 'Bắt đầu làm bài'}
                icon={active ? RotateCcw : PlayCircle}
                size="lg"
                fullWidth
                disabled={!active && !availability?.canStart}
                onPress={() => router.push(`/quiz/${id}/take?courseId=${courseId ?? quiz.course_id ?? ''}${active ? '&resume=1' : ''}`)}
              />
            </View>
          </StickyFooter>
        ) : null
      }
    >
      <QueryView
        query={query}
        skeleton={
          <View className="gap-3 p-4">
            <Skeleton width="80%" height={26} />
            <Skeleton height={120} radius={16} />
            <SkeletonList count={2} withMedia={false} />
          </View>
        }
      >
        {(q) => (
          <View className="gap-4 px-4 pt-2">
            <View className="gap-2">
              <AppText variant="display">{q.title}</AppText>
              {finished ? (
                <Badge label={bestScore != null ? `Đã hoàn thành · ${formatScore(bestScore)}/10 điểm` : 'Đã hoàn thành'} tone="success" icon={AlarmClock} />
              ) : q.due_date ? (
                <Badge label={`Hạn: ${formatDateTime(q.due_date)} · ${dueLabel(q.due_date)}`} tone={dueUrgency(q.due_date) === 'later' ? 'neutral' : 'danger'} icon={AlarmClock} />
              ) : null}
            </View>

            <View className="flex-row gap-3">
              <AppCard className="flex-1 items-center gap-1">
                <Timer size={18} color={colors.primary} />
                <AppText variant="h2">{q.time_limit > 0 ? `${q.time_limit}′` : '∞'}</AppText>
                <AppText variant="caption" tone="muted">
                  thời gian
                </AppText>
              </AppCard>
              <AppCard className="flex-1 items-center gap-1">
                <FileQuestion size={18} color={colors.violet} />
                <AppText variant="h2">{q.question_count}</AppText>
                <AppText variant="caption" tone="muted">
                  câu hỏi
                </AppText>
              </AppCard>
              <AppCard className="flex-1 items-center gap-1">
                <Target size={18} color={colors.success} />
                <AppText variant="h2">{q.pass_percentage}%</AppText>
                <AppText variant="caption" tone="muted">
                  để đạt
                </AppText>
              </AppCard>
            </View>

            {finished ? null : (
            <AppCard className="gap-2">
              <AppText variant="h2">Quy chế làm bài</AppText>
              <AppText variant="body" tone="fg2">
                • {attemptsLeft === null ? 'Không giới hạn số lần làm.' : `Còn ${attemptsLeft}/${q.max_attempts} lượt làm.`}
              </AppText>
              <AppText variant="body" tone="fg2">
                • Đáp án được lưu ngay trên máy và tự đồng bộ — mất mạng vẫn làm tiếp được.
              </AppText>
              <AppText variant="body" tone="fg2">
                • Hết giờ bài sẽ tự nộp. Trợ lý AI tạm khóa trong lúc làm bài.
              </AppText>
              <View className="mt-1 flex-row gap-2 rounded-md bg-warning-soft p-3">
                <ShieldAlert size={18} color={colors.warning} />
                <AppText variant="caption" tone="fg2" className="flex-1">
                  {integrityRuleText(q.max_tab_switches)}
                </AppText>
              </View>
            </AppCard>
            )}

            {active ? (
              <AppCard className="gap-1 border-primary bg-primary-soft">
                <AppText variant="bodyStrong" tone="primary">
                  Bạn có bài làm dở
                </AppText>
                <AppText variant="body" tone="fg2">
                  Bắt đầu lúc {formatDateTime(active.started_at)} · đã lưu {draftCount} câu trên máy này.
                </AppText>
              </AppCard>
            ) : null}

            {q.my_attempts.filter((a) => a.status !== 'IN_PROGRESS').length > 0 ? (
              <AppCard padded={false}>
                <View className="flex-row items-center gap-2 px-4 pt-4">
                  <History size={18} color={colors.muted} />
                  <AppText variant="h2">Lịch sử làm bài</AppText>
                </View>
                {q.my_attempts
                  .filter((a) => a.status !== 'IN_PROGRESS')
                  .map((attempt, index) => (
                    <View key={attempt.id}>
                      {index > 0 ? <Divider inset={16} /> : null}
                      <ListItem
                        title={`Lượt ${q.my_attempts.length - q.my_attempts.indexOf(attempt)} · ${formatDateTime(attempt.submitted_at ?? attempt.started_at)}`}
                        subtitle={attempt.score != null ? `${formatScore(attempt.score)}/10 điểm · ${PASS_META[attempt.is_passed ? 'passed' : 'failed'].label}` : ATTEMPT_STATUS_META[attempt.status as keyof typeof ATTEMPT_STATUS_META]?.label ?? attempt.status}
                        onPress={() => router.push(`/quiz/attempt/${attempt.id}?courseId=${courseId ?? q.course_id ?? ''}&quizId=${id}`)}
                      />
                    </View>
                  ))}
              </AppCard>
            ) : null}
            {query.isError && query.data ? <ErrorState compact message={errorMessage(query.error)} onRetry={() => void query.refetch()} /> : null}
          </View>
        )}
      </QueryView>
    </Screen>
  );
}
