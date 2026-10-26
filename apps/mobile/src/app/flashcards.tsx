import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Layers, PartyPopper, RotateCcw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { FlipCard } from '@/components/ai/FlipCard';
import { CourseListCard } from '@/components/course/CourseCards';
import { AppButton, AppCard, AppText, EmptyState, PressableScale, ProgressBar, QueryView, Screen, Skeleton, StickyFooter, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { GRADES, intervalLabel, nextQueue } from '@/lib/flashcards';
import { haptics } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { flashcardsService, type Flashcard, type FlashGrade } from '@/services/ai';
import { coursesService } from '@/services/courses';
import { useTheme } from '@/theme/ThemeProvider';

export default function FlashcardsScreen() {
  const params = useLocalSearchParams<{ courseId?: string }>();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [courseId, setCourseId] = useState(params.courseId);
  const [allCards, setAllCards] = useState(false);
  const [queue, setQueue] = useState<Flashcard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [saving, setSaving] = useState(false);

  const myCourses = useQuery({ queryKey: qk.myCourses, queryFn: coursesService.myCourses, enabled: !courseId });
  const deck = useQuery({ queryKey: [...qk.flashcards(courseId ?? ''), allCards], queryFn: () => flashcardsService.list(courseId as string, !allCards), enabled: !!courseId });

  useEffect(() => {
    if (deck.data) {
      setQueue(deck.data.items);
      setReviewed(0);
      setFlipped(false);
    }
  }, [deck.data]);

  if (!courseId) {
    return (
      <Screen back title="Ôn thẻ ghi nhớ" subtitle="Chọn khóa học" scroll={false}>
        <QueryView query={myCourses} isEmpty={(d) => d.length === 0} empty={{ icon: Layers, title: 'Chưa có khóa học', body: 'Ghi danh khóa học để có thẻ ghi nhớ.' }}>
          {(list) => <FlatList data={list} keyExtractor={(e) => e.id} contentContainerStyle={{ padding: 16, gap: 12 }} renderItem={({ item }) => <CourseListCard course={item.course} progress={item.progress_percentage} onPress={() => setCourseId(item.course_id)} />} />}
        </QueryView>
      </Screen>
    );
  }

  const current = queue?.[0];
  const total = reviewed + (queue?.length ?? 0);

  const grade = async (value: FlashGrade) => {
    if (!current || saving) return;
    setSaving(true);
    try {
      await flashcardsService.review(current.id, value);
      haptics.selection();
      setQueue((q) => (q ? nextQueue(q, current, value) : q));
      if (value !== 'AGAIN') setReviewed((n) => n + 1);
      setFlipped(false);
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const done = queue !== null && queue.length === 0 && deck.isSuccess;

  return (
    <Screen
      back
      title="Ôn thẻ ghi nhớ"
      subtitle={deck.data ? `${deck.data.stats.due} thẻ đến hạn · ${deck.data.stats.total} thẻ` : undefined}
      footer={
        current && !done ? (
          <StickyFooter>
            {flipped ? (
              <View className="flex-1 flex-row gap-2">
                {GRADES.map((g) => (
                  <PressableScale
                    key={g.grade}
                    accessibilityLabel={`${g.label}, ôn lại sau ${intervalLabel(current.preview?.[g.grade]) || 'sớm'}`}
                    disabled={saving}
                    onPress={() => void grade(g.grade)}
                    className="flex-1 items-center justify-center rounded-button py-2"
                    style={{ minHeight: 56, backgroundColor: colors[g.tone === 'primary' ? 'primarySoft' : g.tone === 'success' ? 'successSoft' : g.tone === 'warning' ? 'warningSoft' : 'dangerSoft'] }}
                  >
                    <AppText variant="bodyStrong" tone={g.tone}>
                      {g.label}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {intervalLabel(current.preview?.[g.grade])}
                    </AppText>
                  </PressableScale>
                ))}
              </View>
            ) : (
              <View className="flex-1">
                <AppButton label="Hiện đáp án" icon={RotateCcw} size="lg" fullWidth onPress={() => setFlipped(true)} />
              </View>
            )}
          </StickyFooter>
        ) : null
      }
    >
      <QueryView query={deck} skeleton={<View className="gap-4 p-4"><Skeleton height={8} /><Skeleton height={300} radius={24} /></View>}>
        {(data) =>
          done ? (
            reviewed > 0 ? (
              <View className="items-center gap-4 px-6 pt-10">
                <View className="h-20 w-20 items-center justify-center rounded-full bg-success-soft">
                  <PartyPopper size={34} color={colors.success} />
                </View>
                <AppText variant="display" align="center">
                  Xong phiên ôn tập!
                </AppText>
                <AppText variant="body" tone="fg2" align="center">
                  Bạn đã ôn {reviewed} thẻ. Hệ thống sẽ nhắc lại đúng lúc bạn sắp quên.
                </AppText>
                <AppButton label="Về khóa học" variant="secondary" onPress={() => router.replace(`/course/${courseId}`)} />
              </View>
            ) : (
              <EmptyState
                icon={Layers}
                title={data.stats.total ? 'Không có thẻ đến hạn hôm nay' : 'Chưa có thẻ ghi nhớ'}
                body={data.stats.total ? 'Bạn đã ôn hết. Có thể ôn thêm tất cả thẻ để nhớ lâu hơn.' : 'Mở một bài học, vào tab "AI hỗ trợ" và thêm bộ thẻ AI tạo vào bộ ôn.'}
                actionLabel={data.stats.total && !allCards ? 'Ôn tất cả thẻ' : undefined}
                onAction={data.stats.total && !allCards ? () => setAllCards(true) : undefined}
              />
            )
          ) : current ? (
            <View className="gap-4 px-4 pt-2">
              <View className="gap-1.5">
                <ProgressBar value={total ? (reviewed / total) * 100 : 0} label="Tiến độ phiên ôn" />
                <AppText variant="caption" tone="muted">
                  Đã ôn {reviewed}/{total} thẻ
                </AppText>
              </View>
              <FlipCard front={current.front} back={current.back} flipped={flipped} onFlip={() => setFlipped((f) => !f)} caption={current.lesson_title ?? undefined} />
              <AppCard className="flex-row gap-2">
                <AppText variant="caption" tone="muted" className="flex-1">
                  Lật thẻ, tự nhớ lại rồi chấm mức độ. "Lại" sẽ đưa thẻ về cuối phiên để ôn tiếp.
                </AppText>
              </AppCard>
            </View>
          ) : null
        }
      </QueryView>
    </Screen>
  );
}
