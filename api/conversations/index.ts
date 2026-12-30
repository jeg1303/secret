import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../_lib/auth';
import { getDB } from '../_lib/db';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const db = getDB();

  if (req.method === 'GET') {
    // All conversations where I am participant_a or participant_b
    const { data: convs, error } = await db
      .from('conversations')
      .select('id, participant_a, participant_b, last_message_id, created_at, updated_at')
      .or(`participant_a.eq.${me.id},participant_b.eq.${me.id}`)
      .order('updated_at', { ascending: false });

    if (error) return res.status(500).json({ error: 'Failed to fetch conversations' });

    // Collect all unique user IDs to hydrate participants
    const userIds = [...new Set((convs ?? []).flatMap((c) => [c.participant_a, c.participant_b]))];
    const msgIds  = (convs ?? []).map((c) => c.last_message_id).filter(Boolean) as string[];

    const [{ data: users }, { data: lastMsgs }] = await Promise.all([
      db.from('users').select('id, user_id, name, avatar, is_online, last_seen').in('id', userIds),
      msgIds.length > 0
        ? db.from('messages').select('id, content, type, sender_id, status, edited, deleted, created_at, file_url, file_name').in('id', msgIds)
        : Promise.resolve({ data: [] }),
    ]);

    const userMap = Object.fromEntries((users ?? []).map((u) => [u.id, u]));
    const msgMap  = Object.fromEntries((lastMsgs ?? []).map((m) => [m.id, m]));

    const result = (convs ?? []).map((c) => {
      const other   = c.participant_a === me.id ? userMap[c.participant_b] : userMap[c.participant_a];
      const lastMsg = c.last_message_id ? msgMap[c.last_message_id] : null;

      return {
        _id:          c.id,
        participants: [userMap[c.participant_a], userMap[c.participant_b]]
          .filter(Boolean)
          .map((u) => ({ _id: u.id, userId: u.user_id, name: u.name, avatar: u.avatar, isOnline: u.is_online, lastSeen: u.last_seen })),
        lastMessage: lastMsg ? {
          _id:       lastMsg.id,
          content:   lastMsg.content,
          type:      lastMsg.type,
          sender:    lastMsg.sender_id,
          status:    lastMsg.status,
          edited:    lastMsg.edited,
          deleted:   lastMsg.deleted,
          createdAt: lastMsg.created_at,
          fileUrl:   lastMsg.file_url,
          fileName:  lastMsg.file_name,
        } : null,
        createdAt:  c.created_at,
        updatedAt:  c.updated_at,
      };
    });

    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const { friendId } = req.body ?? {};
    if (!friendId) return res.status(400).json({ error: 'friendId required' });

    const [aId, bId] = [me.id, friendId].sort();

    // Verify friendship
    const { data: friendship } = await db
      .from('friendships')
      .select('id')
      .eq('user_a', aId)
      .eq('user_b', bId)
      .maybeSingle();

    if (!friendship) return res.status(403).json({ error: 'You must be friends to chat' });

    // Find or create conversation
    let { data: conv } = await db
      .from('conversations')
      .select('id, participant_a, participant_b, last_message_id, created_at, updated_at')
      .eq('participant_a', aId)
      .eq('participant_b', bId)
      .maybeSingle();

    if (!conv) {
      const { data: created } = await db
        .from('conversations')
        .insert({ id: uuidv4(), participant_a: aId, participant_b: bId })
        .select('id, participant_a, participant_b, last_message_id, created_at, updated_at')
        .single();
      conv = created;
    }

    if (!conv) return res.status(500).json({ error: 'Failed to create conversation' });

    // Hydrate participants
    const { data: users } = await db
      .from('users')
      .select('id, user_id, name, avatar, is_online, last_seen')
      .in('id', [conv.participant_a, conv.participant_b]);

    const userMap = Object.fromEntries((users ?? []).map((u) => [u.id, u]));

    return res.status(200).json({
      _id: conv.id,
      participants: [conv.participant_a, conv.participant_b].map((uid) => ({
        _id:      userMap[uid]?.id,
        userId:   userMap[uid]?.user_id,
        name:     userMap[uid]?.name,
        avatar:   userMap[uid]?.avatar,
        isOnline: userMap[uid]?.is_online,
        lastSeen: userMap[uid]?.last_seen,
      })),
      lastMessage: null,
      createdAt:  conv.created_at,
      updatedAt:  conv.updated_at,
    });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
