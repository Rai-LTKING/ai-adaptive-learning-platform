/**
 * Design tokens cho Smart LMS mobile. Màn hình KHÔNG dùng mã màu trực tiếp:
 * - className NativeWind (`bg-surface`, `text-fg`…) đọc biến CSS do ThemeProvider cấp.
 * - Chỗ cần giá trị thô (icon, SVG, StatusBar) dùng `useTheme().colors`.
 */

export type ColorScheme = 'light' | 'dark';

export interface Palette {
  bg: string;
  surface: string;
  elevated: string;
  border: string;
  fg: string;
  fg2: string;
  muted: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  violet: string;
  cyan: string;
  cyanSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
}

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    elevated: '#FFFFFF',
    border: '#E2E8F0',
    fg: '#0F172A',
    fg2: '#475569',
    muted: '#64748B',
    primary: '#4F46E5',
    primarySoft: '#EEF2FF',
    onPrimary: '#FFFFFF',
    violet: '#7C3AED',
    cyan: '#0891B2',
    cyanSoft: '#ECFEFF',
    success: '#059669',
    successSoft: '#ECFDF5',
    warning: '#B45309',
    warningSoft: '#FFFBEB',
    danger: '#E11D48',
    dangerSoft: '#FFF1F2',
    overlay: '#0F172A',
  },
  dark: {
    bg: '#0B0F17',
    surface: '#111827',
    elevated: '#1F2937',
    border: '#374151',
    fg: '#F9FAFB',
    fg2: '#CBD5E1',
    muted: '#9CA3AF',
    primary: '#818CF8',
    primarySoft: '#1E1B4B',
    onPrimary: '#0B0F17',
    violet: '#A78BFA',
    cyan: '#22D3EE',
    cyanSoft: '#083344',
    success: '#34D399',
    successSoft: '#052E25',
    warning: '#FBBF24',
    warningSoft: '#3A2A05',
    danger: '#FB7185',
    dangerSoft: '#3B0A14',
    overlay: '#000000',
  },
};

/** Tên biến CSS ứng với từng token (dùng trong tailwind.config.js). */
export const CSS_VAR: Record<keyof Palette, string> = {
  bg: '--c-bg',
  surface: '--c-surface',
  elevated: '--c-elevated',
  border: '--c-border',
  fg: '--c-fg',
  fg2: '--c-fg2',
  muted: '--c-muted',
  primary: '--c-primary',
  primarySoft: '--c-primary-soft',
  onPrimary: '--c-on-primary',
  violet: '--c-violet',
  cyan: '--c-cyan',
  cyanSoft: '--c-cyan-soft',
  success: '--c-success',
  successSoft: '--c-success-soft',
  warning: '--c-warning',
  warningSoft: '--c-warning-soft',
  danger: '--c-danger',
  dangerSoft: '--c-danger-soft',
  overlay: '--c-overlay',
};

/** "#4F46E5" → "79 70 229" để Tailwind ghép được độ trong suốt `<alpha-value>`. */
export function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const value = Number.parseInt(full, 16);
  return `${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255}`;
}

export function cssVariables(scheme: ColorScheme): Record<string, string> {
  const palette = palettes[scheme];
  return Object.fromEntries(
    (Object.keys(CSS_VAR) as (keyof Palette)[]).map((key) => [CSS_VAR[key], hexToRgbTriplet(palette[key])]),
  );
}

/** Lưới 4px. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const radius = { sm: 8, md: 12, button: 14, card: 16, sheet: 24, pill: 999 } as const;

export const fonts = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semibold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
} as const;

export type TextVariant = 'display' | 'h1' | 'h2' | 'bodyL' | 'body' | 'bodyStrong' | 'caption' | 'label' | 'mono';

export const typography: Record<TextVariant, { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing?: number }> = {
  display: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 38 },
  h1: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 31 },
  h2: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 26 },
  bodyL: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 21 },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  label: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.3 },
  mono: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19 },
};

/** Thời lượng chuyển động (ms). */
export const motion = { press: 120, fast: 180, base: 240, slow: 360 } as const;

/** Vùng chạm tối thiểu. */
export const HIT_SIZE = 44;
