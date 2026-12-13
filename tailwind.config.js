/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#0b0d10',
          900: '#111418',
          850: '#161a1f',
          800: '#1c2127',
          700: '#262c34',
          600: '#343c46',
          500: '#4b5563',
          400: '#7a8492',
          300: '#a3acb8',
          200: '#cfd5dc',
          100: '#eceff2'
        },
        accent: { DEFAULT: '#e08a3c', soft: '#e08a3c22' }
      },
      fontFamily: {
        sans: ['"Segoe UI Variable"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"Cascadia Code"', '"Cascadia Mono"', 'Consolas', 'monospace']
      }
    }
  },
  plugins: []
}
