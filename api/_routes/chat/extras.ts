import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { triggerConv, triggerGroup } from '../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const sql = getRawSql();
  const mode = String(req.query.mode || '');

  // GET /api/chats/:id/media?type=conv|group
  if (req.method === 'GET' && mode === 'media') {
    const id = String(req.query.id || '');
    const type = req.query.type === 'group' ? 'group' : 'conversation';
    const rows = await sql`
      SELECT id, sender_id, content, type, file_url, file_name, created_at
      FROM messages
      WHERE conversation_id = ${id} AND conv_type = ${type}
        AND deleted = false AND type IN ('image', 'file')
      ORDER BY created_at DESC
      LIMIT 120
    `;
    return res.status(200).json({
      items: Array.from(rows).map((m: any) => ({
        _id: m.id,
        sender: m.sender_id,
        content: m.content,
        type: m.type,
        fileUrl: m.file_url,
        fileName: m.file_name,
        createdAt: m.created_at,
      })),
    });
  }

  // POST /api/chats/:id/pin  Body: { messageId: string | null, convType: 'conversation' | 'group' }
  if (req.method === 'POST' && mode === 'pin') {
    const id = String(req.query.id || '');
    const messageId = req.body?.messageId ? String(req.body.messageId) : null;
    const convType = req.body?.convType === 'group' ? 'group' : 'conversation';

    if (convType === 'group') {
      await sql`UPDATE groups SET pinned_message_id = ${messageId} WHERE id = ${id}`;
      await triggerGroup(id, 'pinned-updated', { messageId }).catch(() => {});
    } else {
      await sql`UPDATE conversations SET pinned_message_id = ${messageId} WHERE id = ${id}`;
      await triggerConv(id, 'pinned-updated', { messageId }).catch(() => {});
    }
    return res.status(200).json({ ok: true, messageId });
  }

  // GET /api/chats/:id/meta  (pinned message + disappear hours)
  if (req.method === 'GET' && mode === 'meta') {
    const id = String(req.query.id || '');
    const convType = req.query.type === 'group' ? 'group' : 'conversation';
    const rows = convType === 'group'
      ? await sql`SELECT pinned_message_id, 0 AS disappear_hours FROM groups WHERE id = ${id} LIMIT 1`
      : await sql`SELECT pinned_message_id, COALESCE(disappear_hours, 0) AS disappear_hours FROM conversations WHERE id = ${id} LIMIT 1`;
    const pinnedId = rows[0]?.pinned_message_id ? String(rows[0].pinned_message_id) : null;
    let pinnedMessage = null;
    if (pinnedId) {
      const mRows = await sql`SELECT id, content, type, file_name, sender_id, deleted FROM messages WHERE id = ${pinnedId} LIMIT 1`;
      if (mRows.length && !(mRows[0] as any).deleted) {
        const m = mRows[0] as any;
        pinnedMessage = { _id: m.id, content: m.content, type: m.type, fileName: m.file_name, sender: m.sender_id };
      }
    }
    return res.status(200).json({
      pinnedMessage,
      disappearHours: Number(rows[0]?.disappear_hours || 0),
    });
  }

  // POST /api/chats/:id/disappear
  if (req.method === 'POST' && mode === 'disappear') {
    const id = String(req.query.id || '');
    const hours = [0, 24, 168].includes(Number(req.body?.hours)) ? Number(req.body?.hours) : 0;
    await sql`UPDATE conversations SET disappear_hours = ${hours} WHERE id = ${id}`;
    await triggerConv(id, 'disappear-updated', { hours }).catch(() => {});
    return res.status(200).json({ ok: true, hours });
  }

  // POST /api/messages/:id/star
  if (req.method === 'POST' && mode === 'star') {
    const msgId = String(req.query.id || '');
    const existing = await sql`SELECT 1 FROM starred_messages WHERE user_id = ${me.id} AND message_id = ${msgId} LIMIT 1`;
    if (existing.length) {
      await sql`DELETE FROM starred_messages WHERE user_id = ${me.id} AND message_id = ${msgId}`;
      return res.status(200).json({ starred: false });
    }
    await sql`INSERT INTO starred_messages (user_id, message_id) VALUES (${me.id}, ${msgId}) ON CONFLICT DO NOTHING`;
    return res.status(200).json({ starred: true });
  }

  // GET /api/messages/starred
  if (req.method === 'GET' && mode === 'starred') {
    const rows = await sql`
      SELECT m.id, m.conversation_id, m.conv_type, m.content, m.type, m.file_url, m.file_name, m.created_at, u.name AS sender_name
      FROM starred_messages sm
      JOIN messages m ON m.id = sm.message_id
      JOIN users u ON u.id = m.sender_id
      WHERE sm.user_id = ${me.id} AND m.deleted = false
      ORDER BY sm.created_at DESC
      LIMIT 100
    `;
    return res.status(200).json({
      items: Array.from(rows).map((m: any) => ({
        _id: m.id,
        conversationId: m.conversation_id,
        convType: m.conv_type,
        content: m.content,
        type: m.type,
        fileUrl: m.file_url,
        fileName: m.file_name,
        senderName: m.sender_name,
        createdAt: m.created_at,
      })),
    });
  }

  // GET /api/search?q=...
  if (req.method === 'GET' && mode === 'search') {
    const q = String(req.query.q || '').trim();
    if (!q) return res.status(200).json({ messages: [] });
    const pattern = `%${q}%`;
    const rows = await sql`
      SELECT m.id, m.conversation_id, m.conv_type, m.content, m.created_at, u.name AS sender_name
      FROM messages m
      JOIN users u ON u.id = m.sender_id
      WHERE m.deleted = false AND m.content ILIKE ${pattern}
        AND (
          (m.conv_type = 'conversation' AND EXISTS (
            SELECT 1 FROM conversations c
            WHERE c.id = m.conversation_id AND (c.participant_a = ${me.id} OR c.participant_b = ${me.id})
          ))
          OR
          (m.conv_type = 'group' AND EXISTS (
            SELECT 1 FROM group_members gm
            WHERE gm.group_id = m.conversation_id AND gm.user_id = ${me.id}
          ))
        )
      ORDER BY m.created_at DESC
      LIMIT 30
    `;
    return res.status(200).json({
      messages: Array.from(rows).map((m: any) => ({
        _id: m.id,
        conversationId: m.conversation_id,
        convType: m.conv_type,
        content: m.content,
        senderName: m.sender_name,
        createdAt: m.created_at,
      })),
    });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
