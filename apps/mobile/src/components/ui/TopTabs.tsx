import { Pressable, ScrollView, View } from 'react-native';
import { haptics } from '@/lib/haptics';
import { AppText } from './AppText';

export interface TopTab<T extends string> {
  value: T;
  label: string;
}

/** Thanh tab ngang có gạch chân (dùng trong chi tiết khóa học, bài học...). */
export function TopTabs<T extends string>({ tabs, value, onChange }: { tabs: TopTab<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <View className="border-b border-border bg-surface">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }} accessibilityRole="tablist">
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
              className="items-center px-3"
              style={{ minHeight: 46, justifyContent: 'center' }}
            >
              <AppText variant={active ? 'bodyStrong' : 'body'} tone={active ? 'primary' : 'muted'}>
                {tab.label}
              </AppText>
              <View className={`absolute bottom-0 left-2 right-2 h-0.5 rounded-full ${active ? 'bg-primary' : 'bg-transparent'}`} />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
