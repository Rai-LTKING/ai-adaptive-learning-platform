import { Text, type TextProps } from 'react-native';
import { typography, type TextVariant } from '@/theme/tokens';

export type TextTone = 'fg' | 'fg2' | 'muted' | 'primary' | 'onPrimary' | 'success' | 'warning' | 'danger' | 'cyan' | 'violet';

const TONE_CLASS: Record<TextTone, string> = {
  fg: 'text-fg',
  fg2: 'text-fg2',
  muted: 'text-muted',
  primary: 'text-primary',
  onPrimary: 'text-on-primary',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  cyan: 'text-cyan',
  violet: 'text-violet',
};

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
  className?: string;
}

/** Chữ theo thang typography của design system (Be Vietnam Pro, hỗ trợ đủ dấu tiếng Việt). */
export function AppText({ variant = 'body', tone = 'fg', align, className, style, ...rest }: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      className={`${TONE_CLASS[tone]} ${className ?? ''}`}
      style={[typography[variant], align ? { textAlign: align } : null, style]}
      {...rest}
    />
  );
}
