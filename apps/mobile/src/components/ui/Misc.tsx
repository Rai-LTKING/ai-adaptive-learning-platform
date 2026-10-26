import { Search, X, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type Palette } from '@/theme/tokens';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

/** Giá trị trễ (debounce) — dùng cho ô tìm kiếm. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function SearchBar({ value, onChangeText, placeholder = 'Tìm kiếm', label = 'Tìm kiếm' }: { value: string; onChangeText: (text: string) => void; placeholder?: string; label?: string }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-2 rounded-button border border-border bg-surface px-3" style={{ minHeight: 46 }}>
      <Search size={18} color={colors.muted} />
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        autoCorrect={false}
        style={{ flex: 1, color: colors.fg, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 10 }}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Xóa nội dung tìm kiếm" hitSlop={10} onPress={() => onChangeText('')} className="h-9 w-9 items-center justify-center">
          <X size={16} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionHeader({ title, actionLabel, onAction, className }: { title: string; actionLabel?: string; onAction?: () => void; className?: string }) {
  return (
    <View className={`flex-row items-center justify-between px-4 ${className ?? ''}`}>
      <AppText variant="h2" accessibilityRole="header">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10} className="min-h-[44px] justify-center">
          <AppText variant="bodyStrong" tone="primary">
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function StatTile({ label, value, icon: Icon, tone = 'primary', hint, onPress }: { label: string; value: string | number; icon?: LucideIcon; tone?: keyof Palette; hint?: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <AppCard onPress={onPress} className="flex-1 gap-2" accessibilityLabel={`${label}: ${value}`}>
      <View className="flex-row items-center justify-between">
        <AppText variant="caption" tone="muted" numberOfLines={1} className="flex-1">
          {label}
        </AppText>
        {Icon ? <Icon size={18} color={colors[tone]} /> : null}
      </View>
      <AppText variant="h1">{value}</AppText>
      {hint ? (
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {hint}
        </AppText>
      ) : null}
    </AppCard>
  );
}

/** Nút nổi (VD: mở AI Tutor). */
export function Fab({ icon: Icon, label, onPress, tone = 'cyan' }: { icon: LucideIcon; label: string; onPress: () => void; tone?: keyof Palette }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <PressableScale
      accessibilityLabel={label}
      onPress={onPress}
      className="absolute right-4 h-14 w-14 items-center justify-center rounded-full"
      style={{
        bottom: 16 + Math.max(0, insets.bottom - 8),
        backgroundColor: colors[tone],
        shadowColor: colors[tone],
        shadowOpacity: 0.35,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
        elevation: 6,
      }}
    >
      <Icon size={24} color={colors.onPrimary} />
    </PressableScale>
  );
}

/** Thanh hành động dính đáy màn hình (vùng ngón cái). */
export function StickyFooter({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-row gap-3 border-t border-border bg-surface px-4 pt-3" style={{ paddingBottom: Math.max(12, insets.bottom + 4) }}>
      {children}
    </View>
  );
}

export function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-3 py-1.5">
      <AppText variant="body" tone="muted">
        {label}
      </AppText>
      <AppText variant="bodyStrong" className="flex-1" align="right">
        {value}
      </AppText>
    </View>
  );
}
