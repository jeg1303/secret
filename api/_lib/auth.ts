import jwt from 'jsonwebtoken';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getRawSql } from './db.js';
import { ensureUserStatusColumns, getRestrictionMessage } from './userStatus.js';

const JWT_SECRET = process.env.JWT_SECRET!;
if (!JWT_SECRET) console.error('JWT_SECRET is not set');

export interface JWTPayload {
  id: string;
  userId: string;
}

export function signToken(payload: JWTPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });
}

export function verifyToken(token: string): JWTPayload {
  return jwt.verify(token, JWT_SECRET) as JWTPayload;
}

export async function requireAuth(
  req: VercelRequest,
  res: VercelResponse,
): Promise<{ id: string; userId: string; name: string } | null> {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }

  const token = auth.slice(7);
  try {
    const payload = verifyToken(token);
    await ensureUserStatusColumns().catch(() => {});
    const sql = getRawSql();

    const rows = await sql`
      SELECT id, user_id, name, is_blocked, is_suspended, suspended_until, block_reason
      FROM users
      WHERE id = ${payload.id}
      LIMIT 1
    `;
    const user = rows[0] as any;

    if (!user) {
      res.status(401).json({ error: 'User not found' });
      return null;
    }

    const restriction = getRestrictionMessage(user);
    if (restriction) {
      res.status(403).json({ error: restriction, restricted: true });
      return null;
    }

    return {
      id:     user.id as string,
      userId: user.user_id as string,
      name:   user.name as string,
    };
  } catch {
    res.status(401).json({ error: 'Invalid token' });
    return null;
  }
}
