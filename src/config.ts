import { z } from 'zod';
import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { homedir } from 'os';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  loadDotenv({ path: envPath });
}

const schema = z.object({
  // Feishu
  FEISHU_APP_ID: z.string().min(1, 'FEISHU_APP_ID is required'),
  FEISHU_APP_SECRET: z.string().min(1, 'FEISHU_APP_SECRET is required'),

  // Claude CLI
  /** Model override for claude CLI (reads from ~/.claude/settings.json by default) */
  CLAUDE_MODEL: z.string().default(''),
  CLAUDE_PERMISSION_MODE: z.string().default('acceptEdits'),
  /** Comma-separated extra directories to allow access to */
  CLAUDE_EXTRA_DIRS: z.string().default(''),
  CLAUDE_TIMEOUT_MS: z.coerce.number().default(300_000),

  // Session
  SESSION_TTL_MINUTES: z.coerce.number().default(60),
  SESSION_DB_PATH: z.string().default(resolve(homedir(), '.ccconnect', 'sessions.db')),

  // Logging
  LOG_LEVEL: z.string().default('info'),
});

export type Config = z.infer<typeof schema>;

function buildConfig(): Config {
  const raw = {
    FEISHU_APP_ID: process.env.FEISHU_APP_ID,
    FEISHU_APP_SECRET: process.env.FEISHU_APP_SECRET,
    CLAUDE_MODEL: process.env.CLAUDE_MODEL,
    CLAUDE_PERMISSION_MODE: process.env.CLAUDE_PERMISSION_MODE,
    CLAUDE_EXTRA_DIRS: process.env.CLAUDE_EXTRA_DIRS,
    CLAUDE_TIMEOUT_MS: process.env.CLAUDE_TIMEOUT_MS,
    SESSION_TTL_MINUTES: process.env.SESSION_TTL_MINUTES,
    SESSION_DB_PATH: process.env.SESSION_DB_PATH,
    LOG_LEVEL: process.env.LOG_LEVEL,
  };

  const result = schema.safeParse(raw);
  if (!result.success) {
    console.error('Configuration error:');
    for (const issue of result.error.issues) {
      console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }
  return result.data;
}

export const config = buildConfig();
