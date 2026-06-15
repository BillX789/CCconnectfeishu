import Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  const dbDir = dirname(config.SESSION_DB_PATH);
  if (!existsSync(dbDir)) mkdirSync(dbDir, { recursive: true });
  db = new Database(config.SESSION_DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  initSchema();
  logger.info({ path: config.SESSION_DB_PATH }, 'Session DB opened');
  return db;
}

function initSchema(): void {
  const d = db!;
  d.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      chat_id TEXT PRIMARY KEY,
      claude_session_id TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'idle',
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      last_active_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_last_active ON sessions(last_active_at);
  `);
}

export function saveSession(chatId: string, claudeSessionId: string, state: string): void {
  getDb().prepare(
    'INSERT OR REPLACE INTO sessions (chat_id, claude_session_id, state, last_active_at) VALUES (?, ?, ?, unixepoch())'
  ).run(chatId, claudeSessionId, state);
}

export function loadSession(chatId: string): { claudeSessionId: string; state: string } | null {
  const row = getDb().prepare(
    'SELECT claude_session_id, state FROM sessions WHERE chat_id = ?'
  ).get(chatId) as Record<string, unknown> | undefined;
  return row ? { claudeSessionId: row.claude_session_id as string, state: row.state as string } : null;
}

export function deleteSession(chatId: string): void {
  getDb().prepare('DELETE FROM sessions WHERE chat_id = ?').run(chatId);
}

export function closeDb(): void {
  if (db) { db.close(); db = null; }
}
