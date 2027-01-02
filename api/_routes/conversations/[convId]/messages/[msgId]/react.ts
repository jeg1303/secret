import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../../../_lib/auth.js';
import { getDB } from '../../../../../_lib/db.js';
import { triggerConv } from '../../../../../_lib/pusherServer.js';

interface Reaction {
  emoji: string;
  userId?: string;
  user_id?: string;
}

function parseReactions(raw: unknown): Reaction[] {
  if (Array.isArray(raw)) return raw as Reaction[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function formatMessage(m: Record<string, unknown>) {
  const reactions = parseReactions(m.reactions).map((r) => ({
    emoji: String(r.emoji),
    userId: String(r.userId || r.user_id || ''),
  }));
  let meta = m.meta_json ?? null;
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta); } catch { meta = null; }
  }
  return {
    _id:            m.id,
    conversationId: m.conversation_id,
    sender:         m.sender_id,
    content:        m.content,
    type:           m.type,
    fileUrl:        m.file_url,
    fileName:       m.file_name,
    reactions,
    status:         m.status,
    edited:         Boolean(m.edited),
    deleted:        Boolean(m.deleted),
    isViewOnce:     Boolean(m.is_view_once),
    meta,
    createdAt:      m.created_at,
    updatedAt:      m.updated_at,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const convId = String(req.query.convId);
  const msgId  = String(req.query.msgId);
  const emoji  = String(req.body?.emoji || '').trim().slice(0, 16);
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
    .eq('conversation_id', convId)
    .maybeSingle();

  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const reactions = parseReactions(msg.reactions).map((r) => ({
    emoji: String(r.emoji),
    userId: String(r.userId || r.user_id || ''),
  }));
  const idx = reactions.findIndex((r) => r.emoji === emoji && r.userId === me.id);

  if (idx >= 0) {
    reactions.splice(idx, 1); // toggle off
  } else {
    reactions.push({ emoji, userId: me.id });
  }

  const { data: updated, error } = await db
    .from('messages')
    .update({ reactions: JSON.stringify(reactions), updated_at: new Date().toISOString() })
    .eq('id', msgId)
    .select('*')
    .single();

  if (error || !updated) {
    console.error('[dm/react] update failed:', error);
    return res.status(500).json({ error: 'Failed to save reaction' });
  }

  const out = formatMessage(updated as Record<string, unknown>);
  await triggerConv(convId, 'message-updated', out).catch(() => {});
  return res.status(200).json(out);
}
