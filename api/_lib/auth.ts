import jwt from 'jsonwebtoken';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDB } from './db';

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

interface UserRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  name: string;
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
    const db = getDB();

    const { data: user, error } = await db
      .from<UserRow>('users')
      .select('id, user_id, name')
      .eq('id', payload.id)
      .single();

    if (error || !user) {
      res.status(401).json({ error: 'User not found' });
      return null;
    }

    return { id: user.id, userId: user.user_id, name: user.name };
  } catch {
    res.status(401).json({ error: 'Invalid token' });
    return null;
  }
}
