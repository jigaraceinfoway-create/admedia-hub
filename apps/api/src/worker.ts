import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { loadEnv } from './config/env';
import { startNotificationWorker } from './worker-runtime';

/**
 * Standalone worker entrypoint — `node apps/api/dist/worker.js`.
 *
 * The processing itself lives in worker-runtime so the same code can also run
 * inside the API process on hosts without a background-worker tier. This file
 * owns only what a process owns: configuration, signals and the exit code.
 */
const logger = new Logger('Worker');

async function main(): Promise<void> {
  const env = loadEnv();
  const running = await startNotificationWorker(env);

  // Drain in-flight jobs on SIGTERM instead of dropping them (AGENTS.md §6.3).
  const shutdown = async (signal: string): Promise<void> => {
    logger.log(`${signal} received — finishing in-flight jobs before exit`);
    await running.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('Worker failed to start:', error);
  process.exit(1);
});
