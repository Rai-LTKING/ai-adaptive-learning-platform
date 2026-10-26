import { colorScheme as nativeWindScheme, vars } from 'nativewind';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useColorScheme, View } from 'react-native';
import { usePrefs, type ThemePreference } from '@/stores/prefs';
import { cssVariables, palettes, type ColorScheme, type Palette } from './tokens';

interface ThemeValue {
  scheme: ColorScheme;
  colors: Palette;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeValue>({
  scheme: 'light',
  colors: palettes.light,
  preference: 'system',
  setPreference: () => undefined,
});

const variableStyles = { light: vars(cssVariables('light')), dark: vars(cssVariables('dark')) };

export function resolveScheme(preference: ThemePreference, system: string | null | undefined): ColorScheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return system === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const preference = usePrefs((state) => state.theme);
  const setPreference = usePrefs((state) => state.setTheme);
  const scheme = resolveScheme(preference, system);

  useEffect(() => {
    try {
      nativeWindScheme.set(scheme);
    } catch {
      // NativeWind chỉ cho đặt thủ công khi darkMode = 'class'; bỏ qua nếu môi trường không hỗ trợ.
    }
  }, [scheme]);

  const value = useMemo(() => ({ scheme, colors: palettes[scheme], preference, setPreference }), [scheme, preference, setPreference]);

  return (
    <ThemeContext.Provider value={value}>
      <View style={[{ flex: 1, backgroundColor: palettes[scheme].bg }, variableStyles[scheme]]}>{children}</View>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}
