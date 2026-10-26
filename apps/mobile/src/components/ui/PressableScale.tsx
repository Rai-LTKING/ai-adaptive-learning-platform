import { useState } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Mức thu nhỏ khi nhấn; 1 = tắt hiệu ứng. */
  pressedScale?: number;
}

/**
 * Pressable có hiệu ứng thu nhỏ nhẹ khi nhấn (tắt khi bật Giảm chuyển động).
 * Dùng `Pressable` gốc để NativeWind áp `className` đầy đủ (khung, nền, flex-row…); hiệu ứng nhấn chỉ ghép thêm
 * `transform` vào `style`. (Bản trước bọc Reanimated: style động ghi đè mất style từ className trên máy thật.)
 */
export function PressableScale({ pressedScale = 0.97, onPressIn, onPressOut, style, disabled, ...rest }: PressableScaleProps) {
  const reduceMotion = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const scaled = pressed && !reduceMotion && pressedScale !== 1;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[style, scaled ? { transform: [{ scale: pressedScale }], opacity: 0.94 } : null]}
      {...rest}
    />
  );
}
