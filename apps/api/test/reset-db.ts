import { execFileSync } from 'node:child_process';
import { beforeAll } from 'vitest';

/**
 * Reseed before every test FILE.
 *
 * AGENTS.md §5.2 requires no shared state and no order dependence. These suites
 * share one database, so without this a suite that consumes page inventory or
 * advances a booking changes what a later suite sees — and the failure looks
 * like a bug in the innocent suite.
 *
 * The seed script already truncates everything before inserting, so running it
 * is a full reset. Costs ~1-2s per file, almost all of it bcrypt.
 */
beforeAll(() => {
  execFileSync('node', ['--import', 'tsx', 'prisma/seed.ts'], {
    cwd: process.cwd(),
    stdio: 'ignore',
    env: process.env,
  });
}, 60_000);
