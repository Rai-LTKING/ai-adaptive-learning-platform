import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';
import { AppText } from './AppText';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  meta?: string;
  icon?: LucideIcon;
  iconTone?: keyof Palette;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  className?: string;
  accessibilityLabel?: string;
}

export function ListItem({ title, subtitle, meta, icon: Icon, iconTone = 'primary', left, right, onPress, chevron, destructive, className, accessibilityLabel }: ListItemProps) {
  const { colors } = useTheme();
  const content = (
    <View className={`flex-row items-center gap-3 px-4 py-3 ${className ?? ''}`} style={{ minHeight: 56 }}>
      {left ??
        (Icon ? (
          <View className="h-10 w-10 items-center justify-center rounded-md bg-bg">
            <Icon size={20} color={destructive ? colors.danger : colors[iconTone]} />
          </View>
        ) : null)}
      <View className="flex-1 gap-0.5">
        <AppText variant="bodyStrong" tone={destructive ? 'danger' : 'fg'} numberOfLines={2}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {meta ? (
        <AppText variant="caption" tone="muted">
          {meta}
        </AppText>
      ) : null}
      {right}
      {chevron || (onPress && chevron !== false && !right) ? <ChevronRight size={18} color={colors.muted} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}. ${subtitle}` : title)} onPress={onPress} android_ripple={{ color: colors.border }} style={({ pressed }) => (pressed && Platform.OS === 'ios' ? { backgroundColor: colors.subtle } : null)}>
      {content}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View className="h-px bg-border" style={{ marginLeft: inset }} />;
}
