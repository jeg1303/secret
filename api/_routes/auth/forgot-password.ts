import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { getRawSql } from '../../_lib/db.js';
import { ensurePasswordResetsTable, normalizeUsername } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const raw = req.body?.identifier ?? req.body?.email ?? req.body?.username ?? '';
  if (!String(raw).trim()) return res.status(400).json({ error: 'Email or username is required' });

  await ensurePasswordResetsTable();
  const sql = getRawSql();
  const emailClean = String(raw).trim().toLowerCase();
  const userClean = normalizeUsername(String(raw));

  const rows = await sql`
    SELECT id, email, name FROM users
    WHERE LOWER(email) = ${emailClean} OR LOWER(user_id) = ${userClean}
    LIMIT 1
  `;

  let emailSent = false;
  if (rows.length) {
    const user = rows[0] as { id: string; email: string; name: string };
    const code = String(crypto.randomInt(100000, 999999));
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    await sql`DELETE FROM password_resets WHERE user_id = ${user.id}`;
    await sql`
      INSERT INTO password_resets (user_id, code_hash, expires_at)
      VALUES (${user.id}, ${codeHash}, ${expiresAt})
    `;

    // Send via Resend if configured
    if (process.env.RESEND_API_KEY) {
      try {
        const fromAddr = process.env.RESEND_FROM || 'NNP <onboarding@resend.dev>';
        const mailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          },
          body: JSON.stringify({
            from: fromAddr,
            to: [user.email],
            subject: 'Your password reset code – Naanga Naalu Peru',
            html: `<p>Hi ${user.name},</p><p>Your 6-digit password reset code is:</p><h2 style="letter-spacing:6px;font-family:monospace;">${code}</h2><p>This code expires in 15 minutes.</p>`,
          }),
        });
        emailSent = mailRes.ok;
      } catch (err) {
        console.error('[forgot-password] email send error:', err);
      }
    }
  }

  return res.status(200).json({
    ok: true,
    emailSent,
    message: emailSent
      ? 'We sent a 6-digit reset code to your email (valid 15 min).'
      : 'Reset code created! Ask your Admin to share your 6-digit code from the Admin Panel (or configure RESEND_API_KEY for automatic email delivery).',
  });
}
