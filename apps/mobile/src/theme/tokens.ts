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
  /** Nền nhạt thứ cấp (web: slate-100) — nền segmented control, thanh tiến độ. */
  subtle: string;
  border: string;
  fg: string;
  fg2: string;
  muted: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  /** Màu "đậm" cho tab/chip đang chọn (web: bg-slate-900 text-white). */
  ink: string;
  onInk: string;
  violet: string;
  violetSoft: string;
  cyan: string;
  cyanSoft: string;
  info: string;
  infoSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  /** Nộp muộn (phân biệt với "chưa nộp" màu warning). */
  orange: string;
  orangeSoft: string;
  danger: string;
  dangerSoft: string;
  /** Màu nhấn ấm (amber): thành tích, chuỗi ngày học, mục cần chú ý. Không dùng cho nút chính. */
  accent: string;
  accentSoft: string;
  overlay: string;
}

/** Bảng màu khớp Tailwind của web (slate + brand indigo #4f46e5); bản tối giữ cùng tông slate. */
export const palettes: Record<ColorScheme, Palette> = {
  light: {
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    elevated: '#FFFFFF',
    subtle: '#F1F5F9',
    border: '#E2E8F0',
    fg: '#0F172A',
    fg2: '#475569',
    muted: '#64748B',
    primary: '#4F46E5',
    primarySoft: '#EEF2FF',
    onPrimary: '#FFFFFF',
    ink: '#0F172A',
    onInk: '#FFFFFF',
    violet: '#7C3AED',
    violetSoft: '#F5F3FF',
    cyan: '#0891B2',
    cyanSoft: '#ECFEFF',
    info: '#2563EB',
    infoSoft: '#EFF6FF',
    success: '#059669',
    successSoft: '#ECFDF5',
    warning: '#D97706',
    warningSoft: '#FFFBEB',
    orange: '#EA580C',
    orangeSoft: '#FFF7ED',
    danger: '#DC2626',
    dangerSoft: '#FEF2F2',
    accent: '#D97706',
    accentSoft: '#FEF3C7',
    overlay: '#0F172A',
  },
  dark: {
    bg: '#0B1120',
    surface: '#111827',
    elevated: '#1E293B',
    subtle: '#1E293B',
    border: '#334155',
    fg: '#F8FAFC',
    fg2: '#CBD5E1',
    muted: '#94A3B8',
    primary: '#818CF8',
    primarySoft: '#1E1B4B',
    onPrimary: '#0B1120',
    ink: '#E2E8F0',
    onInk: '#0F172A',
    violet: '#A78BFA',
    violetSoft: '#2E1065',
    cyan: '#22D3EE',
    cyanSoft: '#083344',
    info: '#60A5FA',
    infoSoft: '#172554',
    success: '#34D399',
    successSoft: '#052E25',
    warning: '#FBBF24',
    warningSoft: '#3A2A05',
    orange: '#FB923C',
    orangeSoft: '#431407',
    danger: '#F87171',
    dangerSoft: '#3B0A0A',
    accent: '#FBBF24',
    accentSoft: '#422006',
    overlay: '#000000',
  },
};

/** Gradient thương hiệu dùng chung 2 chế độ (web: from-brand-600 to-violet-600) — nút chính, logo, FAB. */
export const brandGradient = ['#4F46E5', '#6D28D9'] as const;
/** Banner chào mừng (web: from-brand-700 via-indigo-700 to-slate-900). */
export const heroGradient = ['#4338CA', '#3730A3', '#1E1B4B'] as const;
/** Vệt sáng trang trí trên hero (amber nhạt, rất mờ). */
export const heroGlow = 'rgba(251, 191, 36, 0.22)';

/** Tên biến CSS ứng với từng token (dùng trong tailwind.config.js). */
export const CSS_VAR: Record<keyof Palette, string> = {
  bg: '--c-bg',
  surface: '--c-surface',
  elevated: '--c-elevated',
  subtle: '--c-subtle',
  border: '--c-border',
  fg: '--c-fg',
  fg2: '--c-fg2',
  muted: '--c-muted',
  primary: '--c-primary',
  primarySoft: '--c-primary-soft',
  onPrimary: '--c-on-primary',
  ink: '--c-ink',
  onInk: '--c-on-ink',
  violet: '--c-violet',
  violetSoft: '--c-violet-soft',
  cyan: '--c-cyan',
  cyanSoft: '--c-cyan-soft',
  info: '--c-info',
  infoSoft: '--c-info-soft',
  success: '--c-success',
  successSoft: '--c-success-soft',
  warning: '--c-warning',
  warningSoft: '--c-warning-soft',
  orange: '--c-orange',
  orangeSoft: '--c-orange-soft',
  danger: '--c-danger',
  dangerSoft: '--c-danger-soft',
  accent: '--c-accent',
  accentSoft: '--c-accent-soft',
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

export const radius = { sm: 8, md: 12, button: 12, card: 20, sheet: 28, pill: 999 } as const;

export const fonts = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semibold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
} as const;

export type TextVariant = 'display' | 'h1' | 'h2' | 'bodyL' | 'body' | 'bodyStrong' | 'caption' | 'label' | 'mono';

export const typography: Record<TextVariant, { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing?: number }> = {
  // 3 độ đậm thống nhất toàn app (thường 400 · vừa 600 · đậm 700) để chữ đồng bộ, không lạc font.
  display: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 34, letterSpacing: -0.3 },
  h1: { fontFamily: fonts.bold, fontSize: 21, lineHeight: 29, letterSpacing: -0.2 },
  h2: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 24 },
  bodyL: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 21 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
  label: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 0.6 },
  mono: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19 },
};

/** Thời lượng chuyển động (ms). */
export const motion = { press: 120, fast: 180, base: 240, slow: 360 } as const;

/** Vùng chạm tối thiểu. */
export const HIT_SIZE = 44;
