import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { uploadToCloudinary } from '../../_lib/upload.js';
import { triggerUser } from '../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const sql = getRawSql();
  const id = req.query.id ? String(req.query.id) : '';
  const action = req.query.action ? String(req.query.action) : '';

  // DELETE /api/statuses/:id
  if (req.method === 'DELETE' && id) {
    await sql`DELETE FROM statuses WHERE id = ${id} AND user_id = ${me.id}`;
    return res.status(200).json({ ok: true });
  }

  // POST /api/statuses/:id/view
  if (req.method === 'POST' && id && action === 'view') {
    await sql`
      INSERT INTO status_views (status_id, viewer_id)
      VALUES (${id}, ${me.id})
      ON CONFLICT (status_id, viewer_id) DO NOTHING
    `;
    return res.status(200).json({ ok: true });
  }

  // GET /api/statuses — own + friends' active 24h statuses
  if (req.method === 'GET') {
    // Cleanup expired opportunistically
    sql`DELETE FROM statuses WHERE expires_at <= NOW()`.catch(() => {});

    const friendRows = await sql`
      SELECT CASE WHEN user_a = ${me.id} THEN user_b ELSE user_a END AS fid
      FROM friendships
      WHERE user_a = ${me.id} OR user_b = ${me.id}
    `;
    const visibleIds = [me.id, ...Array.from(friendRows).map((r: any) => String(r.fid))];

    const rows = await sql`
      SELECT
        s.id, s.user_id, s.type, s.text, s.media_url, s.bg_style,
        s.song_id, s.song_title, s.song_url, s.created_at, s.expires_at,
        u.name AS user_name, u.user_id AS username, u.avatar AS user_avatar,
        (SELECT COUNT(*)::int FROM status_views sv WHERE sv.status_id = s.id) AS views_count,
        EXISTS(SELECT 1 FROM status_views sv WHERE sv.status_id = s.id AND sv.viewer_id = ${me.id}) AS viewed_by_me,
        (SELECT COALESCE(json_agg(json_build_object('emoji', sr.emoji, 'userId', sr.user_id)), '[]'::json) FROM status_reactions sr WHERE sr.status_id = s.id) AS reactions
      FROM statuses s
      JOIN users u ON u.id = s.user_id
      WHERE s.user_id = ANY(${visibleIds}) AND s.expires_at > NOW()
      ORDER BY s.created_at ASC
    `;

    const groupedMap = new Map<string, any>();
    for (const r of Array.from(rows) as any[]) {
      const uid = String(r.user_id);
      if (!groupedMap.has(uid)) {
        groupedMap.set(uid, {
          user: {
            _id: uid,
            name: r.user_name,
            userId: r.username,
            avatar: r.user_avatar || '',
          },
          isMine: uid === me.id,
          items: [],
          hasUnseen: false,
        });
      }
      const item = {
        _id: r.id,
        type: r.type,
        text: r.text,
        mediaUrl: r.media_url,
        bgStyle: r.bg_style,
        songId: r.song_id,
        songTitle: r.song_title,
        songUrl: r.song_url,
        viewsCount: Number(r.views_count || 0),
        viewedByMe: Boolean(r.viewed_by_me),
        reactions: Array.isArray(r.reactions) ? r.reactions : [],
        createdAt: r.created_at,
        expiresAt: r.expires_at,
      };
      const g = groupedMap.get(uid);
      g.items.push(item);
      if (!item.viewedByMe && uid !== me.id) g.hasUnseen = true;
    }

    const groups = Array.from(groupedMap.values()).sort((a, b) => {
      if (a.isMine) return -1;
      if (b.isMine) return 1;
      if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
      return 0;
    });

    return res.status(200).json({ groups });
  }

  // POST /api/statuses — create a text or photo status with optional song
  if (req.method === 'POST') {
    const { type, text, media, bgStyle, songId, songTitle, songAudio, songAudioName } = req.body ?? {};
    const safeType = type === 'image' ? 'image' : 'text';
    const cleanText = String(text || '').trim().slice(0, 300);

    let mediaUrl = '';
    if (safeType === 'image') {
      if (!media) return res.status(400).json({ error: 'Photo is required for image status' });
      const uploaded = await uploadToCloudinary(String(media), 'image', 'status.jpg');
      if (!uploaded) return res.status(502).json({ error: 'Failed to upload status photo' });
      mediaUrl = uploaded.url;
    } else if (!cleanText) {
      return res.status(400).json({ error: 'Write something for your status' });
    }

    let songUrl = '';
    if (songAudio) {
      const upAudio = await uploadToCloudinary(String(songAudio), 'raw', String(songAudioName || 'status-song.mp3'));
      if (upAudio) songUrl = upAudio.url;
    }

    const newId = uuidv4();
    const rows = await sql`
      INSERT INTO statuses (id, user_id, type, text, media_url, bg_style, song_id, song_title, song_url)
      VALUES (
        ${newId}, ${me.id}, ${safeType}, ${cleanText}, ${mediaUrl},
        ${String(bgStyle || 'niro').slice(0, 24)},
        ${String(songId || '').slice(0, 40)},
        ${String(songTitle || '').slice(0, 80)},
        ${songUrl}
      )
      RETURNING *
    `;

    // Notify friends softly over Pusher so status ring updates live
    const friendRows = await sql`
      SELECT CASE WHEN user_a = ${me.id} THEN user_b ELSE user_a END AS fid
      FROM friendships
      WHERE user_a = ${me.id} OR user_b = ${me.id}
    `;
    await Promise.all(
      Array.from(friendRows).map((r: any) =>
        triggerUser(String(r.fid), 'status-updated', { userId: me.id, name: me.name }).catch(() => {})
      )
    );

    return res.status(201).json({ status: rows[0] });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
