import type { LucideIcon } from 'lucide-react-native';
import { createElement } from 'react';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

/** Kiểu tab bar thống nhất cho cả 3 vai trò. */
export function useTabScreenOptions() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.muted,
    tabBarStyle: {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      height: 60 + insets.bottom,
      paddingTop: 6,
      paddingBottom: Math.max(8, insets.bottom),
    },
    tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 12 },
    tabBarBadgeStyle: { backgroundColor: colors.danger, fontFamily: fonts.semibold, fontSize: 12 },
  } as const;
}

export function tabIcon(Icon: LucideIcon) {
  return ({ color, focused }: { color: ColorValue; focused: boolean }) => createElement(Icon, { size: 22, color: typeof color === 'string' ? color : undefined, strokeWidth: focused ? 2.4 : 2 });
}
