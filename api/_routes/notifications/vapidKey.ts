import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getPublicVapidKey } from '../../_lib/push.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const publicKey = getPublicVapidKey();
  return res.status(200).json({ publicKey, enabled: !!publicKey });
}
