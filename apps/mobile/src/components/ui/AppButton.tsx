import { LinearGradient } from 'expo-linear-gradient';
import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { brandGradient, fonts, type Palette } from '@/theme/tokens';
import { AppText, type TextTone } from './AppText';
import { PressableScale } from './PressableScale';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
export type ButtonSize = 'sm' | 'md' | 'lg';

// Giống web: nút chính gradient brand-600 → indigo-700 có bóng màu; nút phụ nền slate-50 viền slate-200.
const VARIANT: Record<ButtonVariant, { box: string; tone: TextTone; icon: keyof Palette | 'white' }> = {
  primary: { box: '', tone: 'white', icon: 'white' },
  secondary: { box: 'bg-bg border border-border', tone: 'fg', icon: 'fg2' },
  ghost: { box: 'bg-transparent', tone: 'primary', icon: 'primary' },
  danger: { box: 'bg-danger', tone: 'white', icon: 'white' },
  soft: { box: 'bg-primary-soft', tone: 'primary', icon: 'primary' },
};

const SIZE: Record<ButtonSize, { pad: number; minHeight: number; icon: number }> = {
  sm: { pad: 12, minHeight: 36, icon: 16 },
  md: { pad: 16, minHeight: 46, icon: 18 },
  lg: { pad: 20, minHeight: 52, icon: 20 },
};

export interface AppButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  /** Rung khi bấm (mặc định với nút chính). */
  haptic?: boolean;
  accessibilityHint?: string;
  className?: string;
  testID?: string;
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  loading,
  disabled,
  fullWidth,
  haptic = variant === 'primary' || variant === 'danger',
  accessibilityHint,
  className,
  testID,
}: AppButtonProps) {
  const { colors } = useTheme();
  const v = VARIANT[variant];
  const s = SIZE[size];
  const inactive = disabled || loading;
  const iconColor = v.icon === 'white' ? '#FFFFFF' : colors[v.icon];
  const shadow =
    variant === 'primary' && !inactive ? { shadowColor: '#4F46E5', shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 } : null;
  const content = (
    <View className="flex-row items-center justify-center gap-2" style={{ minHeight: s.minHeight, paddingHorizontal: s.pad }}>
      {loading ? <ActivityIndicator size="small" color={iconColor} /> : Icon ? <Icon size={s.icon} color={iconColor} /> : null}
      <AppText variant={size === 'sm' ? 'caption' : 'bodyStrong'} tone={v.tone} numberOfLines={1} style={size === 'sm' ? { fontFamily: fonts.bold, flexShrink: 1 } : { flexShrink: 1 }}>
        {label}
      </AppText>
      {IconRight && !loading ? <IconRight size={s.icon} color={iconColor} /> : null}
    </View>
  );

  return (
    <PressableScale
      testID={testID}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={() => {
        if (haptic) haptics.light();
        onPress?.();
      }}
      className={`overflow-hidden rounded-button ${v.box} ${fullWidth ? 'self-stretch' : 'self-start'} ${inactive ? 'opacity-50' : ''} ${className ?? ''}`}
      style={[{ minHeight: s.minHeight }, shadow]}
    >
      {variant === 'primary' ? (
        <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 12 }}>
          {content}
        </LinearGradient>
      ) : (
        content
      )}
    </PressableScale>
  );
}
