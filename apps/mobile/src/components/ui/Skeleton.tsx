import { useEffect } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme/ThemeProvider';
import { useMotionOff } from './Motion';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
}

/** Khối giữ chỗ khi tải (>1s); nhịp sáng-tối nhẹ, tắt khi Giảm chuyển động. */
export function Skeleton({ width = '100%', height = 14, radius = 8 }: SkeletonProps) {
  const { colors } = useTheme();
  const reduceMotion = useMotionOff();
  const opacity = useSharedValue(0.55);
  useEffect(() => {
    if (!reduceMotion) opacity.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [opacity, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: colors.border }, style]} />;
}

/** Bộ khung danh sách: thẻ có ảnh/biểu tượng + 2 dòng chữ. */
export function SkeletonList({ count = 4, withMedia = true }: { count?: number; withMedia?: boolean }) {
  return (
    <View className="gap-3 px-4 py-2" accessibilityLabel="Đang tải" accessibilityRole="progressbar">
      {Array.from({ length: count }, (_, index) => (
        <View key={index} className="flex-row items-center gap-3 rounded-card border border-border bg-surface p-4">
          {withMedia ? <Skeleton width={48} height={48} radius={12} /> : null}
          <View className="flex-1 gap-2">
            <Skeleton width="70%" height={14} />
            <Skeleton width="45%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Khung trang tổng quan: tiêu đề + thẻ lớn + lưới thẻ nhỏ. */
export function SkeletonDashboard() {
  return (
    <View className="gap-4 px-4 py-2" accessibilityLabel="Đang tải" accessibilityRole="progressbar">
      <Skeleton width="55%" height={24} />
      <Skeleton height={150} radius={16} />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Skeleton height={86} radius={16} />
        </View>
        <View className="flex-1">
          <Skeleton height={86} radius={16} />
        </View>
      </View>
      <Skeleton height={64} radius={16} />
      <Skeleton height={64} radius={16} />
    </View>
  );
}
