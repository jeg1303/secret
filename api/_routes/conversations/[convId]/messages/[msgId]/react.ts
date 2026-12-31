import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../../../_lib/auth.js';
import { getDB } from '../../../../../_lib/db.js';
import { triggerConv } from '../../../../../_lib/pusherServer.js';

interface Reaction { emoji: string; user_id: string; }

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const convId = String(req.query.convId);
  const msgId  = String(req.query.msgId);
  const { emoji } = req.body ?? {};
  if (!emoji) return res.status(400).json({ error: 'emoji required' });

  const db = getDB();

  const { data: conv } = await db
    .from('conversations')
    .select('participant_a, participant_b')
    .eq('id', convId)
    .maybeSingle();

  if (!conv || (conv.participant_a !== me.id && conv.participant_b !== me.id)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const { data: msg } = await db
    .from('messages')
    .select('id, reactions')
    .eq('id', msgId)
    .maybeSingle();

  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const reactions: Reaction[] = Array.isArray(msg.reactions) ? msg.reactions as Reaction[] : [];
  const idx = reactions.findIndex((r) => r.emoji === emoji && r.user_id === me.id);

  if (idx >= 0) {
    reactions.splice(idx, 1);    // toggle off
  } else {
    reactions.push({ emoji, user_id: me.id });
  }

  const { data: updated } = await db
    .from('messages')
    .update({ reactions })
    .eq('id', msgId)
    .select('*')
    .single();

  const out = { ...updated, _id: updated!.id, sender: updated!.sender_id };
  await triggerConv(convId, 'message-updated', out);
  return res.status(200).json(out);
}
