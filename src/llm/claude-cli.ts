import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { readdirSync, readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from 'fs';
import { resolve, join } from 'path';
import { homedir } from 'os';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

export interface ClaudeResult {
  text: string;
  sessionId: string;
  source: 'new' | 'resumed' | 'vs-code';
}

export interface VSCodeSession {
  sessionId: string;
  project: string;
  cwd: string;
  sizeKb: number;
  mtimeMs: number;
  locked: boolean;
}

function isPidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function getLockedSessions(): Set<string> {
  const locked = new Set<string>();
  const dir = resolve(homedir(), '.claude', 'sessions');
  if (!existsSync(dir)) return locked;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const data = JSON.parse(readFileSync(join(dir, file), 'utf-8'));
      if (data.sessionId && data.pid && isPidAlive(data.pid)) {
        locked.add(data.sessionId);
      }
    } catch { /* skip */ }
  }
  return locked;
}

/**
 * Resolve project slug back to a real filesystem path.
 * Tries multiple possibilities since slug encoding is lossy (both / and _ → -).
 */
function slugToPath(slug: string): string {
  // slug: -Users-john-Desktop-MyProject
  // The prefix encodes the home directory path with / and _ both mapped to -
  // The rest is the project name. Try with both - and _ as separators.
  const parts = slug.split('-').filter(Boolean); // ['Users','john','Desktop','MyProject']

  // Dynamically reconstruct the base path from slug parts
  const base = join('/', parts[0], parts[1], parts[2]); // /Users/john/Desktop
  const rest = parts.slice(3); // ['MyProject']
  
  // Try exact join with - (each dash-separated part is a path segment)
  const dashPath = join(base, rest.join('-'));
  if (existsSync(dashPath)) return dashPath;
  
  // Try with underscore
  const usPath = join(base, rest.join('_'));
  if (existsSync(usPath)) return usPath;
  
  // Fall back to dash version
  return dashPath;
}

export function ensureSessionMeta(sessionId: string, cwd: string): void {
  const sessionsDir = resolve(homedir(), '.claude', 'sessions');
  mkdirSync(sessionsDir, { recursive: true });

  for (const file of readdirSync(sessionsDir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const data = JSON.parse(readFileSync(join(sessionsDir, file), 'utf-8'));
      if (data.sessionId === sessionId) {
        const ts = Date.now();
        writeFileSync(join(sessionsDir, file), JSON.stringify({
          ...data, pid: 0, startedAt: ts, procStart: new Date(ts).toString(), cwd,
        }));
        return;
      }
    } catch { /* skip */ }
  }

  const ts = Date.now();
  const metaFile = join(sessionsDir, `resume-${sessionId.slice(0, 8)}.json`);
  writeFileSync(metaFile, JSON.stringify({
    pid: 0, sessionId, cwd, startedAt: ts,
    procStart: new Date(ts).toString(), version: '2.1.0',
    peerProtocol: 1, kind: 'interactive', entrypoint: 'ccconnect-resume',
  }));
}

export function listVSCodeSessions(): VSCodeSession[] {
  const projectsDir = resolve(homedir(), '.claude', 'projects');
  if (!existsSync(projectsDir)) return [];

  const locked = getLockedSessions();
  const sessions: VSCodeSession[] = [];

  for (const project of readdirSync(projectsDir)) {
    const projectPath = join(projectsDir, project);
    try { if (!statSync(projectPath).isDirectory()) continue; } catch { continue; }

    for (const file of readdirSync(projectPath)) {
      if (!file.endsWith('.jsonl')) continue;
      const sessionId = file.replace('.jsonl', '');
      const filePath = join(projectPath, file);
      try {
        const st = statSync(filePath);
        if (st.size < 5120) continue;
        sessions.push({
          sessionId,
          project,
          cwd: slugToPath(project),
          sizeKb: Math.round(st.size / 1024),
          mtimeMs: st.mtimeMs,
          locked: locked.has(sessionId),
        });
      } catch { /* skip */ }
    }
  }

  sessions.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return sessions;
}

function findResumableVSCodeSession(): string | null {
  const sessions = listVSCodeSessions();
  const available = sessions.find(s => !s.locked);
  return available?.sessionId ?? null;
}

export async function runClaudeCLI(
  message: string,
  sessionId: string | null,
  cwd?: string,
): Promise<ClaudeResult> {
  const args = ['-p', message, '--output-format', 'json'];
  let source: ClaudeResult['source'] = 'new';
  let spawnCwd: string | undefined;

  if (sessionId) {
    ensureSessionMeta(sessionId, cwd || process.cwd());
    args.push('--resume', sessionId);
    source = 'resumed';
    // KEY FIX: spawn claude from the session's project dir so it can find the session
    spawnCwd = cwd;
  } else {
    const vsCodeSession = findResumableVSCodeSession();
    if (vsCodeSession) {
      sessionId = vsCodeSession;
      const sessions = listVSCodeSessions();
      const match = sessions.find(s => s.sessionId === sessionId);
      const resolvedCwd = match?.cwd;
      ensureSessionMeta(sessionId, resolvedCwd || process.cwd());
      args.push('--resume', sessionId);
      source = 'vs-code';
      spawnCwd = resolvedCwd;
    } else {
      sessionId = randomUUID();
      args.push('--session-id', sessionId);
    }
  }

  args.push('--permission-mode', config.CLAUDE_PERMISSION_MODE);
  if (config.CLAUDE_MODEL) args.push('--model', config.CLAUDE_MODEL);

  const extraDirs = config.CLAUDE_EXTRA_DIRS;
  if (extraDirs) {
    for (const dir of extraDirs.split(',').map(s => s.trim()).filter(Boolean)) {
      args.push('--add-dir', dir);
    }
  }

  logger.info({ sessionId, source, spawnCwd, model: config.CLAUDE_MODEL }, 'Running claude -p');

  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
      cwd: spawnCwd, // Set CWD to session's project directory
      timeout: config.CLAUDE_TIMEOUT_MS,
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data: Buffer) => { stdout += data.toString(); });
    child.stderr.on('data', (data: Buffer) => { stderr += data.toString(); });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`claude exited with code ${code}: ${stderr.slice(-500)}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        const text = typeof parsed.result === 'string' ? parsed.result :
                     typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
        resolve({ text, sessionId: sessionId!, source });
      } catch {
        resolve({ text: stdout.trim() || '(empty response)', sessionId: sessionId!, source });
      }
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to spawn claude: ${err.message}`));
    });
  });
}
