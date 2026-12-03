/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        lq: {
          deep: '#07110A',
          bg: '#0C1810',
          card: '#101F15',
          line: '#1C3324',
          green: '#168A3C',
          hi: '#1FA64E',
          soft: '#3ED67A',
          text: '#EDF5EF',
          muted: '#8FA396',
        },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
