/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(${name}) / <alpha-value>)`;

module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        bg: token('--c-bg'),
        surface: token('--c-surface'),
        elevated: token('--c-elevated'),
        border: token('--c-border'),
        fg: token('--c-fg'),
        fg2: token('--c-fg2'),
        muted: token('--c-muted'),
        primary: token('--c-primary'),
        'primary-soft': token('--c-primary-soft'),
        'on-primary': token('--c-on-primary'),
        violet: token('--c-violet'),
        cyan: token('--c-cyan'),
        'cyan-soft': token('--c-cyan-soft'),
        success: token('--c-success'),
        'success-soft': token('--c-success-soft'),
        warning: token('--c-warning'),
        'warning-soft': token('--c-warning-soft'),
        danger: token('--c-danger'),
        'danger-soft': token('--c-danger-soft'),
        overlay: token('--c-overlay'),
      },
      borderRadius: {
        button: '14px',
        card: '16px',
        sheet: '24px',
      },
    },
  },
  plugins: [],
};
