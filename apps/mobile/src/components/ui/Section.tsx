import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type Palette } from '@/theme/tokens';
import { AppCard } from './AppCard';
import { PressableFade } from './PressableScale';
import { AppText } from './AppText';
import { IconTile } from './Misc';

export interface SectionProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  tone?: keyof Palette;
  /** Liên kết bên phải đầu khung (VD "Xem tất cả"). */
  actionLabel?: string;
  onAction?: () => void;
  /** Nút tùy biến bên phải (thay cho actionLabel). */
  right?: ReactNode;
  children: ReactNode;
  /** Nội dung sát mép khung (danh sách có đường kẻ, dải cuộn ngang…). */
  flush?: boolean;
  className?: string;
}

/**
 * Khung nội dung như các khối trên web: thẻ trắng bo lớn, đầu khung (icon + tiêu đề + mô tả + hành động)
 * ngăn với phần thân bằng đường kẻ — giúp các phần trên một màn tách bạch, không dính vào nhau.
 */
export function Section({ title, subtitle, icon, tone = 'primary', actionLabel, onAction, right, children, flush, className }: SectionProps) {
  const { colors } = useTheme();
  return (
    <AppCard padded={false} className={className}>
      <View className="flex-row items-center gap-3 px-4 pb-3 pt-4">
        {icon ? <IconTile icon={icon} tone={tone} size={36} /> : null}
        <View className="flex-1">
          <AppText variant="h2" accessibilityRole="header" numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" tone="muted" numberOfLines={2}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {right}
        {actionLabel && onAction ? (
          <PressableFade accessibilityRole="button" accessibilityLabel={actionLabel} onPress={onAction} hitSlop={8} className="min-h-[40px] flex-row items-center gap-0.5">
            <AppText variant="caption" tone="primary" style={{ fontFamily: fonts.bold }}>
              {actionLabel}
            </AppText>
            <ChevronRight size={14} color={colors.primary} />
          </PressableFade>
        ) : null}
      </View>
      <View className="h-px bg-border" />
      <View className={flush ? '' : 'gap-3 p-4'}>{children}</View>
    </AppCard>
  );
}

/**
 * Đầu trang kiểu bảng điều khiển web: nhãn nhỏ có icon, tiêu đề đậm, mô tả, hàng nút hành động,
 * ngăn với nội dung bằng đường kẻ dưới.
 */
export function PageIntro({ badge, badgeIcon: BadgeIcon, tone = 'violet', title, subtitle, actions }: { badge?: string; badgeIcon?: LucideIcon; tone?: keyof Palette; title: string; subtitle?: string; actions?: ReactNode }) {
  const { colors } = useTheme();
  const soft = { violet: colors.violetSoft, primary: colors.primarySoft, success: colors.successSoft, info: colors.infoSoft, warning: colors.warningSoft, danger: colors.dangerSoft } as Partial<Record<keyof Palette, string>>;
  return (
    <View className="gap-2 border-b border-border px-4 pb-4 pt-1">
      {badge ? (
        <View className="flex-row items-center gap-1.5 self-start rounded-lg px-2.5 py-1" style={{ backgroundColor: soft[tone] ?? colors.subtle }}>
          {BadgeIcon ? <BadgeIcon size={13} color={colors[tone]} /> : null}
          <AppText variant="label" style={{ color: colors[tone], fontFamily: fonts.bold }}>
            {badge}
          </AppText>
        </View>
      ) : null}
      <AppText variant="h1" numberOfLines={2}>
        {title}
      </AppText>
      {subtitle ? (
        <AppText variant="caption" tone="muted" numberOfLines={2}>
          {subtitle}
        </AppText>
      ) : null}
      {actions ? <View className="mt-1 flex-row flex-wrap gap-2">{actions}</View> : null}
    </View>
  );
}
