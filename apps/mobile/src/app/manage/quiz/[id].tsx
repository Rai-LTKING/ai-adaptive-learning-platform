import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ATTEMPT_STATUS_META, type Tone } from '@khoaluanlms/ui-semantics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, ChevronDown, ChevronUp, FileText, FileQuestion, MonitorX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { QuestionContent } from '@/components/quiz/QuestionContent';
import { AppButton, AppCard, AppInput, AppText, Avatar, Badge, EmptyState, QueryView, Screen, SegmentedControl, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { formatDateTime, formatScore } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { parseScore } from '@/lib/instructor';
import { materialHref } from '@/lib/links';
import { formatAttemptResponse, partitionAttemptAnswers } from '@/lib/quiz-attempt-review';
import { qk } from '@/lib/query-keys';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';
import type { ReviewAnswer, ReviewAttempt } from '@/types/instructor';

type Filter = 'pending' | 'all';

const STATUS_META: Record<ReviewAttempt['status'], { label: string; tone: Tone }> = ATTEMPT_STATUS_META;

/** Chấm câu tự luận / nộp tệp theo từng câu (`PATCH .../answers/:answerId/grade`). */
export default function QuizGradingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<Filter>('pending');
  const [open, setOpen] = useState<string | null>(null);
  const query = useQuery({ queryKey: qk.quizReview(id), queryFn: () => teachingService.quizReview(id) });
  // Phân loại câu trả lời một lần cho mỗi lượt làm (dùng cho huy hiệu, bộ lọc và danh sách).
  const partitioned = useMemo(() => (query.data?.attempts ?? []).map((attempt) => ({ attempt, parts: partitionAttemptAnswers(attempt.answers) })), [query.data]);
  const pendingCount = useMemo(() => partitioned.filter((p) => p.parts.needsGrading.length > 0).length, [partitioned]);
  const attempts = useMemo(() => partitioned.filter((p) => filter === 'all' || p.parts.needsGrading.length > 0), [partitioned, filter]);

  return (
    <KeyboardAvoidingView className="flex-1" behavior="padding">
      <Screen back title={query.data?.quiz.title ?? 'Bài kiểm tra'} subtitle="Chấm câu tự luận & nộp tệp" scroll={false}>
        <View className="mb-3 border-b border-border px-4 pb-3">
          <SegmentedControl
            segments={[
              { value: 'pending' as const, label: 'Chờ chấm', badge: pendingCount },
              { value: 'all' as const, label: 'Tất cả lượt làm', badge: query.data?.attempts.length },
            ]}
            value={filter}
            onChange={setFilter}
          />
        </View>
        <QueryView query={query} isEmpty={(d) => d.attempts.length === 0} empty={{ icon: FileQuestion, title: 'Chưa có lượt làm bài', body: 'Lượt nộp của sinh viên sẽ hiện ở đây.' }}>
          {() => (
            <FlatList
              data={attempts}
              keyExtractor={(item) => item.attempt.id}
              contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingBottom: 48 }}
              keyboardShouldPersistTaps="handled"
              refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.primary} />}
              ListEmptyComponent={<EmptyState compact icon={CheckCircle2} tone="success" title="Đã chấm hết" body='Xem lại ở mục "Tất cả lượt làm".' />}
              renderItem={({ item: { attempt, parts } }) => {
                const expanded = open === attempt.id;
                const status = STATUS_META[attempt.status];
                return (
                  <AppCard key={attempt.id} padded={false}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : attempt.id)} className="flex-row items-center gap-3 p-3">
                      <Avatar name={attempt.user.full_name} uri={attempt.user.avatar_url} size={40} />
                      <View className="flex-1 gap-1">
                        <AppText variant="bodyStrong" numberOfLines={1}>
                          {attempt.user.full_name}
                        </AppText>
                        <View className="flex-row flex-wrap items-center gap-1.5">
                          <Badge label={status.label} tone={status.tone} />
                          {parts.needsGrading.length ? <Badge label={`${parts.needsGrading.length} câu cần chấm`} tone="warning" /> : null}
                          {attempt.tab_switch_count ? <Badge label={`Rời app ${attempt.tab_switch_count} lần`} tone="danger" icon={MonitorX} /> : null}
                        </View>
                        <AppText variant="caption" tone="muted">
                          {formatDateTime(attempt.submitted_at)} · {formatScore(attempt.earned_points)}/{attempt.total_points} điểm
                        </AppText>
                      </View>
                      {expanded ? <ChevronUp size={18} color={colors.muted} /> : <ChevronDown size={18} color={colors.muted} />}
                    </Pressable>
                    {expanded ? (
                      <ExpandedAttempt quizId={id} attemptId={attempt.id} answers={filter === 'pending' ? parts.needsGrading : [...parts.needsGrading, ...parts.reviewed.filter(({ answer }) => MANUAL_TYPES.includes(answer.question.type))]} />
                    ) : null}
                  </AppCard>
                );
              }}
            />
          )}
        </QueryView>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const MANUAL_TYPES = ['ESSAY', 'FILE_UPLOAD'];

