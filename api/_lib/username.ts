import { getRawSql } from './db.js';

let indexReady = false;
let resetTableReady = false;

export function normalizeUsername(raw: string): string {
  return String(raw || '').trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsername(u: string): boolean {
  return /^[a-z0-9_.-]{3,24}$/.test(u);
}

export async function ensureUsernameIndex(): Promise<void> {
  if (indexReady) return;
  const sql = getRawSql();
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uidx
    ON users (LOWER(user_id))
  `.catch(() => {});
  indexReady = true;
}

export async function ensurePasswordResetsTable(): Promise<void> {
  if (resetTableReady) return;
  const sql = getRawSql();
  await sql`
    CREATE TABLE IF NOT EXISTS password_resets (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash  TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  resetTableReady = true;
}

export async function isUsernameTaken(username: string, excludeUserId?: string): Promise<boolean> {
  const clean = normalizeUsername(username);
  const sql = getRawSql();
  const rows = excludeUserId
    ? await sql`SELECT id FROM users WHERE LOWER(user_id) = ${clean} AND id != ${excludeUserId} LIMIT 1`
    : await sql`SELECT id FROM users WHERE LOWER(user_id) = ${clean} LIMIT 1`;
  return rows.length > 0;
}

export async function generateUniqueUsername(base: string): Promise<string> {
  let clean = normalizeUsername(base).replace(/[^a-z0-9_.]/g, '');
  if (clean.length < 3) clean = `user${clean}`;
  clean = clean.slice(0, 18);

  if (!(await isUsernameTaken(clean))) return clean;
  for (let i = 0; i < 20; i++) {
    const candidate = `${clean}${Math.floor(100 + Math.random() * 9000)}`.slice(0, 24);
    if (!(await isUsernameTaken(candidate))) return candidate;
  }
  return `user_${Date.now().toString(36)}`.slice(0, 24);
}
