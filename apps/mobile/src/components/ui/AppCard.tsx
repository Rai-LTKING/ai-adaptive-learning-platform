import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from './PressableScale';

export interface AppCardProps extends ViewProps {
  children: ReactNode;
  onPress?: () => void;
  /** Mức nổi: 'flat' chỉ viền, 'raised' thêm bóng mềm (chế độ sáng). */
  elevation?: 'flat' | 'raised';
  padded?: boolean;
  className?: string;
  accessibilityLabel?: string;
}

export function AppCard({ children, onPress, elevation = 'flat', padded = true, className, accessibilityLabel, style, ...rest }: AppCardProps) {
  const { scheme } = useTheme();
  const shadow =
    elevation === 'raised' && scheme === 'light'
      ? { shadowColor: '#0F172A', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }
      : null;
  const classes = `rounded-card border border-border ${scheme === 'dark' && elevation === 'raised' ? 'bg-elevated' : 'bg-surface'} ${padded ? 'p-4' : ''} ${className ?? ''}`;

  if (onPress) {
    return (
      <PressableScale accessibilityLabel={accessibilityLabel} onPress={onPress} className={classes} style={[shadow, style]} {...rest}>
        {children}
      </PressableScale>
    );
  }
  return (
    <View className={classes} style={[shadow, style]} {...rest}>
      {children}
    </View>
  );
}
