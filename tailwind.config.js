/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        /**
         * The brand ramp, built from the PP Travels & Cab logo.
         *
         * Hue 352 is the logo's dominant red (355) nudged toward its pink
         * (335), so the ramp reads as the whole mark rather than one arc of
         * it. The steps from 600 up are the ones that carry white text, and
         * each clears WCAG AA: 600 is 5.21:1, 700 is 7.14:1.
         *
         * The logo's raw red (#fa1f32) is deliberately NOT used for buttons -
         * it is only 3.95:1 against white, so labels on it would fail AA. It
         * lives in `logo` below, for the decorative gradient where nothing
         * has to be legible on top.
         */
        brand: {
          50: '#fff0f2',
          100: '#fee1e5',
          200: '#fdc1c9',
          300: '#fb98a5',
          400: '#f86276',
          500: '#f42f49',
          600: '#d8102b',
          700: '#b00f25',
          800: '#8d1122',
          900: '#731421',
        },

        /** The exact colours sampled from the logo, for the brand gradient. */
        logo: {
          orange: '#fd6a3e',
          red: '#fa1f32',
          pink: '#f33685',
          magenta: '#e63199',
          purple: '#9b3dbb',
        },
      },

      backgroundImage: {
        // The logo's sweep: orange through red and pink into purple.
        'brand-gradient':
          'linear-gradient(135deg, #fd6a3e 0%, #fa1f32 28%, #f33685 58%, #e63199 78%, #9b3dbb 100%)',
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
