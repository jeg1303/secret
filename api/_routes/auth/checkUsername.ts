import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isUsernameTaken, isValidUsername, normalizeUsername } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const username = normalizeUsername(String(req.query.username || ''));
  const excludeId = req.query.excludeId ? String(req.query.excludeId) : undefined;

  if (!username) return res.status(400).json({ available: false, error: 'Username is required' });
  if (!isValidUsername(username)) {
    return res.status(200).json({
      available: false,
      username,
      error: '3–24 chars: lowercase letters, numbers, _ . - only',
    });
  }

  const taken = await isUsernameTaken(username, excludeId);
  return res.status(200).json({
    available: !taken,
    username,
    error: taken ? 'Username is already taken' : undefined,
  });
}
