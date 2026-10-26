import { useRouter } from 'expo-router';
import { Bot, Sparkles, Users, type LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/auth/BrandMark';
import { AppButton, AppText } from '@/components/ui';
import { usePrefs } from '@/stores/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';

interface Slide {
  key: string;
  icon: LucideIcon;
  tone: keyof Palette;
  title: string;
  body: string;
}

const SLIDES: Slide[] = [
  { key: 'adaptive', icon: Sparkles, tone: 'primary', title: 'Lộ trình học riêng cho bạn', body: 'Hệ thống theo dõi mức thành thạo từng chủ đề và gợi ý việc nên làm tiếp: bài sắp tới hạn, phần cần ôn, thẻ ghi nhớ đến hạn.' },
  { key: 'collab', icon: Users, tone: 'violet', title: 'Học nhóm theo thời gian thực', body: 'Nhắn tin, chia việc trên bảng Kanban và vào lớp học trực tuyến cùng giảng viên ngay trên điện thoại.' },
  { key: 'tutor', icon: Bot, tone: 'cyan', title: 'Trợ lý học thuật AI', body: 'Hỏi đáp dựa trên tài liệu môn học, có trích dẫn nguồn rõ ràng. AI gợi ý cách làm chứ không làm bài hộ.' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const markSeen = usePrefs((state) => state.markOnboardingSeen);
  const listRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const last = index === SLIDES.length - 1;

  const finish = () => {
    markSeen();
    router.replace('/login');
  };

  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    if (viewableItems[0]?.index != null) setIndex(viewableItems[0].index);
  }).current;

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top, paddingBottom: insets.bottom + 16 }}>
      <View className="flex-row items-center justify-between px-4" style={{ minHeight: 56 }}>
        <BrandMark size={36} withName={false} />
        <Pressable accessibilityRole="button" onPress={finish} hitSlop={10} className="min-h-[44px] justify-center px-2">
          <AppText variant="bodyStrong" tone="muted">
            Bỏ qua
          </AppText>
        </Pressable>
      </View>
      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(item) => item.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item }) => {
          const Icon = item.icon;
          return (
            <View style={{ width }} className="flex-1 justify-center px-8">
              <View className="mb-10 h-40 w-40 items-center justify-center self-center rounded-full bg-primary-soft">
                <View className="h-24 w-24 items-center justify-center rounded-full bg-surface">
                  <Icon size={48} color={colors[item.tone]} />
                </View>
              </View>
              <AppText variant="display" align="center">
                {item.title}
              </AppText>
              <AppText variant="bodyL" tone="fg2" align="center" className="mt-3">
                {item.body}
              </AppText>
            </View>
          );
        }}
      />
      <View className="flex-row justify-center gap-2 pb-6" accessibilityLabel={`Trang ${index + 1} trên ${SLIDES.length}`}>
        {SLIDES.map((slide, i) => (
          <View key={slide.key} className={`h-2 rounded-full ${i === index ? 'w-6 bg-primary' : 'w-2 bg-border'}`} />
        ))}
      </View>
      <View className="px-4">
        <AppButton
          label={last ? 'Bắt đầu học' : 'Tiếp theo'}
          size="lg"
          fullWidth
          onPress={() => (last ? finish() : listRef.current?.scrollToIndex({ index: index + 1, animated: true }))}
        />
      </View>
    </View>
  );
}
