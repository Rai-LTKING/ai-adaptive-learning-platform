import { useRouter } from 'expo-router';
import { Bot, Layers } from 'lucide-react-native';
import { View } from 'react-native';
import { AppCard, AppText, ListItem } from '@/components/ui';

/** Tab "AI hỗ trợ" của bài học: hỏi AI Tutor theo ngữ cảnh bài, ôn thẻ ghi nhớ. */
export function LessonAiPanel({ courseId, lessonId, lessonTitle }: { courseId: string; lessonId: string; lessonTitle: string }) {
  const router = useRouter();
  return (
    <View className="gap-3">
      <AppCard padded={false}>
        <ListItem icon={Bot} iconTone="cyan" title="Hỏi AI Tutor về bài này" subtitle={`Câu trả lời dựa trên tài liệu của "${lessonTitle}"`} onPress={() => router.push(`/tutor?courseId=${courseId}&lessonId=${lessonId}`)} />
        <ListItem icon={Layers} iconTone="success" title="Ôn thẻ ghi nhớ của khóa" subtitle="Lặp lại ngắt quãng (SM-2)" onPress={() => router.push(`/flashcards?courseId=${courseId}`)} />
      </AppCard>
      <AppText variant="caption" tone="muted">
        AI gợi ý cách làm chứ không làm bài hộ. Luôn kiểm tra lại với tài liệu gốc.
      </AppText>
    </View>
  );
}
