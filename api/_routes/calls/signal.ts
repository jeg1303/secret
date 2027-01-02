import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getPusherServer } from '../../_lib/pusherServer.js';
import { getRawSql } from '../../_lib/db.js';
import { sendPushToUser } from '../../_lib/push.js';

/**
 * GET  /api/calls/signal?id=<uuid>  → fetch full signal payload (for SDPs > 9 KB)
 * GET  /api/calls/signal?pending=1  → fast fallback poll for undelivered signals
 * POST /api/calls/signal            → persist in call_signals + Pusher + Web Push
 *
 * No DDL in hot path — call_signals table already exists in Postgres for sub-150ms latency.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const sql = getRawSql();

  if (req.method === 'GET') {
    const id = req.query.id ? String(req.query.id) : '';
    if (id) {
      const rows = await sql`
        SELECT id, from_id, from_name, from_avatar, type, payload, conv_id, call_type, created_at
        FROM call_signals
        WHERE id = ${id} AND to_user_id = ${me.id}
        LIMIT 1
      `;
      if (!rows.length) return res.status(404).json({ error: 'Signal not found' });
      const r = rows[0] as any;
      sql`UPDATE call_signals SET delivered = true WHERE id = ${id}`.catch(() => {});
      let parsedPayload: unknown = null;
      if (r.payload) {
        try { parsedPayload = JSON.parse(r.payload); } catch { parsedPayload = r.payload; }
      }
      return res.status(200).json({
        id: r.id,
        from: { id: r.from_id, name: r.from_name, avatar: r.from_avatar || undefined },
        type: r.type,
        payload: parsedPayload,
        convId: r.conv_id,
        callType: r.call_type,
        createdAt: r.created_at,
      });
    }

    if (req.query.pending === '1') {
      const rows = await sql`
        SELECT id, from_id, from_name, from_avatar, type, payload, conv_id, call_type, created_at
        FROM call_signals
        WHERE to_user_id = ${me.id}
          AND delivered = false
          AND created_at > NOW() - INTERVAL '60 seconds'
        ORDER BY created_at ASC
        LIMIT 30
      `;
      const ids = Array.from(rows).map((r: any) => r.id);
      if (ids.length) {
        await sql`UPDATE call_signals SET delivered = true WHERE id = ANY(${ids})`;
      }
      return res.status(200).json({
        signals: Array.from(rows).map((r: any) => {
          let parsedPayload: unknown = null;
          if (r.payload) {
            try { parsedPayload = JSON.parse(r.payload); } catch { parsedPayload = r.payload; }
          }
          return {
            id: r.id,
            from: { id: r.from_id, name: r.from_name, avatar: r.from_avatar || undefined },
            type: r.type,
            payload: parsedPayload,
            convId: r.conv_id,
            callType: r.call_type,
            createdAt: r.created_at,
          };
        }),
      });
    }

    return res.status(400).json({ error: 'Provide ?id= or ?pending=1' });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { toUserId, type, payload, convId, callType } = req.body ?? {};
  if (!toUserId || !type) return res.status(400).json({ error: 'toUserId and type required' });

  const [targetRows, senderRows] = await Promise.all([
    sql`SELECT id, name FROM users WHERE id = ${toUserId} LIMIT 1`,
    sql`SELECT id, name, avatar FROM users WHERE id = ${me.id} LIMIT 1`,
  ]);
  if (!targetRows.length) return res.status(404).json({ error: 'User not found' });

  const sender = senderRows[0] as any;
  const senderName = sender?.name ?? me.name;
  const senderAvatar = sender?.avatar ?? '';
  const safeCallType = callType === 'video' ? 'video' : 'voice';
  const payloadStr = payload !== undefined && payload !== null ? JSON.stringify(payload) : null;
  const signalId = uuidv4();

  // Persist signal + trigger Pusher in parallel for ultra-low latency
  const includeInline = payloadStr === null || payloadStr.length < 8500;
  await Promise.all([
    sql`
      INSERT INTO call_signals (id, to_user_id, from_id, from_name, from_avatar, type, payload, conv_id, call_type)
      VALUES (${signalId}, ${toUserId}, ${me.id}, ${senderName}, ${senderAvatar}, ${type}, ${payloadStr}, ${convId ?? null}, ${safeCallType})
    `,
    getPusherServer()
      .trigger(`private-user-${toUserId}`, 'call-signal', {
        signalId,
        from:     { id: me.id, name: senderName, avatar: senderAvatar || undefined },
        type,
        payload:  includeInline ? (payload ?? null) : null,
        fetchRef: !includeInline,
        convId:   convId ?? null,
        callType: safeCallType,
      })
      .catch((err) => console.error('[calls/signal] Pusher trigger error:', err)),
  ]);

  if (type === 'call-offer') {
    await sendPushToUser(String(toUserId), {
      title: `Incoming ${safeCallType} call`,
      body: `${senderName} is calling you…`,
      icon: senderAvatar || undefined,
      tag: 'nnp-incoming-call',
      requireInteraction: true,
      data: { kind: 'call', convId: convId ?? null },
    }).catch(() => {});
  }

  return res.status(200).json({ ok: true, signalId });
}
