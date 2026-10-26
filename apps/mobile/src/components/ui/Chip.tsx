import { Check, type LucideIcon } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: LucideIcon;
  count?: number;
}

export function Chip({ label, selected, onPress, icon: Icon, count }: ChipProps) {
  const { colors } = useTheme();
  const tint = selected ? colors.onInk : colors.fg2;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={count !== undefined ? `${label}, ${count}` : label}
      onPress={() => {
        haptics.selection();
        onPress?.();
      }}
      className={`h-9 flex-row items-center gap-1.5 rounded-full border px-3.5 ${selected ? 'border-ink bg-ink' : 'border-border bg-surface'}`}
    >
      {selected ? <Check size={14} color={tint} /> : Icon ? <Icon size={14} color={tint} /> : null}
      <AppText variant="caption" tone={selected ? 'onInk' : 'fg2'} style={{ fontFamily: fonts.bold }}>
        {label}
        {count !== undefined ? ` · ${count}` : ''}
      </AppText>
    </PressableScale>
  );
}

/** Hàng chip cuộn ngang (bộ lọc). */
export function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {children}
      <View style={{ width: 4 }} />
    </ScrollView>
  );
}
