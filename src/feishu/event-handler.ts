import { homedir } from 'os';
import * as sessionManager from '../session/manager.js';
import { runClaudeCLI, listVSCodeSessions, VSCodeSession } from '../llm/claude-cli.js';
import { sendTextMessage } from './message-sender.js';
import { logger } from '../utils/logger.js';

interface MessageEvent {
  message?: { chat_id?: string; message_id?: string; content?: string; message_type?: string };
}

function projectLabel(p: string): string {
  const parts = p.split('-').filter(Boolean);
  // Strip home directory path from the slug for display
  const homeParts = homedir().split('/').filter(Boolean);
  let i = 0;
  for (const hp of homeParts) {
    if (i < parts.length && parts[i] === hp) i++;
  }
  // Skip one more common parent (Desktop, dev, etc.)
  if (i < parts.length) i++;
  return parts.slice(i).join('/') || p;
}

function ago(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 120) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 120) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/** Find session by index in the list */
function findSessionByIndex(idx: number): VSCodeSession | null {
  const sessions = listVSCodeSessions();
  if (idx < 0 || idx >= sessions.length) return null;
  return sessions[idx];
}

export async function handleMessageEvent(event: unknown): Promise<void> {
  const ev = event as MessageEvent;
  const chatId = ev?.message?.chat_id;
  const messageType = ev?.message?.message_type;
  if (!chatId || messageType !== 'text') return;

  const rawContent = ev.message?.content || '';
  let text: string;
  try { const c = JSON.parse(rawContent); text = c.text || ''; } catch { text = rawContent; }
  if (!text.trim()) return;

  logger.info({ chatId, text: text.slice(0, 200) }, 'Received');

  if (text.trim() === '/new' || text.trim() === '/reset') {
    sessionManager.deleteSession(chatId);
    await sendTextMessage(chatId, '✅ Session reset. Next message starts fresh.');
    return;
  }

  if (text.trim() === '/status') {
    const session = sessionManager.getSession(chatId);
    await sendTextMessage(chatId,
      `📊 State: ${session.state}\nSession: ${session.claudeSessionId || '(new)'}\nChat: ${chatId}`);
    return;
  }

  if (text.trim() === '/sessions') {
    const sessions = listVSCodeSessions();
    if (sessions.length === 0) {
      await sendTextMessage(chatId, '📭 No sessions found.');
      return;
    }
    const top = sessions.slice(0, 10);
    const lines = top.map((s, i) => {
      const icon = s.locked ? '🔒' : '🟢';
      const sid = s.sessionId.slice(0, 8);
      return `${i + 1}. ${icon} \`${sid}...\` ${projectLabel(s.project)} ${s.sizeKb}KB (${ago(Date.now() - s.mtimeMs)})`;
    });
    await sendTextMessage(chatId, `📂 Sessions (recent 10):\n\n${lines.join('\n')}\n\n🔒=VS Code占用  🟢=可接手\n/resume <number> to switch`);
    return;
  }

  const resumeMatch = text.trim().match(/^\/resume\s+(\d+)$/);
  if (resumeMatch) {
    const idx = parseInt(resumeMatch[1], 10) - 1;
    const chosen = findSessionByIndex(idx);
    if (!chosen) {
      await sendTextMessage(chatId, `❌ Invalid index. Use /sessions to list.`);
      return;
    }
    if (chosen.locked) {
      await sendTextMessage(chatId, `⚠️ Session locked by VS Code. Close that window first.`);
      return;
    }
    sessionManager.setClaudeSessionId(chatId, chosen.sessionId);
    sessionManager.setSessionState(chatId, 'idle');
    sessionManager.persist(chatId);
    await sendTextMessage(chatId, `🔗 Switched to \`${chosen.sessionId.slice(0, 8)}...\` (${projectLabel(chosen.project)})`);
    return;
  }

  const session = sessionManager.getSession(chatId);
  await sendTextMessage(chatId, '⏳');
  sessionManager.setSessionState(chatId, 'busy');

  try {
    // If user explicitly switched to a session, we need the cwd for --add-dir
    const currentSid = session.claudeSessionId || null;
    let cwd: string | undefined;
    if (currentSid) {
      // Find the corresponding session entry to get cwd
      const sessions = listVSCodeSessions();
      const match = sessions.find(s => s.sessionId === currentSid);
      if (match) cwd = match.cwd;
    }

    const result = await runClaudeCLI(text, currentSid, cwd);

    if (result.sessionId && result.sessionId !== session.claudeSessionId) {
      sessionManager.setClaudeSessionId(chatId, result.sessionId);
    }

    const responseText = result.text || '(no response)';
    if (responseText.length > 4000) {
      const chunks = splitMessage(responseText, 4000);
      for (const chunk of chunks) await sendTextMessage(chatId, chunk);
    } else {
      await sendTextMessage(chatId, responseText);
    }
  } catch (err) {
    logger.error({ err, chatId }, 'Claude CLI error');
    await sendTextMessage(chatId, `❌ Error: ${err instanceof Error ? err.message : String(err)}`);
  }

  sessionManager.setSessionState(chatId, 'idle');
  sessionManager.persist(chatId);
}

function splitMessage(text: string, maxLen: number): string[] {
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf('\n', maxLen);
    if (splitAt < maxLen / 2) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt);
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}
