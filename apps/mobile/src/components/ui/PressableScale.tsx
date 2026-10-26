import { cssInterop } from 'nativewind';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
// Cho phép className trên component động của Reanimated.
cssInterop(AnimatedPressable, { className: 'style' });

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Mức thu nhỏ khi nhấn; 1 = tắt hiệu ứng. */
  pressedScale?: number;
}

/** Pressable có hiệu ứng thu nhỏ nhẹ khi nhấn (tắt khi người dùng bật Giảm chuyển động). */
export function PressableScale({ pressedScale = 0.97, onPressIn, onPressOut, style, disabled, ...rest }: PressableScaleProps) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={(event) => {
        if (!reduceMotion) scale.value = withTiming(pressedScale, { duration: motion.press });
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        scale.value = withTiming(1, { duration: motion.press });
        onPressOut?.(event);
      }}
      style={[animatedStyle, style]}
      {...rest}
    />
  );
}
