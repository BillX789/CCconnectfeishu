import { WSClient, EventDispatcher } from '@larksuiteoapi/node-sdk';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import { handleMessageEvent } from './event-handler.js';
import { cleanupStaleSessions } from '../session/manager.js';

let wsClient: WSClient | null = null;
let eventDispatcher: EventDispatcher | null = null;
let lastEventTime = Date.now();
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

export async function startWebSocket(): Promise<void> {
  // Create event dispatcher and register handlers
  eventDispatcher = new EventDispatcher({});

  eventDispatcher.register({
    'im.message.receive_v1': (event: unknown) => {
      lastEventTime = Date.now();
      // Quick-ack: process async, don't block the event callback
      handleMessageEvent(event).catch((err) => {
        logger.error({ err }, 'Error handling message event');
      });
    },
  });

  // Create WSClient
  wsClient = new WSClient({
    appId: config.FEISHU_APP_ID,
    appSecret: config.FEISHU_APP_SECRET,
  });

  try {
    await wsClient.start({ eventDispatcher });
    logger.info('Feishu WebSocket connected');
  } catch (err) {
    logger.error({ err }, 'Failed to start WebSocket client');
    scheduleReconnect();
    return;
  }

  // Liveness watchdog: check every 60s, reconnect if no events for 5 min
  const livenessInterval = setInterval(() => {
    const silentDuration = Date.now() - lastEventTime;
    if (silentDuration > 5 * 60 * 1000) {
      logger.warn({ silentDuration: Math.round(silentDuration / 1000) }, 'No events for 5 min, forcing reconnect');
      scheduleReconnect();
    }
  }, 60_000);

  // Periodic session cleanup
  const cleanupInterval = setInterval(() => {
    cleanupStaleSessions();
  }, 10 * 60 * 1000);

  // Store intervals for cleanup
  (wsClient as unknown as Record<string, unknown>)._intervals = [livenessInterval, cleanupInterval];
}

function scheduleReconnect(): void {
  if (reconnectTimer) return;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    logger.info('Attempting WebSocket reconnect...');
    stopWebSocket();
    startWebSocket().catch((err) => {
      logger.error({ err }, 'Reconnect failed');
    });
  }, 5000);
}

export function stopWebSocket(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  // Clear intervals
  const intervals = (wsClient as unknown as Record<string, unknown>)?._intervals as ReturnType<typeof setInterval>[] | undefined;
  if (intervals) {
    for (const i of intervals) {
      clearInterval(i);
    }
  }

  try {
    wsClient?.close();
  } catch { /* ignore */ }
  wsClient = null;
  eventDispatcher = null;
  logger.info('Feishu WebSocket stopped');
}

export function isConnected(): boolean {
  return wsClient !== null;
}
