import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';
import { uploadToCloudinary } from '../../_lib/upload.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const db = getDB();
  const updates: Record<string, string> = {};

  if (req.body?.name)        updates.name   = String(req.body.name).slice(0, 80).trim();
  if (req.body?.bio !== undefined) updates.bio = String(req.body.bio).slice(0, 160).trim();

  if (req.body?.avatar) {
    const result = await uploadToCloudinary(req.body.avatar);
    if (result) updates.avatar = result.url;
  }

  const { data: user, error } = await db
    .from('users')
    .update(updates)
    .eq('id', me.id)
    .select('id, user_id, name, email, bio, avatar')
    .single();

  if (error || !user) return res.status(500).json({ error: 'Update failed' });

  return res.status(200).json({
    _id:    user.id,
    userId: user.user_id,
    name:   user.name,
    email:  user.email,
    bio:    user.bio,
    avatar: user.avatar,
  });
}
