import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type Palette } from '@/theme/tokens';
import { AppText, type TextTone } from './AppText';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'cyan' | 'info' | 'violet' | 'orange' | 'accent';

const TONES: Record<BadgeTone, { box: string; text: TextTone; icon: keyof Palette }> = {
  neutral: { box: 'bg-subtle', text: 'fg2', icon: 'fg2' },
  primary: { box: 'bg-primary-soft', text: 'primary', icon: 'primary' },
  success: { box: 'bg-success-soft', text: 'success', icon: 'success' },
  warning: { box: 'bg-warning-soft', text: 'warning', icon: 'warning' },
  danger: { box: 'bg-danger-soft', text: 'danger', icon: 'danger' },
  cyan: { box: 'bg-cyan-soft', text: 'cyan', icon: 'cyan' },
  info: { box: 'bg-info-soft', text: 'info', icon: 'info' },
  violet: { box: 'bg-violet-soft', text: 'violet', icon: 'violet' },
    orange: { box: 'bg-orange-soft', text: 'orange', icon: 'orange' },
  accent: { box: 'bg-accent-soft', text: 'accent', icon: 'accent' },
};

/** Nhãn trạng thái kiểu web: chữ hoa, rất đậm, giãn chữ. */
const BADGE_TEXT = { fontFamily: fonts.bold, fontSize: 10, lineHeight: 16, letterSpacing: 0.6, textTransform: 'uppercase' } as const;

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  /** Luôn kèm icon cho trạng thái quan trọng (không chỉ dựa vào màu). */
  icon?: LucideIcon;
  className?: string;
}

export function Badge({ label, tone = 'neutral', icon: Icon, className }: BadgeProps) {
  const { colors } = useTheme();
  const t = TONES[tone];
  return (
    <View className={`max-w-full flex-row items-center gap-1 self-start rounded-full px-2.5 py-0.5 ${t.box} ${className ?? ''}`}>
      {Icon ? <Icon size={12} color={colors[t.icon]} /> : null}
      <AppText variant="caption" tone={t.text} numberOfLines={1} style={[BADGE_TEXT, { flexShrink: 1 }]}>
        {label}
      </AppText>
    </View>
  );
}
