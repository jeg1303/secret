import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { requireAuth } from '../../_lib/auth.js';
import { getDB, getRawSql } from '../../_lib/db.js';
import { uploadToCloudinary } from '../../_lib/upload.js';
import { deleteUserCompletely } from '../../_lib/userCleanup.js';
import {
  ensureUsernameIndex,
  isUsernameTaken,
  isValidUsername,
  normalizeUsername,
} from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  if (req.method === 'DELETE') {
    const sql = getRawSql();
    const rows = await sql`SELECT id, email, password FROM users WHERE id = ${me.id} LIMIT 1`;
    if (!rows.length) return res.status(404).json({ error: 'Account not found' });
    const account = rows[0] as { id: string; email: string; password: string };
    const isGoogleOnly = account.password.startsWith('google_oauth_');

    if (isGoogleOnly) {
      if (String(req.body?.confirm || '').trim().toUpperCase() !== 'DELETE') {
        return res.status(400).json({ error: 'Type DELETE to confirm account deletion' });
      }
    } else {
      const pw = String(req.body?.password || '');
      if (!pw) return res.status(400).json({ error: 'Enter your password to delete your account' });
      const valid = await bcrypt.compare(pw, account.password);
      if (!valid) return res.status(401).json({ error: 'Incorrect password' });
    }

    try {
      await deleteUserCompletely(me.id);
      return res.status(200).json({ ok: true });
    } catch (err: any) {
      console.error('[self-delete] failed:', err);
      return res.status(500).json({ error: 'Failed to delete account' });
    }
  }

  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' });

  const db = getDB();
  const updates: Record<string, string | boolean> = {};

  if (req.body?.name) updates.name = String(req.body.name).slice(0, 80).trim();
  if (req.body?.bio !== undefined) updates.bio = String(req.body.bio).slice(0, 160).trim();
  if (typeof req.body?.hideOnline === 'boolean') updates.hide_online = req.body.hideOnline;
  if (typeof req.body?.hideReadReceipts === 'boolean') updates.hide_read_receipts = req.body.hideReadReceipts;
  if (req.body?.moodEmoji !== undefined) updates.mood_emoji = String(req.body.moodEmoji).slice(0, 8);
  if (req.body?.moodText !== undefined) updates.mood_text = String(req.body.moodText).slice(0, 48).trim();
  if (req.body?.anthemTitle !== undefined) updates.anthem_title = String(req.body.anthemTitle).slice(0, 60).trim();
  if (req.body?.anthemSongId !== undefined) updates.anthem_song_id = String(req.body.anthemSongId).slice(0, 40).trim();
  if (req.body?.avatarFrame !== undefined) updates.avatar_frame = String(req.body.avatarFrame).slice(0, 24);
  if (req.body?.customRingtone !== undefined) updates.custom_ringtone = String(req.body.customRingtone).slice(0, 24);

  if (req.body?.username !== undefined && String(req.body.username).trim()) {
    await ensureUsernameIndex().catch(() => {});
    const clean = normalizeUsername(req.body.username);
    if (!isValidUsername(clean)) {
      return res.status(400).json({ error: 'Username must be 3–24 characters (letters, numbers, _ . -)' });
    }
    if (await isUsernameTaken(clean, me.id)) {
      return res.status(409).json({ error: 'That username is already taken' });
    }
    updates.user_id = clean;
  }

  if (req.body?.avatar) {
    const result = await uploadToCloudinary(req.body.avatar);
    if (result) updates.avatar = result.url;
  }

  if (!Object.keys(updates).length) {
    return res.status(400).json({ error: 'No changes provided' });
  }

  const { data: user, error } = await db
    .from('users')
    .update(updates)
    .eq('id', me.id)
    .select('id, user_id, name, email, bio, avatar, hide_online, hide_read_receipts, mood_emoji, mood_text, anthem_title, anthem_song_id, avatar_frame, custom_ringtone')
    .single();

  if (error || !user) return res.status(500).json({ error: 'Update failed' });

  return res.status(200).json({
    _id:              user.id,
    userId:           user.user_id,
    name:             user.name,
    email:            user.email,
    bio:              user.bio,
    avatar:           user.avatar,
    hideOnline:       Boolean((user as any).hide_online),
    hideReadReceipts: Boolean((user as any).hide_read_receipts),
    moodEmoji:        (user as any).mood_emoji || '',
    moodText:         (user as any).mood_text || '',
    anthemTitle:      (user as any).anthem_title || '',
    anthemSongId:     (user as any).anthem_song_id || '',
    avatarFrame:      (user as any).avatar_frame || 'none',
    customRingtone:   (user as any).custom_ringtone || 'default',
  });
}
