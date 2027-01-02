import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { getRawSql } from '../../_lib/db.js';
import { signToken } from '../../_lib/auth.js';
import { ensureUsernameIndex, generateUniqueUsername } from '../../_lib/username.js';
import { ensureUserStatusColumns, getRestrictionMessage } from '../../_lib/userStatus.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '';
  if (!clientId) {
    return res.status(503).json({ error: 'Google Sign-In is not configured on the server yet.' });
  }

  const credential = String(req.body?.credential || '');
  if (!credential) {
    return res.status(400).json({ error: 'Google credential token is required' });
  }

  try {
    // Verify Google ID token with Google's tokeninfo endpoint
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      return res.status(401).json({ error: 'Invalid Google token' });
    }
    const info = (await verifyRes.json()) as {
      aud?: string;
      email?: string;
      email_verified?: string;
      name?: string;
      picture?: string;
    };

    if (info.aud !== clientId) {
      return res.status(401).json({ error: 'Google token audience mismatch' });
    }
    if (!info.email || info.email_verified !== 'true') {
      return res.status(401).json({ error: 'Google email is not verified' });
    }

    const email = info.email.toLowerCase().trim();
    const sql = getRawSql();
    await Promise.all([
      ensureUsernameIndex().catch(() => {}),
      ensureUserStatusColumns().catch(() => {}),
    ]);

    const existing = await sql`
      SELECT id, user_id, name, email, bio, avatar, is_blocked, is_suspended, suspended_until, block_reason
      FROM users
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;

    let user: any;
    let isNewUser = false;

    if (existing.length) {
      user = existing[0];
      const restriction = getRestrictionMessage(user);
      if (restriction) {
        return res.status(403).json({ error: restriction });
      }
      await sql`
        UPDATE users
        SET is_online = true, last_seen = NOW(),
            avatar = CASE WHEN avatar = '' THEN ${info.picture || ''} ELSE avatar END
        WHERE id = ${user.id}
      `;
    } else {
      isNewUser = true;
      const username = await generateUniqueUsername(email.split('@')[0] || info.name || 'user');
      const placeholderPw = `google_oauth_${crypto.randomBytes(24).toString('hex')}`;
      const rows = await sql`
        INSERT INTO users (id, user_id, name, email, password, bio, avatar, is_online, last_seen)
        VALUES (
          ${uuidv4()}, ${username}, ${(info.name || username).slice(0, 80)},
          ${email}, ${placeholderPw}, '', ${info.picture || ''}, true, NOW()
        )
        RETURNING id, user_id, name, email, bio, avatar
      `;
      user = rows[0];
    }

    const token = signToken({ id: String(user.id), userId: String(user.user_id) });
    return res.status(200).json({
      token,
      isNewUser,
      user: {
        _id: user.id,
        userId: user.user_id,
        name: user.name,
        email: user.email,
        bio: user.bio,
        avatar: user.avatar || info.picture || '',
        isOnline: true,
      },
    });
  } catch (err) {
    console.error('[google auth] error:', err);
    return res.status(500).json({ error: 'Google sign-in failed' });
  }
}
