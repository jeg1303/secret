import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDB } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email } = req.body ?? {};
  if (!email) return res.status(400).json({ error: 'Email is required' });

  // Always return success to prevent email enumeration
  const db = getDB();
  await db.from('users').select('id').eq('email', email.toLowerCase().trim()).maybeSingle();
  // In production: send reset email via Resend/SendGrid here.

  return res.status(200).json({ message: 'If that email exists, a reset link has been sent.' });
}
