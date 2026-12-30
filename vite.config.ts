import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative addresses, so the app also works in a subfolder such as /eparagon/.
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 600 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
});
