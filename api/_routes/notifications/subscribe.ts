import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { ensurePushTable } from '../../_lib/push.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  await ensurePushTable();
  const sql = getRawSql();

  if (req.method === 'POST') {
    const sub = req.body?.subscription ?? req.body;
    const endpoint = sub?.endpoint;
    const p256dh = sub?.keys?.p256dh;
    const auth = sub?.keys?.auth;
    if (!endpoint || !p256dh || !auth) {
      return res.status(400).json({ error: 'Invalid push subscription' });
    }
    const ua = String(req.headers['user-agent'] || '').slice(0, 250);
    await sql`
      INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
      VALUES (${me.id}, ${endpoint}, ${p256dh}, ${auth}, ${ua})
      ON CONFLICT (endpoint) DO UPDATE
      SET user_id = ${me.id}, p256dh = ${p256dh}, auth = ${auth}, user_agent = ${ua}
    `;
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const endpoint = req.body?.endpoint;
    if (endpoint) {
      await sql`DELETE FROM push_subscriptions WHERE user_id = ${me.id} AND endpoint = ${endpoint}`;
    } else {
      await sql`DELETE FROM push_subscriptions WHERE user_id = ${me.id}`;
    }
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
