import { useRouter } from 'expo-router';
import { RotateCcw } from 'lucide-react-native';
import { View } from 'react-native';
import { AppButton, AppCard, AppText } from '@/components/ui';
import { useQuizDrafts } from '@/stores/quiz-draft';
import { useTheme } from '@/theme/ThemeProvider';

/** Nhắc tiếp tục bài kiểm tra làm dở khi mở lại app (tương đương ActiveQuizResumePopup của web). */
export function ActiveQuizBanner() {
  const router = useRouter();
  const { colors } = useTheme();
  const activeId = useQuizDrafts((s) => s.activeAttemptId);
  const draft = useQuizDrafts((s) => (s.activeAttemptId ? s.drafts[s.activeAttemptId] : undefined));
  if (!activeId || !draft) return null;
  const answered = Object.keys(draft.answers).length;
  return (
    <AppCard className="mx-4 gap-2 border-warning bg-warning-soft" accessibilityRole="alert">
      <View className="flex-row items-center gap-2">
        <RotateCcw size={18} color={colors.warning} />
        <AppText variant="bodyStrong" className="flex-1">
          Bạn đang làm dở bài kiểm tra
        </AppText>
      </View>
      <AppText variant="body" tone="fg2">
        {draft.title} · đã trả lời {answered} câu. Đồng hồ vẫn đang chạy.
      </AppText>
      <AppButton label="Tiếp tục làm bài" size="sm" onPress={() => router.push(`/quiz/${draft.quizId}/take?courseId=${draft.courseId ?? ''}&resume=1`)} />
    </AppCard>
  );
}
