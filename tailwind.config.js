/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Noto Sans Bengali', 'Hind Siliguri', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
