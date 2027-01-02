import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../_lib/auth.js';
import { getDB } from '../../../_lib/db.js';
import { triggerGroup, triggerUser } from '../../../_lib/pusherServer.js';
import { sendPushToUser } from '../../../_lib/push.js';
import { uploadToCloudinary } from '../../../_lib/upload.js';
import { v4 as uuidv4 } from 'uuid';

const PAGE_SIZE = 40;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId);
  const db = getDB();

  const { data: membership } = await db
    .from('group_members')
    .select('role')
    .eq('group_id', groupId)
    .eq('user_id', me.id)
    .maybeSingle();

  if (!membership) return res.status(403).json({ error: 'Not a member' });

  if (req.method === 'GET') {
    const page   = Math.max(1, parseInt(String(req.query.page ?? '1')));
    const offset = (page - 1) * PAGE_SIZE;

    const { data: messages, count } = await db
      .from('messages')
      .select('*')
      .eq('conversation_id', groupId)
      .eq('conv_type', 'group')
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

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
      if (!content) return res.status(400).json({ error: 'Content required' });
    }

    const isViewOnce = Boolean(req.body?.isViewOnce);
    const metaJson = req.body?.meta ? req.body.meta : null;

    const { data: msg, error } = await db
      .from('messages')
      .insert({
        id:              uuidv4(),
        conversation_id: groupId,
        conv_type:       'group',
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

    await db
      .from('groups')
      .update({ last_message_id: (msg as any).id, updated_at: new Date().toISOString() })
      .eq('id', groupId);

    const out = formatMessage({ ...(msg as any), reply_to: replyTo });
    await triggerGroup(groupId, 'new-message', { ...out, _senderId: me.id });

    // Also notify all other group members' personal channels for instant notifications & unread badges
    const [{ data: members }, { data: groupInfo }, { data: senderProfile }] = await Promise.all([
      db.from('group_members').select('user_id').eq('group_id', groupId),
      db.from('groups').select('name').eq('id', groupId).maybeSingle(),
      db.from('users').select('name, avatar').eq('id', me.id).maybeSingle(),
    ]);
    const recipients = ((members ?? []) as any[]).map((m) => String(m.user_id)).filter((id) => id !== me.id);
    const senderName = senderProfile?.name ?? me.name;
    const gName = groupInfo?.name ?? 'Group';
    const preview = out.type === 'text' ? String(out.content) : out.type === 'image' ? '📷 Photo' : `📎 ${out.fileName || 'Attachment'}`;
    await Promise.all(
      recipients.flatMap((uid) => [
        triggerUser(uid, 'new-message-notify', {
          kind: 'group',
          groupId,
          groupName: gName,
          sender: { id: me.id, name: senderName, avatar: senderProfile?.avatar ?? undefined },
          message: out,
        }),
        sendPushToUser(uid, {
          title: `${gName} • ${senderName}`,
          body: preview,
          icon: senderProfile?.avatar || undefined,
          tag: `group-${groupId}`,
          data: { kind: 'group', groupId },
        }),
      ])
    );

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
