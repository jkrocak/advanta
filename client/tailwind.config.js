/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#6366f1', dark: '#4f46e5' },
        surface: { DEFAULT: '#1e2130', card: '#252a3d', border: '#2e3450' },
        bullish: '#22c55e',
        bearish: '#ef4444',
        warning: '#f59e0b',
        target: '#3b82f6',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
