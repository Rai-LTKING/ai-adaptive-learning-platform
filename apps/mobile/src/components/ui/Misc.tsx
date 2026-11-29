import { LinearGradient } from 'expo-linear-gradient';
import { Search, X, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { brandGradient, fonts, type Palette } from '@/theme/tokens';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { PressableFade, PressableScale } from './PressableScale';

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
    <View className="flex-row items-center gap-2 rounded-xl border border-border bg-surface px-3.5" style={{ minHeight: 46 }}>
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

/** Tiêu đề cho dải thẻ nằm trên nền (web: tiêu đề font-black + dòng mô tả + liên kết "Xem tất cả →"). */
export function SectionHeader({ title, subtitle, actionLabel, onAction, className }: { title: string; subtitle?: string; actionLabel?: string; onAction?: () => void; className?: string }) {
  return (
    <View className={`flex-row items-end justify-between gap-3 px-4 ${className ?? ''}`}>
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
      {actionLabel && onAction ? (
        <PressableFade accessibilityRole="button" onPress={onAction} hitSlop={10} className="min-h-[40px] justify-center">
          <AppText variant="caption" tone="primary" style={{ fontFamily: fonts.bold }}>
            {actionLabel} →
          </AppText>
        </PressableFade>
      ) : null}
    </View>
  );
}

const SOFT: Partial<Record<keyof Palette, keyof Palette>> = {
  primary: 'primarySoft',
  cyan: 'cyanSoft',
  info: 'infoSoft',
  violet: 'violetSoft',
  success: 'successSoft',
  warning: 'warningSoft',
  orange: 'orangeSoft',
    danger: 'dangerSoft',
  accent: 'accentSoft',
};

/** Ô màu nhạt chứa icon (web: w-12 h-12 rounded-xl bg-blue-50 text-blue-600). */
export function IconTile({ icon: Icon, tone = 'primary', size = 44 }: { icon: LucideIcon; tone?: keyof Palette; size?: number }) {
  const { colors } = useTheme();
  return (
    <View className="items-center justify-center rounded-xl" style={{ width: size, height: size, backgroundColor: colors[SOFT[tone] ?? 'subtle'] }}>
      <Icon size={Math.round(size * 0.5)} color={colors[tone]} />
    </View>
  );
}

/** Thẻ KPI như web: nhãn chữ hoa nhỏ, số lớn đậm theo màu, icon trong ô màu nhạt bên phải. */
export function StatTile({ label, value, unit, icon: Icon, tone = 'primary', hint, onPress }: { label: string; value: string | number; unit?: string; icon?: LucideIcon; tone?: keyof Palette; hint?: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    // Bố cục dọc: biểu tượng → số → nhãn. Số luôn nằm cùng một hàng giữa các thẻ cạnh nhau dù nhãn dài/ngắn.
    <AppCard onPress={onPress} className="flex-1 gap-2" accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}`}>
      {Icon ? <IconTile icon={Icon} tone={tone} size={36} /> : null}
      <View className="gap-0.5">
                {/* Số và đơn vị cùng một dòng, cỡ chữ cố định để các ô cạnh nhau đều nhau. */}
        <View className="flex-row items-baseline gap-1">
          {/* Giá trị dài ("13 giờ 10 phút") thu nhỏ cho vừa ô thay vì bị cắt "13 giờ 10 p…". */}
          <AppText variant="h1" style={{ color: colors[tone], flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {value}
          </AppText>
          {unit ? (
            <AppText variant="caption" tone="muted" numberOfLines={1} style={{ fontFamily: fonts.semibold }}>
              {unit}
            </AppText>
          ) : null}
        </View>
        <AppText variant="label" tone="muted" numberOfLines={2}>
          {label}
        </AppText>
        {hint ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {hint}
          </AppText>
        ) : null}
      </View>
    </AppCard>
  );
}

/**
 * Chỉ số trong dòng chữ: nhãn mờ + giá trị đậm ("Tiến độ **21%**") — phân biệt nhãn/giá trị bằng độ đậm
 * thay cho dấu hai chấm, cả cụm không bị ngắt dòng giữa chừng.
 */
export function Metric({ label, value, tone }: { label: string; value: string | number; tone?: keyof Palette }) {
  const { colors } = useTheme();
  return (
    <AppText variant="caption" tone="muted" numberOfLines={1}>
      {label.replace(/ /g, '\u00A0')}{'\u00A0'}
      <AppText variant="caption" tone="fg" style={[{ fontFamily: fonts.bold }, tone ? { color: colors[tone] } : null]}>
        {String(value).replace(/ /g, '\u00A0')}
      </AppText>
    </AppText>
  );
}

/** Ô chỉ số trong lưới 2 cột: nhãn nhỏ mờ ở trên, giá trị đậm ở dưới. */
export function InfoPair({ label, value, tone }: { label: string; value: string | number; tone?: keyof Palette }) {
  const { colors } = useTheme();
  return (
    <View className="rounded-xl bg-bg px-3 py-2" style={{ width: '48.5%' }} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
      <AppText variant="bodyStrong" numberOfLines={1} style={tone ? { color: colors[tone] } : undefined}>
        {value}
      </AppText>
    </View>
  );
}

/** Lưới 2 cột cho các InfoPair. */
export function InfoGrid({ children }: { children: React.ReactNode }) {
  return <View className="flex-row flex-wrap justify-between gap-y-2">{children}</View>;
}

/** Nút nổi (VD: mở AI Tutor) — gradient thương hiệu có bóng màu như nút chính của web. */
export function Fab({ icon: Icon, label, onPress, tone }: { icon: LucideIcon; label: string; onPress: () => void; tone?: keyof Palette }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <PressableScale
      accessibilityLabel={label}
      onPress={onPress}
      className="absolute right-4 h-14 w-14 overflow-hidden rounded-2xl"
      style={{ bottom: 16 + Math.max(0, insets.bottom - 8), shadowColor: '#4F46E5', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
    >
      {tone ? (
        <View className="flex-1 items-center justify-center" style={{ backgroundColor: colors[tone] }}>
          <Icon size={24} color="#FFFFFF" />
        </View>
      ) : (
        <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={24} color="#FFFFFF" />
        </LinearGradient>
      )}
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
