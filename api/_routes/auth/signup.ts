import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { getDB } from '../../_lib/db.js';
import { signToken } from '../../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { name, email, password } = req.body ?? {};

  if (!name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ error: 'Name, email and password are required' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  const db = getDB();
  const normalEmail = email.toLowerCase().trim();

  // Check duplicate email
  const { data: existing } = await db
    .from('users')
    .select('id')
    .eq('email', normalEmail)
    .maybeSingle();

  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const hashed = await bcrypt.hash(password, 12);
  const userId = `nnp_${uuidv4().replace(/-/g, '').slice(0, 16)}`;

  const { data: user, error } = await db
    .from('users')
    .insert({
      id:        uuidv4(),
      user_id:   userId,
      name:      name.trim(),
      email:     normalEmail,
      password:  hashed,
      bio:       '',
      avatar:    '',
      is_online: true,
      last_seen: new Date().toISOString(),
    })
    .select('id, user_id, name, email, bio, avatar')
    .single();

  if (error || !user) {
    console.error('Signup error:', error);
    return res.status(500).json({ error: 'Failed to create account' });
  }

  const token = signToken({ id: user.id as string, userId: user.user_id as string });

  return res.status(201).json({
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
