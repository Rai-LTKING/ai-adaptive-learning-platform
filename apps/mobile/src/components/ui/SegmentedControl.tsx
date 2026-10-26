import { Pressable, View } from 'react-native';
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

export function SegmentedControl<T extends string>({ segments, value, onChange, className }: SegmentedControlProps<T>) {
  return (
    <View accessibilityRole="tablist" className={`flex-row rounded-button border border-border bg-bg p-1 ${className ?? ''}`}>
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
            className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-md ${active ? 'bg-surface' : ''}`}
            style={{ minHeight: 38 }}
          >
            <AppText variant={active ? 'bodyStrong' : 'body'} tone={active ? 'fg' : 'muted'} numberOfLines={1}>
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
