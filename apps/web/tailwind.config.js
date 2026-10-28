/** @type {import('tailwindcss').Config} */
// Màu khớp apps/mobile/src/theme/tokens.ts và packages/ui-semantics (TONE_HEX).
const tone = (DEFAULT, soft) => ({ DEFAULT, soft });

module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
        // Tông ngữ nghĩa: `text-success`, `bg-success-soft`… (các thang màu mặc định của Tailwind vẫn giữ nguyên).
        primary: tone('#4f46e5', '#eef2ff'),
        info: tone('#2563eb', '#eff6ff'),
        violet: tone('#7c3aed', '#f5f3ff'),
        cyan: tone('#0891b2', '#ecfeff'),
        success: tone('#059669', '#ecfdf5'),
        warning: tone('#d97706', '#fffbeb'),
        orange: tone('#ea580c', '#fff7ed'),
        danger: tone('#dc2626', '#fef2f2'),
        neutral: tone('#64748b', '#f1f5f9'),
        // Màu nhấn ấm: thành tích, chuỗi ngày học, mục cần chú ý (docs/ui/STYLE.md §4). Không dùng cho nút chính.
        accent: { DEFAULT: '#f59e0b', soft: '#fef3c7', strong: '#b45309' },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        control: '8px',
        chip: '12px',
        card: '20px',
        sheet: '28px',
      },
      // `shadow-xs`/`shadow-2xs`/`backdrop-blur-xs` có sẵn ở Tailwind v4 nhưng không có ở v3.4: định nghĩa để các class
      // đang dùng có tác dụng nhẹ, nhất quán.
      boxShadow: {
        '2xs': '0 1px 1px 0 rgb(15 23 42 / 0.04)',
        xs: '0 1px 2px 0 rgb(15 23 42 / 0.05)',
        card: '0 1px 2px rgb(15 23 42 / 0.04), 0 4px 12px -2px rgb(15 23 42 / 0.06)',
        'card-hover': '0 2px 4px rgb(15 23 42 / 0.05), 0 12px 24px -6px rgb(15 23 42 / 0.12)',
        pop: '0 4px 8px rgb(15 23 42 / 0.06), 0 24px 48px -12px rgb(15 23 42 / 0.25)',
        'glow-brand': '0 8px 20px -6px rgb(79 70 229 / 0.45)',
        'glow-accent': '0 8px 20px -6px rgb(245 158 11 / 0.45)',
      },
      backdropBlur: {
        xs: '2px',
      },
      // `transition-ui` thay `transition-all`: chỉ chuyển các thuộc tính rẻ; vẫn ăn theo `duration-*` như class gốc.
      transitionProperty: {
        ui: 'color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform',
        bar: 'width, background-color',
      },
      // Chuyển động tinh tế: dịch tối đa 8–12px, 160–240ms. globals.css tắt transform khi người dùng chọn giảm chuyển động.
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'fade-up': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        pop: { from: { opacity: '0', transform: 'scale(0.98)' }, to: { opacity: '1', transform: 'scale(1)' } },
        'slide-in-right-sm': { from: { opacity: '0', transform: 'translateX(12px)' }, to: { opacity: '1', transform: 'translateX(0)' } },
        shimmer: { from: { backgroundPosition: '-200% 0' }, to: { backgroundPosition: '200% 0' } },
        'count-pulse': { '0%': { transform: 'scale(1)' }, '40%': { transform: 'scale(1.06)' }, '100%': { transform: 'scale(1)' } },
        blink: { '0%, 100%': { opacity: '0.3' }, '50%': { opacity: '1' } },
        // Thanh điều hướng: chạy nhanh tới ~70% rồi chậm dần, không bao giờ tự tới 100% khi trang chưa đổi.
        'route-progress': { '0%': { width: '0%' }, '20%': { width: '45%' }, '60%': { width: '72%' }, '100%': { width: '88%' } },
      },
      animation: {
        'fade-in': 'fade-in 180ms ease-out both',
        'fade-up': 'fade-up 220ms cubic-bezier(0.16, 1, 0.3, 1) both',
        pop: 'pop 180ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-in-right-sm': 'slide-in-right-sm 220ms cubic-bezier(0.16, 1, 0.3, 1) both',
        shimmer: 'shimmer 1.6s linear infinite',
        'count-pulse': 'count-pulse 320ms ease-out',
        blink: 'blink 1.2s ease-in-out infinite',
        'route-progress': 'route-progress 2.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
      backgroundImage: {
        // Hoạ tiết chấm cho hero (nền tối); dùng kèm opacity.
        dots: 'radial-gradient(rgb(255 255 255 / 0.9) 1px, transparent 1px)',
        'dots-dark': 'radial-gradient(rgb(79 70 229 / 0.18) 1px, transparent 1px)',
        shimmer: 'linear-gradient(90deg, transparent 0%, rgb(255 255 255 / 0.6) 50%, transparent 100%)',
      },
      backgroundSize: {
        'dot-grid': '18px 18px',
      },
    },
  },
  plugins: [],
};
