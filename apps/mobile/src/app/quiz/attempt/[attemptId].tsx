import { useQuery, useQueryClient } from '@tanstack/react-query';
import { backoffInterval } from '@/lib/query-policy';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, CircleHelp, Clock3, EyeOff, Hourglass, MessageSquareText, XCircle } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { QuestionContent } from '@/components/quiz/QuestionContent';
import { typeLabel } from '@/components/quiz/QuestionInput';
import { AppButton, AppCard, AppText, Badge, EmptyState, QueryView, Screen, SegmentedControl, Skeleton, StickyFooter } from '@/components/ui';
import { formatScore } from '@/lib/format';
import { reviewCounts } from '@/lib/quiz-answer';
import { formatAttemptResponse, formatCorrectResponse } from '@/lib/quiz-attempt-review';
import { qk } from '@/lib/query-keys';
import { realtime } from '@/lib/realtime';
import { quizzesService } from '@/services/quizzes';
import { useTheme } from '@/theme/ThemeProvider';
import type { GradingStatus, ReviewDetail } from '@/types/quiz';

type Filter = 'all' | 'wrong' | 'pending';

const GRADING = new Set(['AUTO_GRADING', 'IN_PROGRESS']);

export default function AttemptResultScreen() {
  const { attemptId, courseId, quizId } = useLocalSearchParams<{ attemptId: string; courseId?: string; quizId?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const firstFetch = useRef(Date.now());
  const query = useQuery({
    queryKey: qk.attempt(attemptId),
    queryFn: () => quizzesService.gradingStatus(attemptId),
    // Đang chấm: hỏi lại 3s → 6s → 12s, dừng sau 5 phút (kéo xuống để tải lại).
    refetchInterval: (q) => (q.state.data && GRADING.has((q.state.data as GradingStatus).attempt.status) ? backoffInterval(q.state.dataUpdateCount, firstFetch.current, Date.now()) : false),
  });

  // Kết quả chấm được đẩy qua socket; backoff ở trên chỉ là dự phòng khi mất kết nối.
  const queryClient = useQueryClient();
  useEffect(
    () =>
      realtime.on('quiz:graded', (data) => {
        if ((data as { attempt_id?: string } | null)?.attempt_id === attemptId) void queryClient.invalidateQueries({ queryKey: qk.attempt(attemptId) });
      }),
    [attemptId, queryClient],
  );

  const details = query.data?.reviewDetails ?? [];
  const counts = useMemo(() => reviewCounts(details), [details]);
  const shown = details.filter((d) => (filter === 'wrong' ? d.isCorrect === false : filter === 'pending' ? d.isCorrect === null && d.maxScore > 0 : true));

  return (
    <Screen
      back
      title="Kết quả bài làm"
      onBack={() => (quizId ? router.replace(`/quiz/${quizId}?courseId=${courseId ?? ''}`) : router.back())}
      footer={
        courseId ? (
          <StickyFooter>
            <View className="flex-1">
              <AppButton label="Về khóa học" variant="secondary" size="lg" fullWidth onPress={() => router.replace(`/course/${courseId}`)} />
            </View>
          </StickyFooter>
        ) : null
      }
    >
      <QueryView query={query} skeleton={<View className="gap-3 p-4"><Skeleton height={180} radius={20} /><Skeleton height={64} radius={16} /></View>}>
        {(data) => {
          const { attempt, resultAccess } = data;
          const grading = GRADING.has(attempt.status);
          const pendingManual = attempt.status === 'PENDING_MANUAL';
          const passed = attempt.isPassed;
          return (
            <View className="gap-4 px-4 pt-2">
              <AppCard className="items-center gap-2 py-6" elevation="raised">
                {grading ? (
                  <>
                    <ActivityIndicator color={colors.primary} />
                    <AppText variant="h2">Đang chấm bài…</AppText>
                    <AppText variant="body" tone="muted" align="center">
                      Câu lập trình đang được chạy thử với các bộ test. Trang tự cập nhật sau mỗi 3 giây.
                    </AppText>
                  </>
                ) : !resultAccess.showScore ? (
                  <>
                    <EyeOff size={32} color={colors.muted} />
                    <AppText variant="h2">Đã nộp bài thành công</AppText>
                    <AppText variant="body" tone="muted" align="center">
                      Kết quả sẽ được công bố khi giảng viên phát hành điểm.
                    </AppText>
                  </>
                ) : (
                  <>
                    <View className={`h-28 w-28 items-center justify-center rounded-full ${passed ? 'bg-success-soft' : 'bg-danger-soft'}`}>
                      <AppText variant="display" tone={passed ? 'success' : 'danger'}>
                        {formatScore(attempt.score ?? attempt.provisionalScore)}
                      </AppText>
                      <AppText variant="caption" tone="muted">
                        /10 điểm
                      </AppText>
                    </View>
                    <Badge label={passed ? 'Đạt' : 'Chưa đạt'} tone={passed ? 'success' : 'danger'} icon={passed ? CheckCircle2 : XCircle} />
                    {pendingManual ? (
                      <View className="flex-row items-center gap-2 rounded-md bg-warning-soft px-3 py-2">
                        <Hourglass size={16} color={colors.warning} />
                        <AppText variant="caption" tone="warning">
                          Điểm tạm tính — phần tự luận/nộp tệp đang chờ giảng viên chấm.
                        </AppText>
                      </View>
                    ) : null}
                    {attempt.gradingError ? (
                      <AppText variant="caption" tone="danger" align="center">
                        {attempt.gradingError}
                      </AppText>
                    ) : null}
                  </>
                )}
              </AppCard>

              {resultAccess.showReview && !grading && details.length > 0 ? (
                <>
                  <View className="flex-row gap-3">
                    <AppCard className="flex-1 items-center gap-1">
                      <CheckCircle2 size={18} color={colors.success} />
                      <AppText variant="h2">{counts.correct}</AppText>
                      <AppText variant="caption" tone="muted">
                        đúng
                      </AppText>
                    </AppCard>
                    <AppCard className="flex-1 items-center gap-1">
                      <XCircle size={18} color={colors.danger} />
                      <AppText variant="h2">{counts.wrong}</AppText>
                      <AppText variant="caption" tone="muted">
                        sai
                      </AppText>
                    </AppCard>
                    <AppCard className="flex-1 items-center gap-1">
                      <Clock3 size={18} color={colors.warning} />
                      <AppText variant="h2">{counts.pending}</AppText>
                      <AppText variant="caption" tone="muted">
                        chờ chấm
                      </AppText>
                    </AppCard>
                  </View>
                  <SegmentedControl
                    segments={[
                      { value: 'all' as const, label: 'Tất cả', badge: details.length },
                      { value: 'wrong' as const, label: 'Câu sai', badge: counts.wrong },
                      { value: 'pending' as const, label: 'Chờ chấm', badge: counts.pending },
                    ]}
                    value={filter}
                    onChange={setFilter}
                  />
                  {shown.length === 0 ? (
                    <EmptyState icon={CheckCircle2} title="Không có câu nào" body="Bộ lọc này không có câu hỏi phù hợp." compact actionLabel="Xem tất cả" onAction={() => setFilter('all')} />
                  ) : (
                    shown.map((detail) => <ReviewCard key={detail.questionId} detail={detail} number={details.indexOf(detail) + 1} />)
                  )}
                </>
              ) : null}
            </View>
          );
        }}
      </QueryView>
    </Screen>
  );
}

function ReviewCard({ detail, number }: { detail: ReviewDetail; number: number }) {
  const { colors } = useTheme();
  const question = { type: detail.type, options: detail.options, interaction_config: detail.interactionConfig, answer_key: detail.answerKey, correct_answer: detail.correctAnswer };
  const state = detail.isCorrect === true ? 'correct' : detail.isCorrect === false ? 'wrong' : 'pending';
  const correct = formatCorrectResponse(question);
  return (
    <AppCard className={`gap-3 ${state === 'correct' ? 'border-success' : state === 'wrong' ? 'border-danger' : ''}`}>
      <View className="flex-row items-center gap-2">
        {state === 'correct' ? <CheckCircle2 size={18} color={colors.success} /> : state === 'wrong' ? <XCircle size={18} color={colors.danger} /> : <CircleHelp size={18} color={colors.warning} />}
        <AppText variant="bodyStrong" className="flex-1">
          Câu {number} · {typeLabel(detail.type)}
        </AppText>
        <AppText variant="caption" tone="muted">
          {detail.score != null ? `${formatScore(detail.score)}/${detail.maxScore}` : detail.maxScore > 0 ? `—/${detail.maxScore}` : 'Khảo sát'}
        </AppText>
      </View>
      <QuestionContent content={detail.content} blocks={detail.contentBlocks} />
      <View className="gap-1 rounded-md bg-bg p-3">
        <AppText variant="label" tone="muted">
          BẠN TRẢ LỜI
        </AppText>
        <AppText variant="body" tone={state === 'wrong' ? 'danger' : 'fg'}>
          {formatAttemptResponse({ final_score: detail.score, answer_payload: detail.answerPayload, question })}
        </AppText>
      </View>
      {correct && state !== 'correct' && detail.maxScore > 0 ? (
        <View className="gap-1 rounded-md bg-success-soft p-3">
          <AppText variant="label" tone="success">
            ĐÁP ÁN ĐÚNG
          </AppText>
          <AppText variant="body">{correct}</AppText>
        </View>
      ) : null}
      {detail.explanation ? (
        <AppText variant="body" tone="fg2">
          {detail.explanation}
        </AppText>
      ) : null}
      {detail.feedback ? (
        <View className="flex-row gap-2 rounded-md bg-primary-soft p-3">
          <MessageSquareText size={16} color={colors.primary} />
          <AppText variant="body" tone="fg2" className="flex-1">
            Nhận xét của giảng viên: {detail.feedback}
          </AppText>
        </View>
      ) : null}
    </AppCard>
  );
}
