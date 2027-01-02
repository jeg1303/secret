import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { sendPushToUser } from '../../_lib/push.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const result = await sendPushToUser(me.id, {
    title: 'Naanga Naalu Peru',
    body: `Hey ${me.name}! Phone notifications are working 🎉`,
    tag: 'nnp-test-push',
    data: { kind: 'test' },
  });

  if (!result.configured) {
    return res.status(503).json({ error: 'Push keys are not configured on the server', ...result });
  }
  if (result.total === 0) {
    return res.status(400).json({ error: 'No phone subscribed yet — toggle Phone Push Alerts ON first', ...result });
  }
  return res.status(200).json({ ok: result.sent > 0, ...result });
}
