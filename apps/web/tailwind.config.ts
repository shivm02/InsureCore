import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F7F6F2',
        ink: '#161B19',
        muted: '#545E5A',
        hairline: '#E4E2DC',
        pine: {
          DEFAULT: '#0F4C3A',
          dark: '#0B3B2D',
          rail: '#111A17',
          soft: '#ECF5F1',
        },
        brass: {
          DEFAULT: '#9A6B2F',
          soft: '#FDF6EA',
        },
        crimson: {
          DEFAULT: '#9E2A2B',
          soft: '#FCEFEF',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
