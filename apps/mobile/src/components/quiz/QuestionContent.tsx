import { memo } from 'react';
import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';
import { AppText } from '@/components/ui';
import type { ContentBlock } from '@/types/quiz';

/** Gộp nội dung cũ (`content`) với các khối text/ảnh/code như web (normalizeQuestionContentBlocks). */
export function contentBlocks(content: string, blocks: unknown): ContentBlock[] {
  const valid = Array.isArray(blocks)
    ? (blocks as ContentBlock[]).filter((b) => b && typeof b.id === 'string' && (b.type === 'text' ? typeof b.text === 'string' : b.type === 'image' ? typeof b.url === 'string' : b.type === 'code' && typeof b.code === 'string'))
    : [];
  const text = content.trim();
  const included = valid.some((b) => b.type === 'text' && b.text.trim() === text);
  return text && !included ? [{ id: 'legacy-text', type: 'text', text: content }, ...valid] : valid;
}

/** Hiển thị đề bài: văn bản, ảnh minh họa (chạm giữ để xem lớn ở renderer), khối mã. */
export const QuestionContent = memo(function QuestionContent({ content, blocks }: { content: string; blocks?: unknown }) {
  return (
    <View className="gap-3">
      {contentBlocks(content, blocks).map((block) =>
        block.type === 'text' ? (
          <AppText key={block.id} variant="bodyL" selectable={false}>
            {block.text}
          </AppText>
        ) : block.type === 'image' ? (
          <Image key={block.id} source={{ uri: block.url }} style={{ width: '100%', aspectRatio: 16 / 10, borderRadius: 12 }} contentFit="contain" accessibilityLabel={block.alt ?? 'Hình minh họa câu hỏi'} />
        ) : (
          <ScrollView key={block.id} horizontal className="rounded-md bg-elevated p-3" contentContainerStyle={{ paddingRight: 12 }}>
            <AppText variant="mono">{block.code}</AppText>
          </ScrollView>
        ),
      )}
    </View>
  );
});
