import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdmin } from '../../_lib/adminAuth.js';
import { getRawSql } from '../../_lib/db.js';
import { ensureUserStatusColumns } from '../../_lib/userStatus.js';
import { triggerUser } from '../../_lib/pusherServer.js';

/**
 * POST /api/admin/users/:id/status
 * Body: { action: 'block' | 'unblock' | 'suspend' | 'unsuspend', reason?: string, durationHours?: number }
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const id = String(req.query.id || '');
  const { action, reason, durationHours } = req.body ?? {};
  if (!id || !['block', 'unblock', 'suspend', 'unsuspend'].includes(action)) {
    return res.status(400).json({ error: 'Valid action required (block/unblock/suspend/unsuspend)' });
  }

  await ensureUserStatusColumns();
  const sql = getRawSql();
  const cleanReason = String(reason || '').trim().slice(0, 200);

  let rows: any[] = [];
  if (action === 'block') {
    rows = await sql`
      UPDATE users
      SET is_blocked = true, is_online = false, block_reason = ${cleanReason}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, user_id, name, email, is_blocked, is_suspended, suspended_until, block_reason
    `;
    await triggerUser(id, 'account-restricted', {
      message: cleanReason ? `Your account is blocked: ${cleanReason}` : 'Your account has been blocked by an admin.',
    }).catch(() => {});
  } else if (action === 'unblock') {
    rows = await sql`
      UPDATE users
      SET is_blocked = false, block_reason = '', updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, user_id, name, email, is_blocked, is_suspended, suspended_until, block_reason
    `;
  } else if (action === 'suspend') {
    const hrs = Number(durationHours || 0);
    const until = hrs > 0 ? new Date(Date.now() + hrs * 3600 * 1000).toISOString() : null;
    rows = await sql`
      UPDATE users
      SET is_suspended = true, suspended_until = ${until}, is_online = false, block_reason = ${cleanReason}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, user_id, name, email, is_blocked, is_suspended, suspended_until, block_reason
    `;
    await triggerUser(id, 'account-restricted', {
      message: until
        ? `Your account is suspended until ${new Date(until).toLocaleString()}${cleanReason ? ` (${cleanReason})` : ''}`
        : `Your account is suspended${cleanReason ? `: ${cleanReason}` : ''}`,
    }).catch(() => {});
  } else {
    rows = await sql`
      UPDATE users
      SET is_suspended = false, suspended_until = NULL, block_reason = '', updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, user_id, name, email, is_blocked, is_suspended, suspended_until, block_reason
    `;
  }

  if (!rows.length) return res.status(404).json({ error: 'User not found' });
  return res.status(200).json({ ok: true, user: rows[0] });
}
