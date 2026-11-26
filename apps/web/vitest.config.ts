import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    server: { deps: { inline: ['next-intl'] } },
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
