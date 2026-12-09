/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        /** Admin interface palette: primary blue with accessible darker steps. */
        brand: {
          50: '#EEF5FF',
          100: '#DCEBFF',
          200: '#BDD7FF',
          300: '#93BFFF',
          400: '#60A5FA',
          500: '#327FE0',
          600: '#1455B8',
          700: '#12499D',
          800: '#102D59',
          900: '#0B2145',
        },

        navy: '#102D59',
        sky: '#60A5FA',
        slate: {
          900: '#102D59',
        },
        red: {
          600: '#E63946',
          700: '#C62F3B',
        },

        /** The logo artwork remains separate from the interface palette. */
        logo: {
          orange: '#fd6a3e',
          red: '#fa1f32',
          pink: '#f33685',
          magenta: '#e63199',
          purple: '#9b3dbb',
        },
      },

      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #102D59 0%, #1455B8 55%, #1B68C9 100%)',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 160ms ease-out',
      },
    },
  },
  plugins: [],
};
