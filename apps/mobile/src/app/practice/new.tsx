import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Dumbbell, Target } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { AppButton, AppCard, AppText, Badge, ProgressBar, QueryView, Screen, SegmentedControl, StickyFooter, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { qk } from '@/lib/query-keys';
import { practiceService } from '@/services/ai';
import { adaptiveService } from '@/services/engagement';
import { weakFirst } from '@/lib/practice';
import { useTheme } from '@/theme/ThemeProvider';

const COUNTS = ['3', '5', '10'] as const;

export default function NewPracticeScreen() {
  const params = useLocalSearchParams<{ courseId: string; topicId?: string; lessonId?: string }>();
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const [topicId, setTopicId] = useState<string | undefined>(params.topicId);
  const [count, setCount] = useState<(typeof COUNTS)[number]>('5');
  const mastery = useQuery({ queryKey: qk.mastery(params.courseId), queryFn: () => adaptiveService.mastery(params.courseId) });

  const [generating, setGenerating] = useState<string | null>(null);
  const start = useMutation({
    mutationFn: () => {
      // Đơn vị kiến thức theo bài học (khóa chưa gắn chủ đề) → luyện theo bài, không gửi topic_id giả.
      const unit = (mastery.data ?? []).find((t) => t.topic_id === topicId);
      const lessonId = unit?.lesson_id ?? (topicId ? null : params.lessonId ?? null);
      return practiceService.start(
        { course_id: params.courseId, topic_id: unit?.lesson_id ? null : topicId ?? null, lesson_id: lessonId, count: Number(count) },
        (name) => setGenerating(name ?? 'chủ đề này'),
      );
    },
    onSuccess: (session) => router.replace(`/practice/${session.id}`),
    onError: (error) => toast(errorMessage(error), 'error'),
    onSettled: () => setGenerating(null),
  });

  return (
    <Screen
      back
      title="Luyện tập thích ứng"
      subtitle="Củng cố chủ đề còn yếu"
      footer={
        <StickyFooter>
          <View className="flex-1">
            <AppButton label={`Bắt đầu ${count} câu`} icon={Dumbbell} size="lg" fullWidth loading={start.isPending} onPress={() => start.mutate()} />
          </View>
        </StickyFooter>
      }
    >
      <View className="gap-4 px-4 pt-2">
        {generating ? (
          <AppCard className="flex-row items-center gap-3 border-cyan bg-cyan-soft" accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.cyan} />
            <AppText variant="body" tone="fg2" className="flex-1">
              AI đang soạn thêm câu hỏi cho {generating}… Phiên luyện tập sẽ tự mở khi xong (thường dưới 1 phút).
            </AppText>
          </AppCard>
        ) : null}
        <AppCard className="gap-2">
          <AppText variant="h2">Số câu hỏi</AppText>
          <SegmentedControl segments={COUNTS.map((c) => ({ value: c, label: `${c} câu` }))} value={count} onChange={setCount} />
        </AppCard>
        <AppText variant="h2">Chọn chủ đề</AppText>
        {params.lessonId && !params.topicId ? (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: !topicId }}
            onPress={() => setTopicId(undefined)}
            className={`rounded-card border p-4 ${!topicId ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
          >
            <AppText variant="bodyStrong">Theo bài học hiện tại</AppText>
          </Pressable>
        ) : null}
        <QueryView query={mastery} empty={{ icon: Target, title: 'Chưa có dữ liệu thành thạo', body: 'Hệ thống sẽ chọn câu hỏi phù hợp từ ngân hàng của khóa.', compact: true }} compact>
          {(topics) => (
            <View className="gap-2" accessibilityRole="radiogroup">
              {weakFirst(topics).map((t) => {
                const checked = topicId === t.topic_id;
                const weak = t.mastery < 0.6;
                return (
                  <Pressable
                    key={t.topic_id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked }}
                    accessibilityLabel={`${t.topic_name}, thành thạo ${Math.round(t.mastery * 100)}%`}
                    onPress={() => setTopicId(t.topic_id)}
                    className={`gap-2 rounded-card border p-4 ${checked ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
                    style={{ borderWidth: checked ? 2 : 1 }}
                  >
                    <View className="flex-row items-center gap-2">
                      <AppText variant="bodyStrong" className="flex-1">
                        {t.topic_name}
                      </AppText>
                      {weak ? <Badge label="Cần ôn" tone="warning" icon={Target} /> : null}
                    </View>
                    <ProgressBar value={t.mastery * 100} height={6} tone={weak ? 'warning' : 'success'} />
                    <AppText variant="caption" tone="muted">
                      Thành thạo {Math.round(t.mastery * 100)}% · {t.attempts} lần làm
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          )}
        </QueryView>
        <AppText variant="caption" tone="muted">
          Câu hỏi luyện tập không tính vào điểm. Kết quả giúp cập nhật mức thành thạo của bạn.
        </AppText>
      </View>
    </Screen>
  );
}
