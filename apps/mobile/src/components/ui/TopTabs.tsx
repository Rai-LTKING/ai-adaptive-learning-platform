import { Pressable, ScrollView, View } from 'react-native';
import { haptics } from '@/lib/haptics';
import { fonts } from '@/theme/tokens';
import { AppText } from './AppText';

export interface TopTab<T extends string> {
  value: T;
  label: string;
}

/** Thanh tab dạng viên thuốc như bảng điều khiển web: tab đang chọn nền đậm (slate-900), còn lại thẻ trắng có viền. */
export function TopTabs<T extends string>({ tabs, value, onChange }: { tabs: TopTab<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <View className="border-b border-border bg-bg">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }} accessibilityRole="tablist">
        {tabs.map((tab) => {
          const active = tab.value === value;
          return (
            <Pressable
              key={tab.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (!active) haptics.selection();
                onChange(tab.value);
              }}
              className={`items-center justify-center rounded-2xl px-4 ${active ? 'bg-ink' : 'border border-border bg-surface'}`}
              style={{ minHeight: 40 }}
            >
              <AppText variant="caption" tone={active ? 'onInk' : 'fg2'} style={{ fontFamily: fonts.extrabold }}>
                {tab.label}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
