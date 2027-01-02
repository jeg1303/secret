import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const JWT_SECRET = process.env.JWT_SECRET!;

export interface AdminJWTPayload {
  id: 'admin';
  email: string;
  role: 'admin';
}

export function signAdminToken(email: string): string {
  return jwt.sign({ id: 'admin', email, role: 'admin' }, JWT_SECRET, { expiresIn: '7d' });
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function requireAdmin(req: VercelRequest, res: VercelResponse): AdminJWTPayload | null {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required' });
    return null;
  }
  try {
    const payload = jwt.verify(auth.slice(7), JWT_SECRET) as Partial<AdminJWTPayload>;
    if (payload.role !== 'admin') {
      res.status(403).json({ error: 'Admin access denied' });
      return null;
    }
    return payload as AdminJWTPayload;
  } catch {
    res.status(401).json({ error: 'Invalid or expired admin token' });
    return null;
  }
}
