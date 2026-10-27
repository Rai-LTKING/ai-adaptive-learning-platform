import { memo } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { AppText } from '@/components/ui';
import { fonts } from '@/theme/tokens';

/** Dải số câu: chạm để chuyển câu; màu cho biết đã làm / đang xem / đánh dấu. Chỉ render lại khi các thông tin này đổi. */
export const QuestionStrip = memo(function QuestionStrip({ ids, answered, flags, index, onGo }: { ids: string[]; answered: ReadonlySet<string>; flags: readonly string[]; index: number; onGo: (index: number) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 8 }}>
      {ids.map((id, i) => {
        const done = answered.has(id);
        const flag = flags.includes(id);
        const current = i === index;
        return (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={`Đến câu ${i + 1}${done ? ', đã làm' : ', chưa làm'}${flag ? ', đã đánh dấu' : ''}`}
            onPress={() => onGo(i)}
            className={`h-9 w-9 items-center justify-center rounded-xl ${current ? 'bg-ink' : done ? 'bg-primary-soft' : 'bg-subtle'} ${flag && !current ? 'border-2 border-warning' : ''}`}
          >
            <AppText variant="caption" tone={current ? 'onInk' : done ? 'primary' : 'fg2'} style={{ fontFamily: fonts.bold }}>
              {i + 1}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});
