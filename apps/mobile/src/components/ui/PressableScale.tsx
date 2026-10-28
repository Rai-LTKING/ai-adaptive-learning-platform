import { useState } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useMotionOff } from './Motion';

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Mức thu nhỏ khi nhấn; 1 = tắt hiệu ứng. */
  pressedScale?: number;
}

/**
 * Pressable có hiệu ứng thu nhỏ nhẹ khi nhấn. Khi bật Giảm chuyển động hoặc trong vùng StillMotion (màn làm bài)
 * chỉ mờ nhẹ, không co giãn.
 * Dùng `Pressable` gốc để NativeWind áp `className` đầy đủ (khung, nền, flex-row…); hiệu ứng nhấn chỉ ghép thêm
 * `transform` vào `style`. (Bản trước bọc Reanimated: style động ghi đè mất style từ className trên máy thật.)
 */
export function PressableScale({ pressedScale = 0.97, onPressIn, onPressOut, style, disabled, ...rest }: PressableScaleProps) {
  const still = useMotionOff();
  const [pressed, setPressed] = useState(false);
  const scaled = pressed && !still && pressedScale !== 1;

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
            style={[style, scaled ? { transform: [{ scale: pressedScale }], opacity: 0.94 } : pressed && still ? { opacity: 0.85 } : null]}
      {...rest}
    />
  );
}

/** Link chữ, dòng danh sách: chỉ mờ khi nhấn (không co giãn), để mọi chỗ bấm được đều có phản hồi. */
export function PressableFade({ onPressIn, onPressOut, style, disabled, ...rest }: Omit<PressableScaleProps, 'pressedScale'>) {
  const [pressed, setPressed] = useState(false);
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
      style={[style, pressed ? { opacity: 0.6 } : null, disabled ? { opacity: 0.5 } : null]}
      {...rest}
    />
  );
}
