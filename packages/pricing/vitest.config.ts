import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      // AGENTS.md §1.4: pricing logic is held to 100%.
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
  },
});
