/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  safelist: [
    // col-span values used dynamically in Form Builder canvas & preview
    'col-span-1', 'col-span-2', 'col-span-3', 'col-span-4',
    // md: responsive variants used in generated form pages
    'md:col-span-1', 'md:col-span-2', 'md:col-span-3', 'md:col-span-4',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50:  '#eef2ff',
          100: '#e0e7ff',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
        }
      }
    },
  },
  plugins: [],
}
