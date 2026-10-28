import { Pressable, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/lib/haptics';
import { AppText } from './AppText';

export interface Segment<T extends string> {
  value: T;
  label: string;
  badge?: number;
}

export interface SegmentedControlProps<T extends string> {
  segments: Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** Giống nút chuyển chế độ ở trang đăng nhập web: nền slate-100, mục đang chọn là thẻ trắng nổi. */
export function SegmentedControl<T extends string>({ segments, value, onChange, className }: SegmentedControlProps<T>) {
  const { scheme } = useTheme();
  const lifted = scheme === 'light' ? { shadowColor: '#0F172A', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 } : null;
  return (
    <View accessibilityRole="tablist" className={`flex-row rounded-2xl bg-subtle p-1.5 ${className ?? ''}`}>
      {segments.map((segment) => {
        const active = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) haptics.selection();
              onChange(segment.value);
            }}
            className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl px-2 ${active ? 'bg-surface' : ''}`}
            style={[{ minHeight: 38 }, active ? lifted : null]}
          >
            <AppText variant="bodyStrong" tone={active ? 'primary' : 'muted'} numberOfLines={1} style={{ flexShrink: 1 }}>
              {segment.label}
            </AppText>
            {segment.badge ? (
              <View className="min-w-[18px] items-center rounded-full bg-primary px-1">
                <AppText variant="caption" tone="onPrimary" style={{ fontSize: 10, lineHeight: 16 }}>
                  {segment.badge}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
