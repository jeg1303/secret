import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../../_lib/auth.js';
import { getDB } from '../../../../_lib/db.js';
import { triggerConv } from '../../../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const convId = String(req.query.convId);
  const msgId  = String(req.query.msgId);
  const db = getDB();

  // Verify participant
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
    .select('*')
    .eq('id', msgId)
    .eq('conversation_id', convId)
    .maybeSingle();

  if (!msg) return res.status(404).json({ error: 'Message not found' });

  if (req.method === 'PATCH') {
    if (msg.sender_id !== me.id) return res.status(403).json({ error: 'Not your message' });
    const content = String(req.body?.content ?? '').trim();
    if (!content) return res.status(400).json({ error: 'Content required' });

    const { data: updated } = await db
      .from('messages')
      .update({ content, edited: true })
      .eq('id', msgId)
      .select('*')
      .single();

    const out = formatMessage(updated!);
    await triggerConv(convId, 'message-updated', out);
    return res.status(200).json(out);
  }

  if (req.method === 'DELETE') {
    if (msg.sender_id !== me.id) return res.status(403).json({ error: 'Not your message' });

    const { data: updated } = await db
      .from('messages')
      .update({ deleted: true, content: '' })
      .eq('id', msgId)
      .select('*')
      .single();

    const out = formatMessage(updated!);
    await triggerConv(convId, 'message-updated', out);
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

function formatMessage(m: Record<string, unknown>) {
  let reactions: any[] = [];
  if (Array.isArray(m.reactions)) reactions = m.reactions;
  else if (typeof m.reactions === 'string') {
    try { const p = JSON.parse(m.reactions); if (Array.isArray(p)) reactions = p; } catch {}
  }
  return {
    _id:       m.id,
    conversationId: m.conversation_id,
    sender:    m.sender_id,
    content:   m.content,
    type:      m.type,
    fileUrl:   m.file_url,
    fileName:  m.file_name,
    reactions: reactions.map((r: any) => ({ emoji: String(r.emoji), userId: String(r.userId || r.user_id || '') })),
    status:    m.status,
    edited:    Boolean(m.edited),
    deleted:   Boolean(m.deleted),
    isViewOnce: Boolean(m.is_view_once),
    createdAt: m.created_at,
    updatedAt: m.updated_at,
  };
}
