import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getPusherServer } from '../../_lib/pusherServer.js';
import { getDB, getRawSql } from '../../_lib/db.js';
import { sendPushToUser } from '../../_lib/push.js';

let signalTableReady = false;

async function ensureSignalsTable() {
  if (signalTableReady) return;
  const sql = getRawSql();
  await sql`
    CREATE TABLE IF NOT EXISTS call_signals (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      to_user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_name   TEXT NOT NULL DEFAULT '',
      from_avatar TEXT NOT NULL DEFAULT '',
      type        TEXT NOT NULL,
      payload     TEXT,
      conv_id     TEXT,
      call_type   TEXT NOT NULL DEFAULT 'voice',
      delivered   BOOLEAN NOT NULL DEFAULT false,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS cs_to_user_idx ON call_signals (to_user_id, created_at DESC)`.catch(() => {});
  signalTableReady = true;
}

/**
 * GET  /api/calls/signal?id=<uuid>      → fetch a single full signal payload (bypasses Pusher's 10 KB limit!)
 * GET  /api/calls/signal?pending=1      → fetch undelivered recent call signals (fallback if Pusher dropped!)
 * POST /api/calls/signal                → store signal in DB + send tiny Pusher ping + Web Push on call-offer
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  await ensureSignalsTable();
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
      await sql`UPDATE call_signals SET delivered = true WHERE id = ${id}`.catch(() => {});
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

    // Pending recent signals (< 60s old) — fallback for mobile network switches / dropped Pusher sockets
    if (req.query.pending === '1') {
      // Opportunistic cleanup of old signals (> 2 min)
      await sql`DELETE FROM call_signals WHERE created_at < NOW() - INTERVAL '2 minutes'`.catch(() => {});
      const rows = await sql`
        SELECT id, from_id, from_name, from_avatar, type, payload, conv_id, call_type, created_at
        FROM call_signals
        WHERE to_user_id = ${me.id}
          AND delivered = false
          AND created_at > NOW() - INTERVAL '50 seconds'
        ORDER BY created_at ASC
        LIMIT 25
      `;
      const ids = Array.from(rows).map((r: any) => r.id);
      if (ids.length) {
        await sql`UPDATE call_signals SET delivered = true WHERE id = ANY(${ids})`.catch(() => {});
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

  const db = getDB();
  const [{ data: target }, { data: sender }] = await Promise.all([
    db.from('users').select('id, name').eq('id', toUserId).maybeSingle(),
    db.from('users').select('id, name, avatar').eq('id', me.id).maybeSingle(),
  ]);
  if (!target) return res.status(404).json({ error: 'User not found' });

  const senderName = sender?.name ?? me.name;
  const senderAvatar = sender?.avatar ?? '';
  const safeCallType = callType === 'video' ? 'video' : 'voice';
  const payloadStr = payload !== undefined && payload !== null ? JSON.stringify(payload) : null;
  const signalId = uuidv4();

  // 1. Persist full signal in Postgres (never hits Pusher's 10 KB limit!)
  await sql`
    INSERT INTO call_signals (id, to_user_id, from_id, from_name, from_avatar, type, payload, conv_id, call_type)
    VALUES (${signalId}, ${toUserId}, ${me.id}, ${senderName}, ${senderAvatar}, ${type}, ${payloadStr}, ${convId ?? null}, ${safeCallType})
  `;

  // 2. Send Pusher notification — inline payload ONLY if tiny (< 5 KB), otherwise send signalId ref!
  const includeInline = payloadStr === null || payloadStr.length < 5000;
  try {
    await getPusherServer().trigger(`private-user-${toUserId}`, 'call-signal', {
      signalId,
      from:     { id: me.id, name: senderName, avatar: senderAvatar || undefined },
      type,
      payload:  includeInline ? (payload ?? null) : null,
      fetchRef: !includeInline,
      convId:   convId ?? null,
      callType: safeCallType,
    });
  } catch (err) {
    console.error('[calls/signal] Pusher trigger error (signal saved in DB for fallback poll):', err);
  }

  // 3. Urgent Web Push notification on call-offer
  if (type === 'call-offer') {
    await sendPushToUser(String(toUserId), {
      title: `Incoming ${safeCallType} call`,
      body: `${senderName} is calling you…`,
      icon: senderAvatar || undefined,
      tag: 'nnp-incoming-call',
      requireInteraction: true,
      data: { kind: 'call', convId: convId ?? null },
    });
  }

  return res.status(200).json({ ok: true, signalId });
}
