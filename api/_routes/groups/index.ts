import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const db = getDB();

  if (req.method === 'GET') {
    const { data: memberships } = await db
      .from('group_members').select('group_id').eq('user_id', me.id);

    const groupIds = (memberships ?? []).map((m) => m.group_id as string);
    if (groupIds.length === 0) return res.status(200).json([]);

    const { data: groups } = await db
      .from('groups')
      .select('id, name, avatar, description, created_by, last_message_id, created_at, updated_at')
      .in('id', groupIds)
      .order('updated_at', { ascending: false });

    const lastMsgIds = (groups ?? []).map((g) => g.last_message_id as string).filter(Boolean);

    const [{ data: allMembers }, { data: lastMsgs }] = await Promise.all([
      db.from('group_members').select('group_id, user_id, role, created_at').in('group_id', groupIds),
      lastMsgIds.length > 0
        ? db.from('messages').select('id, content, type, sender_id, created_at, deleted').in('id', lastMsgIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ]);

    const memberUserIds = [...new Set((allMembers ?? []).map((m) => m.user_id as string))];
    const { data: memberUsers } = memberUserIds.length > 0
      ? await db.from('users').select('id, user_id, name, avatar, is_online').in('id', memberUserIds)
      : { data: [] as Record<string, unknown>[] };

    const userMap = Object.fromEntries((memberUsers ?? []).map((u) => [u.id as string, u]));
    const msgMap  = Object.fromEntries((lastMsgs ?? []).map((m) => [m.id as string, m]));

    const result = (groups ?? []).map((g) => {
      const gid     = g.id as string;
      const lastMid = g.last_message_id as string | null;

      const members = (allMembers ?? [])
        .filter((m) => m.group_id === gid)
        .map((m) => {
          const uid  = m.user_id as string;
          const u    = userMap[uid];
          return {
            user: u
              ? { _id: u.id, userId: u.user_id, name: u.name, avatar: u.avatar, isOnline: u.is_online }
              : uid,
            role:     m.role,
            joinedAt: m.created_at,
          };
        });

      const lastMsg = lastMid ? msgMap[lastMid] : null;

      return {
        _id:         g.id,
        name:        g.name,
        avatar:      g.avatar,
        description: g.description,
        createdBy:   g.created_by,
        members,
        lastMessage: lastMsg
          ? { _id: lastMsg.id, content: lastMsg.content, type: lastMsg.type, sender: lastMsg.sender_id, createdAt: lastMsg.created_at, deleted: lastMsg.deleted }
          : null,
        createdAt: g.created_at,
        updatedAt: g.updated_at,
      };
    });

    return res.status(200).json(result);
  }

  if (req.method === 'POST') {
    const { name, memberIds, description } = req.body ?? {};
    if (!name?.trim()) return res.status(400).json({ error: 'Group name required' });
    if (!Array.isArray(memberIds) || memberIds.length === 0) {
      return res.status(400).json({ error: 'At least one member required' });
    }

    for (const memberId of memberIds) {
      const [aId, bId] = [me.id, memberId].sort();
      const { data: f } = await db.from('friendships').select('id').eq('user_a', aId).eq('user_b', bId).maybeSingle();
      if (!f) return res.status(403).json({ error: `${memberId} is not your friend` });
    }

    const groupId = uuidv4();
    const { error } = await db.from('groups').insert({
      id:          groupId,
      name:        name.trim(),
      description: description?.trim() ?? '',
      created_by:  me.id,
      avatar:      '',
    });
    if (error) return res.status(500).json({ error: 'Failed to create group' });

    const memberRows: Record<string, unknown>[] = [
      { id: uuidv4(), group_id: groupId, user_id: me.id, role: 'admin' },
      ...(memberIds as string[]).map((uid) => ({ id: uuidv4(), group_id: groupId, user_id: uid, role: 'member' })),
    ];
    await db.from('group_members').insert(memberRows);

    const { data: group } = await db.from('groups').select('*').eq('id', groupId).single();
    return res.status(201).json({ ...group, _id: (group as Record<string, unknown>).id });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
