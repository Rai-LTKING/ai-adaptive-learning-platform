import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { PressableScale } from './PressableScale';

export interface AppCardProps extends ViewProps {
  children: ReactNode;
  onPress?: () => void;
  /** Mức nổi: 'flat' viền + bóng rất nhẹ như web (shadow-sm), 'raised' bóng rõ hơn. */
  elevation?: 'flat' | 'raised';
  padded?: boolean;
  className?: string;
  accessibilityLabel?: string;
}

export function AppCard({ children, onPress, elevation = 'flat', padded = true, className, accessibilityLabel, style, ...rest }: AppCardProps) {
  const { scheme } = useTheme();
  const shadow =
    scheme === 'light'
      ? elevation === 'raised'
        ? { shadowColor: '#0F172A', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 }
        : { shadowColor: '#0F172A', shadowOpacity: 0.04, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 }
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
