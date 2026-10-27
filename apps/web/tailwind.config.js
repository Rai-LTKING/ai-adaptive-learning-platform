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
    },
  },
  plugins: [],
};