/** Phần mở rộng của một lượt làm: các câu tự luận / nộp tệp để chấm; không có câu nào thì nói rõ lý do thay vì để trống. */
function ExpandedAttempt({ quizId, attemptId, answers }: { quizId: string; attemptId: string; answers: { answer: ReviewAnswer; questionNumber: number }[] }) {
  return (
    <View className="gap-3 border-t border-border p-3">
      {answers.map(({ answer, questionNumber }) => (
        <AnswerGrader key={answer.id} quizId={quizId} attemptId={attemptId} answer={answer} number={questionNumber} />
      ))}
      {answers.length === 0 ? (
        <AppText variant="caption" tone="muted">
          Lượt làm này không có câu tự luận hay nộp tệp: các câu đã được chấm tự động, không cần chấm tay.
        </AppText>
      ) : null}
    </View>
  );
}

function AnswerGrader({ quizId, attemptId, answer, number }: { quizId: string; attemptId: string; answer: ReviewAnswer; number: number }) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [score, setScore] = useState(answer.final_score != null ? String(answer.final_score).replace('.', ',') : '');
  const [feedback, setFeedback] = useState(answer.feedback ?? '');
  const [error, setError] = useState<string | null>(null);
  const points = answer.question.points;
  const payload = (answer.answer_payload ?? {}) as { fileUrl?: string; fileName?: string };

  const save = useMutation({
    mutationFn: (value: number) => teachingService.gradeAnswer(quizId, attemptId, answer.id, value, feedback.trim()),
    onSuccess: () => {
      haptics.success();
      toast(`Đã lưu điểm câu ${number}`, 'success');
      void queryClient.invalidateQueries({ queryKey: qk.quizReview(quizId) });
      void queryClient.invalidateQueries({ queryKey: ['grading-queue'] });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  return (
    <View className="gap-2 rounded-md border border-border bg-bg p-3">
      <View className="flex-row items-center gap-2">
        <Badge label={`Câu ${number}`} tone="primary" />
        <Badge label={answer.question.type === 'ESSAY' ? 'Tự luận' : 'Nộp tệp'} />
        <AppText variant="caption" tone="muted" className="flex-1" align="right">
          Tối đa {points} điểm
        </AppText>
      </View>
      <QuestionContent content={typeof answer.question.content === 'string' ? answer.question.content : ''} blocks={Array.isArray(answer.question.content) ? answer.question.content : undefined} />
      <View className="rounded-md bg-surface p-3">
        <AppText variant="label" tone="muted">
          BÀI LÀM
        </AppText>
        {answer.question.type === 'FILE_UPLOAD' && payload.fileUrl ? (
          <Pressable accessibilityRole="link" onPress={() => router.push(materialHref({ file_url: payload.fileUrl as string, file_name: payload.fileName ?? 'Bài làm' }) as never)} className="mt-1 flex-row items-center gap-2" style={{ minHeight: 44 }}>
            <FileText size={18} color={colors.primary} />
            <AppText variant="bodyStrong" tone="primary">
              {payload.fileName ?? 'Mở tệp bài làm'}
            </AppText>
          </Pressable>
        ) : (
          <AppText variant="body" selectable>
            {formatAttemptResponse(answer) || '(Không trả lời)'}
          </AppText>
        )}
      </View>
      <AppInput label={`Điểm (0–${points})`} value={score} onChangeText={(v) => { setScore(v); setError(null); }} keyboardType="decimal-pad" error={error} />
      <AppInput label="Nhận xét cho sinh viên" value={feedback} onChangeText={setFeedback} multiline textAlignVertical="top" />
      <AppButton
        label={answer.final_score != null ? 'Cập nhật điểm' : 'Lưu điểm câu này'}
        size="sm"
        loading={save.isPending}
        onPress={() => {
          const parsed = parseScore(score, points);
          if (parsed.error || parsed.value == null) return setError(parsed.error);
          save.mutate(parsed.value);
        }}
      />
    </View>
  );
}
