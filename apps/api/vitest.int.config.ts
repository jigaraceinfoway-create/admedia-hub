import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/**
 * Integration tests run against a REAL Postgres (AGENTS.md §5.2 — never mock
 * what we own). Point TEST_DATABASE_URL at the compose `db` service.
 */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.int.test.ts'],
    // Reseed before each file so suites cannot leak state into one another.
    setupFiles: ['./test/reset-db.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // A shared database cannot take parallel writers without order dependence.
    fileParallelism: false,
  },
});
