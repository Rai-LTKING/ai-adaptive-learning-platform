import { Children, type ReactNode } from 'react';
import { Text, type TextProps } from 'react-native';
import { typography, type TextVariant } from '@/theme/tokens';

export type TextTone = 'fg' | 'fg2' | 'muted' | 'primary' | 'onPrimary' | 'onInk' | 'success' | 'warning' | 'danger' | 'cyan' | 'violet' | 'info' | 'orange' | 'accent' | 'white';

const TONE_CLASS: Record<TextTone, string> = {
  fg: 'text-fg',
  fg2: 'text-fg2',
  muted: 'text-muted',
  primary: 'text-primary',
  onPrimary: 'text-on-primary',
  onInk: 'text-on-ink',
  info: 'text-info',
  // Chữ trên nền gradient thương hiệu (giống nhau ở cả 2 chế độ).
  white: 'text-white',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  cyan: 'text-cyan',
  violet: 'text-violet',
  orange: 'text-orange',
  accent: 'text-accent',
};

/** Nhãn kiểu web: chữ hoa, giãn chữ (uppercase tracking-wider). */
const LABEL_CASE = { textTransform: 'uppercase' } as const;

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
  className?: string;
}

/**
 * Dính số với chữ liền sau bằng khoảng trắng không ngắt (NBSP): "4 ngày", "50 phút", "2/3 bài" không bao giờ bị
 * tách thành hai dòng. Chỉ áp cho chuỗi con trực tiếp; trình đọc màn hình vẫn đọc như khoảng trắng thường.
 */
export function keepNumbersTogether(text: string): string {
  return text.replace(/(\d[\d.,/%]*) (?=[^\s·•—–-])/g, '$1\u00A0');
}

function glue(children: ReactNode): ReactNode {
  if (typeof children === 'string') return keepNumbersTogether(children);
  if (Array.isArray(children)) return Children.map(children, (child) => (typeof child === 'string' ? keepNumbersTogether(child) : child));
  return children;
}

/** Chữ theo thang typography của design system (Be Vietnam Pro, hỗ trợ đủ dấu tiếng Việt). */
export function AppText({ variant = 'body', tone = 'fg', align, className, style, children, ...rest }: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      className={`${TONE_CLASS[tone]} ${className ?? ''}`}
      style={[typography[variant], variant === 'label' ? LABEL_CASE : null, align ? { textAlign: align } : null, style]}
      {...rest}
    >
      {glue(children)}
    </Text>
  );
}
