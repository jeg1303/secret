import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../../../_lib/auth.js';
import { getDB } from '../../../../../_lib/db.js';
import { triggerGroup } from '../../../../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId);
  const msgId   = String(req.query.msgId);
  const { emoji } = req.body ?? {};
  if (!emoji) return res.status(400).json({ error: 'emoji required' });

  const db = getDB();

  const { data: membership } = await db
    .from('group_members').select('id').eq('group_id', groupId).eq('user_id', me.id).maybeSingle();
  if (!membership) return res.status(403).json({ error: 'Not a member' });

  const { data: msg } = await db
    .from('messages').select('reactions').eq('id', msgId).eq('conversation_id', groupId).maybeSingle();
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const reactions: { emoji: string; user_id: string }[] = Array.isArray(msg.reactions) ? msg.reactions : [];
  const existing = reactions.findIndex((r) => r.emoji === emoji && r.user_id === me.id);
  if (existing >= 0) {
    reactions.splice(existing, 1);
  } else {
    reactions.push({ emoji, user_id: me.id });
  }

  const { data: updated } = await db
    .from('messages').update({ reactions: JSON.stringify(reactions) }).eq('id', msgId).select('*').single();

  const out = { ...updated!, _id: updated!.id, sender: updated!.sender_id };
  await triggerGroup(groupId, 'message-updated', out);
  return res.status(200).json(out);
}
