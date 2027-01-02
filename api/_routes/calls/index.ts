import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { CALL_MSG_PREFIX, ensureCallLogsTable } from '../../_lib/callLogs.js';
import { triggerConv } from '../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  await ensureCallLogsTable();
  const sql = getRawSql();

  if (req.method === 'GET') {
    const rows = await sql`
      SELECT
        cl.id, cl.conv_id, cl.caller_id, cl.callee_id,
        cl.call_type, cl.status, cl.duration, cl.started_at, cl.ended_at,
        cr.name AS caller_name, cr.user_id AS caller_username, cr.avatar AS caller_avatar,
        ce.name AS callee_name, ce.user_id AS callee_username, ce.avatar AS callee_avatar
      FROM call_logs cl
      JOIN users cr ON cr.id = cl.caller_id
      JOIN users ce ON ce.id = cl.callee_id
      WHERE cl.caller_id = ${me.id} OR cl.callee_id = ${me.id}
      ORDER BY cl.started_at DESC
      LIMIT 100
    `;

    const logs = Array.from(rows).map((r: any) => {
      const isOutgoing = r.caller_id === me.id;
      return {
        _id: r.id,
        convId: r.conv_id,
        callType: r.call_type,
        status: r.status,
        duration: Number(r.duration || 0),
        direction: isOutgoing ? 'outgoing' : 'incoming',
        startedAt: r.started_at,
        endedAt: r.ended_at,
        otherUser: isOutgoing
          ? { _id: r.callee_id, name: r.callee_name, userId: r.callee_username, avatar: r.callee_avatar }
          : { _id: r.caller_id, name: r.caller_name, userId: r.caller_username, avatar: r.caller_avatar },
      };
    });

    return res.status(200).json({ calls: logs });
  }

  if (req.method === 'POST') {
    const { peerId, convId, callType, status, duration } = req.body ?? {};
    if (!peerId || !callType || !status) {
      return res.status(400).json({ error: 'peerId, callType, and status are required' });
    }

    const allowedStatus = ['completed', 'missed', 'declined', 'busy', 'no-answer', 'cancelled'];
    const safeStatus = allowedStatus.includes(status) ? status : 'missed';
    const safeType = callType === 'video' ? 'video' : 'voice';
    const safeDuration = Math.max(0, Math.round(Number(duration || 0)));

    const id = uuidv4();
    const endedAt = new Date().toISOString();
    const startedAt = new Date(Date.now() - safeDuration * 1000).toISOString();

    await sql`
      INSERT INTO call_logs (id, conv_id, caller_id, callee_id, call_type, status, duration, started_at, ended_at)
      VALUES (${id}, ${convId || null}, ${me.id}, ${peerId}, ${safeType}, ${safeStatus}, ${safeDuration}, ${startedAt}, ${endedAt})
    `;

    // Also insert a call log bubble right into the conversation's messages timeline!
    if (convId) {
      const msgId = uuidv4();
      const content = `${CALL_MSG_PREFIX}${JSON.stringify({
        callId: id,
        callType: safeType,
        status: safeStatus,
        duration: safeDuration,
        callerId: me.id,
      })}`;

      const msgRows = await sql`
        INSERT INTO messages (
          id, conversation_id, conv_type, sender_id, content, type,
          file_url, file_name, reply_to_id, reactions, status
        )
        VALUES (
          ${msgId}, ${convId}, 'conversation', ${me.id}, ${content}, 'text',
          '', '', NULL, '[]'::jsonb, 'sent'
        )
        RETURNING *
      `;

      await sql`
        UPDATE conversations SET last_message_id = ${msgId}, updated_at = NOW()
        WHERE id = ${convId}
      `;

      const m = msgRows[0] as any;
      if (m) {
        const out = {
          _id: m.id,
          conversationId: m.conversation_id,
          sender: m.sender_id,
          content: m.content,
          type: m.type,
          fileUrl: m.file_url,
          fileName: m.file_name,
          replyTo: null,
          reactions: [],
          status: m.status,
          edited: false,
          deleted: false,
          createdAt: m.created_at,
          updatedAt: m.updated_at,
        };
        await triggerConv(String(convId), 'new-message', out);
      }
    }

    return res.status(201).json({ ok: true, id });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
