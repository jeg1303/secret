import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { getDB } from '../../_lib/db.js';
import { signToken } from '../../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const db = getDB();

  const { data: user, error } = await db
    .from('users')
    .select('id, user_id, name, email, bio, avatar, password')
    .eq('email', email.toLowerCase().trim())
    .maybeSingle();

  if (error || !user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const valid = await bcrypt.compare(password, user.password as string);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  await db
    .from('users')
    .update({ is_online: true, last_seen: new Date().toISOString() })
    .eq('id', user.id);

  const token = signToken({ id: user.id as string, userId: user.user_id as string });
  return res.status(200).json({
    token,
    user: {
      _id:      user.id,
      userId:   user.user_id,
      name:     user.name,
      email:    user.email,
      bio:      user.bio,
      avatar:   user.avatar,
      isOnline: true,
    },
  });
}
