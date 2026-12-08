import type { Config } from 'tailwindcss';

const c = (v: string) => `rgb(var(--${v}) / <alpha-value>)`;

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: c('bg'),
        surface: { DEFAULT: c('surface'), 2: c('surface-2'), 3: c('surface-3') },
        line: c('line'),
        ink: { DEFAULT: c('ink'), muted: c('ink-muted') },
        primary: { DEFAULT: c('primary'), on: c('on-primary') },
        success: { DEFAULT: c('success'), on: c('on-success') },
        warning: { DEFAULT: c('warning'), on: c('on-warning') },
        danger: { DEFAULT: c('danger'), on: c('on-danger') },
      },
      boxShadow: { card: 'var(--shadow-card)', nav: 'var(--shadow-nav)' },
      keyframes: {
        ring: { '0%': { transform: 'scale(1)', opacity: '0.55' }, '100%': { transform: 'scale(2.2)', opacity: '0' } },
        'fade-in': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { ring: 'ring 1.8s cubic-bezier(.2,.6,.3,1) infinite', 'fade-in': 'fade-in .25s ease-out both' },
    },
  },
  plugins: [],
};
export default config;
