import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';
import { AppText, type TextTone } from './AppText';
import { PressableScale } from './PressableScale';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT: Record<ButtonVariant, { box: string; tone: TextTone; icon: keyof Palette }> = {
  primary: { box: 'bg-primary', tone: 'onPrimary', icon: 'onPrimary' },
  secondary: { box: 'bg-surface border border-border', tone: 'fg', icon: 'fg' },
  ghost: { box: 'bg-transparent', tone: 'primary', icon: 'primary' },
  danger: { box: 'bg-danger', tone: 'onPrimary', icon: 'onPrimary' },
  soft: { box: 'bg-primary-soft', tone: 'primary', icon: 'primary' },
};

const SIZE: Record<ButtonSize, { box: string; minHeight: number; icon: number }> = {
  sm: { box: 'px-3 rounded-md', minHeight: 36, icon: 16 },
  md: { box: 'px-4 rounded-button', minHeight: 44, icon: 18 },
  lg: { box: 'px-5 rounded-button', minHeight: 52, icon: 20 },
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
  const iconColor = colors[v.icon];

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
      className={`${v.box} ${s.box} ${fullWidth ? 'self-stretch' : 'self-start'} ${inactive ? 'opacity-50' : ''} ${className ?? ''}`}
      style={{ minHeight: s.minHeight }}
    >
      <View className="flex-1 flex-row items-center justify-center gap-2" style={{ minHeight: s.minHeight }}>
        {loading ? <ActivityIndicator size="small" color={iconColor} /> : Icon ? <Icon size={s.icon} color={iconColor} /> : null}
        <AppText variant={size === 'sm' ? 'caption' : 'bodyStrong'} tone={v.tone} numberOfLines={1}>
          {label}
        </AppText>
        {IconRight && !loading ? <IconRight size={s.icon} color={iconColor} /> : null}
      </View>
    </PressableScale>
  );
}
