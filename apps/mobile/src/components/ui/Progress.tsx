import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';
import { brandGradient, motion, type Palette } from '@/theme/tokens';
import { AppText } from './AppText';
import { useMotionOff } from './Motion';

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export interface ProgressBarProps {
  value: number;
  tone?: keyof Palette;
  height?: number;
  label?: string;
}

export function ProgressBar({ value, tone = 'primary', height = 8, label }: ProgressBarProps) {
  const { colors } = useTheme();
  const reduceMotion = useMotionOff();
  const pct = clampPercent(value);
    // Bắt đầu ở giá trị hiện tại: vào lại màn không quét lại từ 0, chỉ chuyển động khi tiến độ đổi.
  const width = useSharedValue(pct);
  useEffect(() => {
    width.value = reduceMotion ? pct : withTiming(pct, { duration: motion.slow, easing: Easing.out(Easing.cubic) });
  }, [pct, reduceMotion, width]);
  const style = useAnimatedStyle(() => ({ width: `${width.value}%` }));

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      className="w-full overflow-hidden rounded-full bg-subtle"
      style={{ height }}
    >
      <Animated.View style={[{ height, borderRadius: height, overflow: 'hidden', backgroundColor: colors[tone] }, style]}>
        {/* Web: thanh tiến độ gradient brand-600 → indigo-600. */}
        {tone === 'primary' ? <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} /> : null}
      </Animated.View>
    </View>
  );
}

export interface ProgressRingProps {
  value: number;
  size?: number;
  stroke?: number;
  tone?: keyof Palette;
  label?: string;
  caption?: string;
}

export function ProgressRing({ value, size = 64, stroke = 7, tone = 'primary', label, caption }: ProgressRingProps) {
  const { colors } = useTheme();
  const pct = clampPercent(value);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View
      style={{ width: size, height: size }}
      accessibilityRole="progressbar"
      accessibilityLabel={caption}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      className="items-center justify-center"
    >
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.subtle} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors[tone]}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - pct / 100)}
          strokeLinecap="round"
        />
      </Svg>
      <AppText variant={size >= 80 ? 'h2' : 'bodyStrong'}>{label ?? `${Math.round(pct)}%`}</AppText>
    </View>
  );
}
