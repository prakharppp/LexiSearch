import { defineConfig } from 'vitest/config';

export default defineConfig({
  envDir: './src/__tests__',
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    fileParallelism: false
  }
});
