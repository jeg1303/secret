import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../../../_lib/auth.js';
import { getDB } from '../../../../../_lib/db.js';
import { triggerGroup } from '../../../../../_lib/pusherServer.js';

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

  const groupId = String(req.query.groupId);
  const msgId   = String(req.query.msgId);
  const emoji   = String(req.body?.emoji || '').trim().slice(0, 16);
  if (!emoji) return res.status(400).json({ error: 'emoji required' });

  const db = getDB();

  const { data: membership } = await db
    .from('group_members').select('id').eq('group_id', groupId).eq('user_id', me.id).maybeSingle();
  if (!membership) return res.status(403).json({ error: 'Not a member' });

  const { data: msg } = await db
    .from('messages').select('id, reactions').eq('id', msgId).eq('conversation_id', groupId).maybeSingle();
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const reactions = parseReactions(msg.reactions).map((r) => ({
    emoji: String(r.emoji),
    userId: String(r.userId || r.user_id || ''),
  }));
  const existing = reactions.findIndex((r) => r.emoji === emoji && r.userId === me.id);
  if (existing >= 0) {
    reactions.splice(existing, 1);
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
    console.error('[group/react] update failed:', error);
    return res.status(500).json({ error: 'Failed to save reaction' });
  }

  const out = formatMessage(updated as Record<string, unknown>);
  await triggerGroup(groupId, 'message-updated', out).catch(() => {});
  return res.status(200).json(out);
}
