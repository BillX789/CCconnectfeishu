import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import * as db from './db.js';

export type SessionState = 'idle' | 'busy';

export interface Session {
  chatId: string;
  claudeSessionId: string;
  state: SessionState;
  lastActiveAt: number;
}

const sessions = new Map<string, Session>();

export function getSession(chatId: string): Session {
  let session = sessions.get(chatId);
  if (session) return session;

  const saved = db.loadSession(chatId);
  if (saved) {
    session = {
      chatId,
      claudeSessionId: saved.claudeSessionId,
      state: saved.state as SessionState,
      lastActiveAt: Date.now(),
    };
    sessions.set(chatId, session);
    logger.info({ chatId, sid: saved.claudeSessionId }, 'Session restored');
    return session;
  }

  // New session — no claude session ID yet (created on first message)
  session = {
    chatId,
    claudeSessionId: '',
    state: 'idle',
    lastActiveAt: Date.now(),
  };
  sessions.set(chatId, session);
  return session;
}

export function setClaudeSessionId(chatId: string, claudeSessionId: string): void {
  const session = getSession(chatId);
  session.claudeSessionId = claudeSessionId;
  session.lastActiveAt = Date.now();
  persist(chatId);
}

export function setSessionState(chatId: string, state: SessionState): void {
  const session = sessions.get(chatId);
  if (session) session.state = state;
}

export function persist(chatId: string): void {
  const session = sessions.get(chatId);
  if (!session || !session.claudeSessionId) return;
  db.saveSession(chatId, session.claudeSessionId, session.state);
}

export function deleteSession(chatId: string): void {
  sessions.delete(chatId);
  db.deleteSession(chatId);
}

export function cleanupStaleSessions(): void {
  const cutoff = Date.now() - config.SESSION_TTL_MINUTES * 60 * 1000;
  for (const [chatId, session] of sessions) {
    if (session.lastActiveAt < cutoff && session.state === 'idle') {
      sessions.delete(chatId);
    }
  }
}

export function flushAll(): void {
  for (const [chatId] of sessions) {
    persist(chatId);
  }
}
