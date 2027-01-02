import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const db = getDB();
  const { data: user, error } = await db
    .from('users')
    .select('id, user_id, name, email, bio, avatar, is_online, last_seen, hide_online, hide_read_receipts, mood_emoji, mood_text, anthem_title, anthem_song_id, avatar_frame, custom_ringtone')
    .eq('id', me.id)
    .single();

  if (error || !user) return res.status(404).json({ error: 'User not found' });

  return res.status(200).json({
    _id:              user.id,
    userId:           user.user_id,
    name:             user.name,
    email:            user.email,
    bio:              user.bio,
    avatar:           user.avatar,
    isOnline:         user.is_online,
    lastSeen:         user.last_seen,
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
