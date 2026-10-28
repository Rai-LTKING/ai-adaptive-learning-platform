import { useEffect, useMemo } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useMotionOff } from '@/components/ui/Motion';

const COLORS = ['#4F46E5', '#7C3AED', '#06B6D4', '#10B981', '#F59E0B', '#F43F5E'];

function Piece({ index, width, height }: { index: number; width: number; height: number }) {
  const progress = useSharedValue(0);
  const x = useMemo(() => ((index * 73) % 100) / 100 * width, [index, width]);
    const drift = ((index % 5) - 2) * 12;
  // Nhẹ hơn trước: ≤ 1,4 giây, rơi nửa màn hình, xoay tối đa nửa vòng.
  useEffect(() => {
    progress.value = withDelay((index % 8) * 40, withTiming(1, { duration: 1000 + (index % 6) * 60, easing: Easing.out(Easing.quad) }));
  }, [index, progress]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -20 + progress.value * (height * 0.5) }, { translateX: progress.value * drift }, { rotate: `${progress.value * 180 + index * 20}deg` }],
    opacity: 1 - progress.value * 0.9,
  }));
  return <Animated.View style={[{ position: 'absolute', left: x, top: 0, width: 8, height: 14, borderRadius: 2, backgroundColor: COLORS[index % COLORS.length] }, style]} />;
}

/** Pháo hoa giấy khi hoàn thành khóa học (tắt khi bật Giảm chuyển động). */
export function Confetti({ count = 20 }: { count?: number }) {
  const reduceMotion = useMotionOff();
  const { width, height } = useWindowDimensions();
  if (reduceMotion) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, i) => (
        <Piece key={i} index={i} width={width} height={height} />
      ))}
    </View>
  );
}
