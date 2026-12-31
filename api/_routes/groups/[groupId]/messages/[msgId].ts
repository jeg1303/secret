import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../../_lib/auth.js';
import { getDB } from '../../../../_lib/db.js';
import { triggerGroup } from '../../../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId);
  const msgId   = String(req.query.msgId);
  const db = getDB();

  const { data: membership } = await db
    .from('group_members').select('role').eq('group_id', groupId).eq('user_id', me.id).maybeSingle();
  if (!membership) return res.status(403).json({ error: 'Not a member' });

  const { data: msg } = await db
    .from('messages').select('*').eq('id', msgId).eq('conversation_id', groupId).maybeSingle();
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  if (req.method === 'PATCH') {
    if (msg.sender_id !== me.id) return res.status(403).json({ error: 'Not your message' });
    const content = String(req.body?.content ?? '').trim();
    if (!content) return res.status(400).json({ error: 'Content required' });
    const { data: updated } = await db.from('messages').update({ content, edited: true }).eq('id', msgId).select('*').single();
    const out = { ...updated!, _id: updated!.id, sender: updated!.sender_id };
    await triggerGroup(groupId, 'message-updated', out);
    return res.status(200).json(out);
  }

  if (req.method === 'DELETE') {
    const isAdmin = membership.role === 'admin';
    if (msg.sender_id !== me.id && !isAdmin) return res.status(403).json({ error: 'Not authorized' });
    const { data: updated } = await db.from('messages').update({ deleted: true, content: '' }).eq('id', msgId).select('*').single();
    const out = { ...updated!, _id: updated!.id, sender: updated!.sender_id };
    await triggerGroup(groupId, 'message-updated', out);
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
