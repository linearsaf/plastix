import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Mirrors tsconfig `paths` ("@/*" -> "./src/*").
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    server: { deps: { inline: ['next-intl'] } },
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'messages/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
