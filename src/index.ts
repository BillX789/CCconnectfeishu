import { startWebSocket, stopWebSocket } from './feishu/ws-client.js';
import { flushAll } from './session/manager.js';
import { closeDb } from './session/db.js';
import { logger } from './utils/logger.js';

async function main(): Promise<void> {
  logger.info('CCCONNECT v2 — Feishu ↔ Claude Code bridge');
  logger.info('Press Ctrl+C to stop');

  await startWebSocket();

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down...');
    flushAll();
    closeDb();
    stopWebSocket();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.stdin.resume();
}

main().catch((err) => {
  logger.error({ err }, 'Fatal error');
  process.exit(1);
});
