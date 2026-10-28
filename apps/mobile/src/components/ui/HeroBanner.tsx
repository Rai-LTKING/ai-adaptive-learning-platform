import { setStatusBarStyle } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback } from 'react';
import { useTheme } from '@/theme/ThemeProvider';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { fonts, heroGlow, heroGradient } from '@/theme/tokens';
import { AppText } from './AppText';
import { Avatar } from './Avatar';

/**
 * Nền cố định sau thanh trạng thái cho màn có banner gradient: khi cuộn, nội dung không chui xuống dưới giờ/pin,
 * và biểu tượng thanh trạng thái chuyển sang màu trắng trong lúc màn này đang mở.
 */
export function HeroStatusCover() {
  const insets = useSafeAreaInsets();
  const { scheme } = useTheme();
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle(scheme === 'dark' ? 'light' : 'dark');
    }, [scheme]),
  );
  return <View pointerEvents="none" className="absolute left-0 right-0 top-0" style={{ height: insets.top, backgroundColor: heroGradient[0] }} />;
}

/** Viên nhãn trên banner (web: "CỔNG SINH VIÊN", "MSSV: …"). */
export function HeroPill({ label, mono }: { label: string; mono?: boolean }) {
  return (
    <View className="self-start rounded-full border px-2.5 py-0.5" style={{ backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.22)' }}>
      <AppText variant="caption" tone="white" style={{ fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: mono ? 0.2 : 0.8, textTransform: mono ? 'none' : 'uppercase' }}>
        {label}
      </AppText>
    </View>
  );
}

/** Lớp trang trí của hero: hoạ tiết chấm rất mờ + hai vệt sáng (amber, violet). Không nhận chạm, không đọc bởi trình đọc màn hình. */
function HeroDecor() {
  return (
    <View pointerEvents="none" className="absolute inset-0" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="hero-dots" width={18} height={18} patternUnits="userSpaceOnUse">
            <Circle cx={2} cy={2} r={1.2} fill="#FFFFFF" fillOpacity={0.09} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#hero-dots)" />
      </Svg>
      <View style={{ position: 'absolute', right: -60, top: -50, width: 190, height: 190, borderRadius: 95, backgroundColor: heroGlow }} />
      <View style={{ position: 'absolute', left: -40, bottom: -70, width: 170, height: 170, borderRadius: 85, backgroundColor: 'rgba(139, 92, 246, 0.18)' }} />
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
    <LinearGradient colors={heroGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top + 8, paddingBottom: 20 + overlap, paddingHorizontal: 16, overflow: 'hidden' }}>
      <HeroDecor />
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
