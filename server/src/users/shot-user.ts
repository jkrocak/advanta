// The screenshot test account (LQ-5). `scripts/lq shot-user` makes one ordinary user for `scripts/lq shot` to sign in
// with and saves its login to a file outside the repo (default /home/dev/lquid-shot.env, mode 600). Not imported by the
// API: sign-in itself is unchanged, the account has no special rights and only ever sees what any signed-in user sees.
import { randomBytes } from 'crypto';

export const SHOT_EMAIL = 'shot-bot@lquid.ai';
export const SHOT_USERNAME = 'shot-bot';
export const SHOT_FILE_DEFAULT = '/home/dev/lquid-shot.env';

/** a long random password: 32 random bytes, url-safe */
export function makeShotPassword(): string {
  return randomBytes(32).toString('base64url');
}

/** the login file's text: the two variables lq shot reads */
export function formatShotFile(email: string, password: string): string {
  return `# lquid screenshot test account (scripts/lq shot-user). Never print, commit or open this file.\nLQ_EMAIL=${email}\nLQ_PW=${password}\n`;
}

/** read LQ_EMAIL and LQ_PW from the login file's text (accepts `export`, quotes and comments) */
export function parseShotFile(text: string): { email?: string; password?: string } {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return { email: out.LQ_EMAIL || undefined, password: out.LQ_PW || undefined };
}

/** the slice of a MongoDB collection this needs (keeps the upsert testable) */
export interface UsersLike {
  findOne(filter: { email: string }): Promise<{ shotBot?: boolean } | null>;
  updateOne(filter: { email: string; shotBot: true }, update: object): Promise<unknown>;
  insertOne(doc: object): Promise<unknown>;
}

/**
 * Create the test account, or give the existing one a new password. Touches only the one user with the test email and
 * the shotBot marker; refuses when a real user already has that email. Returns what it did.
 */
export async function upsertShotUser(users: UsersLike, passwordHash: string, now = new Date()): Promise<'created' | 'reset'> {
  const existing = await users.findOne({ email: SHOT_EMAIL });
  if (existing && !existing.shotBot) throw new Error(`a real account already uses ${SHOT_EMAIL}; not touching it`);
  if (existing) {
    await users.updateOne({ email: SHOT_EMAIL, shotBot: true }, { $set: { passwordHash, updatedAt: now }, $unset: { refreshTokenHash: '' } });
    return 'reset';
  }
  await users.insertOne({ email: SHOT_EMAIL, username: SHOT_USERNAME, passwordHash, paperBalance: 100000, totalBudgetUsd: 0, shotBot: true, createdAt: now, updatedAt: now, __v: 0 });
  return 'created';
}
