import { getRawSql } from './db.js';

let colsReady = false;

export async function ensureUserStatusColumns(): Promise<void> {
  if (colsReady) return;
  const sql = getRawSql();
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT false`.catch(() => {});
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false`.catch(() => {});
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ`.catch(() => {});
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS block_reason TEXT NOT NULL DEFAULT ''`.catch(() => {});
  colsReady = true;
}

export function getRestrictionMessage(user: {
  is_blocked?: boolean;
  is_suspended?: boolean;
  suspended_until?: string | null;
  block_reason?: string;
}): string | null {
  if (user.is_blocked) {
    return user.block_reason
      ? `Your account is blocked: ${user.block_reason}`
      : 'Your account has been blocked by an admin.';
  }
  if (user.is_suspended) {
    if (user.suspended_until) {
      const until = new Date(user.suspended_until);
      if (until.getTime() > Date.now()) {
        return `Your account is suspended until ${until.toLocaleString()}${user.block_reason ? ` (${user.block_reason})` : ''}`;
      }
      // Suspension expired — allow access
      return null;
    }
    return user.block_reason
      ? `Your account is suspended: ${user.block_reason}`
      : 'Your account is suspended by an admin.';
  }
  return null;
}
