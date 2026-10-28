import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, Flag, Send, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { QuestionInput } from '@/components/quiz/QuestionInput';
import { AppButton, AppCard, AppText, Badge, ConfirmSheet, QueryView, Screen, StickyFooter, StillMotion, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { formatScore } from '@/lib/format';
import { isAnswered } from '@/lib/quiz-answer';
import { qk } from '@/lib/query-keys';
import { toDelivered } from '@/lib/practice';
import { practiceService } from '@/services/ai';
import { useTheme } from '@/theme/ThemeProvider';
import type { AnswerValue } from '@/types/quiz';

function PracticeSessionScreenBody() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [confirm, setConfirm] = useState(false);
  const query = useQuery({ queryKey: qk.practice(sessionId), queryFn: () => practiceService.get(sessionId) });

  const submit = useMutation({
    mutationFn: () => practiceService.submit(sessionId, answers),
    onSuccess: (session) => {
      setConfirm(false);
      queryClient.setQueryData(qk.practice(sessionId), session);
      void queryClient.invalidateQueries({ queryKey: ['mastery'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const report = useMutation({ mutationFn: (questionId: string) => practiceService.report(sessionId, questionId, 'Câu hỏi chưa chính xác'), onSuccess: () => toast('Đã báo cáo câu hỏi cho giảng viên', 'success') });

  const session = query.data;
  const completed = session?.status === 'COMPLETED';
  const unanswered = session ? session.questions.filter((q, i) => !isAnswered(toDelivered(q, i), answers[q.id])).length : 0;

  return (
    <Screen
      back
      title="Luyện tập"
      subtitle={session?.topic_name ?? undefined}
      footer={
        session ? (
          <StickyFooter>
            <View className="flex-1">
              {completed ? (
                <AppButton label="Luyện tập lượt mới" size="lg" fullWidth variant="secondary" onPress={() => router.replace(`/practice/new?courseId=${session.course_id}${session.topic_id ? `&topicId=${session.topic_id}` : ''}`)} />
              ) : (
                <AppButton label="Nộp bài luyện tập" icon={Send} size="lg" fullWidth onPress={() => setConfirm(true)} />
              )}
            </View>
          </StickyFooter>
        ) : null
      }
    >
      <QueryView query={query}>
        {(s) => (
          <View className="gap-4 px-4 pt-2">
            {completed ? (
              <AppCard className="items-center gap-2 py-5" elevation="raised">
                <AppText variant="display" tone={(s.score ?? 0) >= 5 ? 'success' : 'danger'}>
                  {formatScore(s.score)}/10
                </AppText>
                <AppText variant="body" tone="fg2">
                  Đúng {s.correct_count}/{s.questions.length} câu · mức thành thạo đã được cập nhật
                </AppText>
              </AppCard>
            ) : null}
            {s.questions.map((q, index) => (
              <AppCard key={q.id} className={`gap-3 ${completed ? (q.correct ? 'border-success' : 'border-danger') : ''}`}>
                <View className="flex-row items-center gap-2">
                  <Badge label={`Câu ${index + 1}`} tone="primary" />
                  {completed ? q.correct ? <CheckCircle2 size={18} color={colors.success} /> : <XCircle size={18} color={colors.danger} /> : null}
                </View>
                <AppText variant="bodyL">{q.content}</AppText>
                <QuestionInput question={toDelivered(q, index)} value={(completed ? (q.answer as AnswerValue) : answers[q.id]) ?? undefined} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v as AnswerValue }))} disabled={completed} />
                {completed ? (
                  <View className="gap-2">
                    {!q.correct && q.correct_answer ? (
                      <View className="rounded-md bg-success-soft p-3">
                        <AppText variant="label" tone="success">
                          ĐÁP ÁN ĐÚNG
                        </AppText>
                        <AppText variant="body">{q.correct_answer}</AppText>
                      </View>
                    ) : null}
                    {q.explanation ? (
                      <AppText variant="body" tone="fg2">
                        💡 {q.explanation}
                      </AppText>
                    ) : null}
                    <AppButton label="Báo câu hỏi sai" icon={Flag} variant="ghost" size="sm" onPress={() => report.mutate(q.id)} />
                  </View>
                ) : null}
              </AppCard>
            ))}
          </View>
        )}
      </QueryView>
      <ConfirmSheet
        visible={confirm}
        title="Nộp bài luyện tập?"
        message={unanswered ? `Còn ${unanswered} câu chưa trả lời — các câu này sẽ tính là sai.` : 'Bạn sẽ xem đáp án và giải thích ngay sau khi nộp.'}
        confirmLabel="Nộp bài"
        cancelLabel="Làm tiếp"
        loading={submit.isPending}
        onConfirm={() => submit.mutate()}
        onCancel={() => setConfirm(false)}
      />
    </Screen>
  );
}

/** Phiên luyện tập dùng chung bộ câu hỏi với bài kiểm tra → cũng tắt hiệu ứng chuyển động. */
export default function PracticeSessionScreen() {
  return (
    <StillMotion>
      <PracticeSessionScreenBody />
    </StillMotion>
  );
}
