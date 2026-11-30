import { createApp } from './app';
import { env } from './config/env';
import { pool } from './db/pool';
import { logger } from './lib/logger';
import { ensureEvidenceBucket } from './integrations/storageClient';
import { closeQueueConnections } from './integrations/notificationQueue';

async function start(): Promise<void> {
  await ensureEvidenceBucket();
  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info({ port: env.port, env: env.nodeEnv }, 'InsureCore API listening');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async () => {
      await closeQueueConnections();
      await pool.end();
      logger.info('InsureCore API shut down cleanly');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error({ err }, 'Fatal boot error');
  process.exit(1);
});
