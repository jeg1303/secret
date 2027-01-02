import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../_lib/auth.js';
import { getDB, getRawSql } from '../../../_lib/db.js';
import { triggerConv, triggerUser } from '../../../_lib/pusherServer.js';
import { sendPushToUser } from '../../../_lib/push.js';
import { uploadToCloudinary } from '../../../_lib/upload.js';
import { v4 as uuidv4 } from 'uuid';

const PAGE_SIZE = 40;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const convId = String(req.query.convId);
  const db = getDB();

  // Verify participant
  const { data: conv } = await db
    .from('conversations')
    .select('id, participant_a, participant_b')
    .eq('id', convId)
    .maybeSingle();

  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  if (conv.participant_a !== me.id && conv.participant_b !== me.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  if (req.method === 'GET') {
    const page = Math.max(1, parseInt(String(req.query.page ?? '1')));
    const offset = (page - 1) * PAGE_SIZE;

    const { data: messages, count, error } = await db
      .from('messages')
      .select('*')
      .eq('conversation_id', convId)
      .eq('conv_type', 'conversation')
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) return res.status(500).json({ error: 'Failed to fetch messages' });

    // Hydrate reply_to manually
    const replyIds = [...new Set((messages ?? []).map((m: any) => m.reply_to_id).filter(Boolean))];
    const replyMap: Record<string, unknown> = {};
    if (replyIds.length > 0) {
      const { data: replies } = await db.from('messages').select('id, content, sender_id, deleted').in('id', replyIds);
      for (const r of (replies ?? []) as any[]) replyMap[r.id] = r;
    }

    return res.status(200).json({
      messages: (messages ?? []).map((m: any) => formatMessage({ ...m, reply_to: replyMap[m.reply_to_id] ?? null })),
      hasMore:  (count ?? 0) > page * PAGE_SIZE,
      total:    count ?? 0,
    });
  }

  if (req.method === 'POST') {
    // Prevent sending DMs if either user blocked the other
    const peerId = conv.participant_a === me.id ? conv.participant_b : conv.participant_a;
    if (peerId) {
      const sql = getRawSql();
      const blk = await sql`
        SELECT 1 FROM user_blocks
        WHERE (blocker_id = ${me.id} AND blocked_id = ${peerId})
           OR (blocker_id = ${peerId} AND blocked_id = ${me.id})
        LIMIT 1
      `;
      if (blk.length) {
        return res.status(403).json({ error: 'Messaging is blocked between you and this user' });
      }
    }

    let content  = '';
    let type: 'text' | 'image' | 'file' = 'text';
    let fileUrl  = '';
    let fileName = '';
    let replyToId: string | null = null;

    if (req.body?.file) {
      replyToId = req.body?.replyTo ?? null;
      const mime = String(req.body?.fileType ?? '');
      const isImage = /^image\//i.test(mime) || /^data:image\//i.test(String(req.body.file));
      const fName = String(req.body?.fileName ?? (isImage ? 'image.jpg' : 'file')).slice(0, 120);
      const caption = String(req.body?.content ?? '').trim();
      const result = await uploadToCloudinary(
        String(req.body.file),
        isImage ? 'image' : 'raw',
        fName
      );
      if (!result) {
        return res.status(502).json({ error: 'Upload failed — check file size or Cloudinary config' });
      }
      fileUrl = result.url;
      fileName = fName;
      type = isImage ? 'image' : 'file';
      content = caption;
    } else {
      content   = String(req.body?.content ?? '').trim();
      replyToId = req.body?.replyTo ?? null;
      if (!content) return res.status(400).json({ error: 'Content is required' });
    }

    const isViewOnce = Boolean(req.body?.isViewOnce);
    const metaJson = req.body?.meta ? req.body.meta : null;

    const { data: msg, error } = await db
      .from('messages')
      .insert({
        id:              uuidv4(),
        conversation_id: convId,
        conv_type:       'conversation',
        sender_id:       me.id,
        content,
        type,
        file_url:        fileUrl,
        file_name:       fileName,
        reply_to_id:     replyToId,
        reactions:       JSON.stringify([]),
        status:          'sent',
        is_view_once:    isViewOnce,
        meta_json:       metaJson ? JSON.stringify(metaJson) : null,
      })
      .select('*')
      .single();

    if (error || !msg) return res.status(500).json({ error: 'Failed to send message' });

    // Hydrate reply_to if present
    let replyTo = null;
    if (replyToId) {
      const { data: rt } = await db.from('messages').select('id, content, sender_id, deleted').eq('id', replyToId).maybeSingle();
      replyTo = rt ?? null;
    }

    // Update conversation's last_message_id and updated_at
    await db
      .from('conversations')
      .update({ last_message_id: (msg as any).id, updated_at: new Date().toISOString() })
      .eq('id', convId);

    const out = formatMessage({ ...(msg as any), reply_to: replyTo });
    // Trigger Pusher for the recipient — sender already has it from the HTTP response
    await triggerConv(convId, 'new-message', { ...out, _senderId: me.id });

    // Also notify recipient's personal channel for instant background notifications & unread badges
    const recipientId = conv.participant_a === me.id ? conv.participant_b : conv.participant_a;
    if (recipientId) {
      const { data: senderProfile } = await db.from('users').select('name, avatar').eq('id', me.id).maybeSingle();
      const senderName = senderProfile?.name ?? me.name;
      const preview = out.type === 'text' ? String(out.content) : out.type === 'image' ? '📷 Photo' : `📎 ${out.fileName || 'Attachment'}`;
      await Promise.all([
        triggerUser(String(recipientId), 'new-message-notify', {
          kind: 'dm',
          convId,
          sender: { id: me.id, name: senderName, avatar: senderProfile?.avatar ?? undefined },
          message: out,
        }),
        sendPushToUser(String(recipientId), {
          title: senderName,
          body: preview,
          icon: senderProfile?.avatar || undefined,
          tag: `conv-${convId}`,
          data: { kind: 'dm', convId },
        }),
      ]);
    }

    return res.status(201).json(out);
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

function formatMessage(m: Record<string, unknown>) {
  let reactions = m.reactions ?? [];
  if (typeof reactions === 'string') {
    try { reactions = JSON.parse(reactions); } catch { reactions = []; }
  }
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
    replyTo:        m.reply_to ?? null,
    reactions,
    status:         m.status,
    edited:         m.edited,
    deleted:        m.deleted,
    isViewOnce:     Boolean(m.is_view_once),
    meta,
    createdAt:      m.created_at,
    updatedAt:      m.updated_at,
  };
}
