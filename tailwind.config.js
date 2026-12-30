/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // TradePlus-inspired classic corporate pharmacy ERP blue/navy palette
        // (kept under `pharmagreen` token name so every existing component updates cohesively)
        pharmagreen: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          200: '#BFDBFE',
          300: '#93C5FD',
          400: '#60A5FA',
          500: '#2563EB',
          600: '#1D4ED8', // Primary Action Blue
          700: '#1E40AF', // Classic Hover Blue
          800: '#0F3D6E', // TradePlus Deep Navy Header
          900: '#0B2A4A', // Dark ERP Navy
          950: '#071B30',
        },
        brand: {
          bg: '#E9EEF4',
          surface: '#FFFFFF',
          text: '#0F172A',
          muted: '#475569',
          border: '#CBD5E1',
          subtle: '#F1F5F9',
          danger: '#DC2626',
          warning: '#D97706',
          success: '#16A34A',
        }
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'Tahoma', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        'card': '0 1px 2px 0 rgba(15, 23, 42, 0.06)',
        'card-hover': '0 2px 6px 0 rgba(15, 61, 110, 0.12)',
        'dropdown': '0 6px 18px -2px rgba(15, 23, 42, 0.18), 0 2px 4px -1px rgba(15, 23, 42, 0.08)',
      }
    },
  },
  plugins: [],
}
