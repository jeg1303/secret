import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdmin } from '../../_lib/adminAuth.js';
import { getRawSql } from '../../_lib/db.js';
import { triggerUser } from '../../_lib/pusherServer.js';
import { sendPushToUser } from '../../_lib/push.js';
import { ensureUserStatusColumns } from '../../_lib/userStatus.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const title = String(req.body?.title || 'Announcement').trim().slice(0, 80);
  const message = String(req.body?.message || '').trim().slice(0, 300);
  if (!message) return res.status(400).json({ error: 'Announcement message is required' });

  await ensureUserStatusColumns().catch(() => {});
  const sql = getRawSql();
  const users = await sql`
    SELECT id FROM users WHERE COALESCE(is_blocked, false) = false
  `;

  let delivered = 0;
  await Promise.all(
    Array.from(users).map(async (u: any) => {
      const uid = String(u.id);
      await triggerUser(uid, 'admin-announcement', { title, message, createdAt: new Date().toISOString() }).catch(() => {});
      await sendPushToUser(uid, { title, body: message, tag: 'nnp-announcement' }).catch(() => {});
      delivered++;
    })
  );

  return res.status(200).json({ ok: true, delivered });
}
