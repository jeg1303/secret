import type { VercelRequest, VercelResponse } from '@vercel/node';
import { safeEqual, signAdminToken } from '../../_lib/adminAuth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';

  if (!adminEmail || !adminPassword) {
    return res.status(503).json({ error: 'Admin login is not configured on the server' });
  }

  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Admin email and password are required' });
  }

  const okEmail = safeEqual(String(email).trim().toLowerCase(), adminEmail);
  const okPass = safeEqual(String(password), adminPassword);

  if (!okEmail || !okPass) {
    return res.status(401).json({ error: 'Invalid admin credentials' });
  }

  const token = signAdminToken(adminEmail);
  return res.status(200).json({ token, admin: { email: adminEmail, role: 'admin' } });
}
