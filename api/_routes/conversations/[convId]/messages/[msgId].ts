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
  return {
    _id:       m.id,
    conversationId: m.conversation_id,
    sender:    m.sender_id,
    content:   m.content,
    type:      m.type,
    fileUrl:   m.file_url,
    fileName:  m.file_name,
    replyTo:   m.reply_to_id ?? null,
    reactions: m.reactions ?? [],
    status:    m.status,
    edited:    m.edited,
    deleted:   m.deleted,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
  };
}
