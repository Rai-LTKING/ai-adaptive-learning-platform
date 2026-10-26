import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, heroGradient } from '@/theme/tokens';
import { AppText } from './AppText';
import { Avatar } from './Avatar';

/** Viên nhãn trên banner (web: "CỔNG SINH VIÊN", "MSSV: …"). */
export function HeroPill({ label, mono }: { label: string; mono?: boolean }) {
  return (
    <View className="self-start rounded-full border px-2.5 py-0.5" style={{ backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.22)' }}>
      <AppText variant="caption" tone="white" style={{ fontFamily: mono ? fonts.bold : fonts.black, fontSize: 10, lineHeight: 15, letterSpacing: mono ? 0.2 : 0.8, textTransform: mono ? 'none' : 'uppercase' }}>
        {label}
      </AppText>
    </View>
  );
}

/**
 * Banner chào mừng đầu trang tổng quan, như web (gradient brand-700 → indigo-700 → slate-900, chữ trắng).
 * `overlap` chừa khoảng dưới để hàng thẻ KPI phía sau đè lên (web: -mt-6).
 */
export function HeroBanner({
  name,
  avatarUrl,
  pills,
  title,
  subtitle,
  right,
  overlap = 28,
  children,
}: {
  name?: string | null;
  avatarUrl?: string | null;
  pills?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  overlap?: number;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient colors={heroGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 8, paddingBottom: 20 + overlap, paddingHorizontal: 16 }}>
      <View className="flex-row items-center justify-end" style={{ minHeight: 44 }}>
        {right}
      </View>
      <View className="flex-row items-center gap-3">
        {name !== undefined ? (
          <View className="rounded-2xl" style={{ padding: 3, backgroundColor: 'rgba(255,255,255,0.2)' }}>
            <Avatar name={name} uri={avatarUrl} size={56} rounded={16} />
          </View>
        ) : null}
        <View className="flex-1 gap-1">
          {pills ? <View className="flex-row flex-wrap gap-1.5">{pills}</View> : null}
          <AppText variant="h1" tone="white" numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" style={{ color: '#C7D2FE' }} numberOfLines={2}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
      </View>
      {children}
    </LinearGradient>
  );
}
