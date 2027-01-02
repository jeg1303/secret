import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { triggerGroup } from '../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId || '');
  const pollId = req.query.pollId ? String(req.query.pollId) : '';
  const sql = getRawSql();

  const mem = await sql`SELECT id FROM group_members WHERE group_id = ${groupId} AND user_id = ${me.id} LIMIT 1`;
  if (!mem.length) return res.status(403).json({ error: 'Not a member of this group' });

  async function hydratePolls() {
    const polls = await sql`
      SELECT p.id, p.group_id, p.created_by, p.question, p.options, p.created_at, u.name AS creator_name
      FROM polls p
      JOIN users u ON u.id = p.created_by
      WHERE p.group_id = ${groupId}
      ORDER BY p.created_at DESC
      LIMIT 30
    `;
    const ids = Array.from(polls).map((p: any) => p.id);
    const votes = ids.length
      ? await sql`SELECT poll_id, user_id, option_index FROM poll_votes WHERE poll_id = ANY(${ids})`
      : [];

    return Array.from(polls).map((p: any) => {
      const pVotes = Array.from(votes).filter((v: any) => v.poll_id === p.id);
      const opts: string[] = Array.isArray(p.options) ? p.options : JSON.parse(p.options || '[]');
      const myVoteRow = pVotes.find((v: any) => v.user_id === me.id) as any;
      return {
        _id: p.id,
        groupId: p.group_id,
        createdBy: p.created_by,
        creatorName: p.creator_name,
        question: p.question,
        options: opts.map((label, idx) => ({
          label,
          count: pVotes.filter((v: any) => Number(v.option_index) === idx).length,
        })),
        totalVotes: pVotes.length,
        myVote: myVoteRow ? Number(myVoteRow.option_index) : null,
        createdAt: p.created_at,
      };
    });
  }

  if (req.method === 'GET') {
    return res.status(200).json({ polls: await hydratePolls() });
  }

  // POST /api/groups/:groupId/polls/:pollId/vote
  if (req.method === 'POST' && pollId) {
    const idx = Number(req.body?.optionIndex);
    if (!Number.isInteger(idx) || idx < 0) {
      return res.status(400).json({ error: 'Valid optionIndex required' });
    }
    await sql`
      INSERT INTO poll_votes (poll_id, user_id, option_index)
      VALUES (${pollId}, ${me.id}, ${idx})
      ON CONFLICT (poll_id, user_id) DO UPDATE SET option_index = ${idx}
    `;
    const polls = await hydratePolls();
    await triggerGroup(groupId, 'poll-updated', { pollId }).catch(() => {});
    return res.status(200).json({ polls });
  }

  // POST /api/groups/:groupId/polls
  if (req.method === 'POST') {
    const question = String(req.body?.question || '').trim().slice(0, 180);
    const rawOpts: unknown[] = Array.isArray(req.body?.options) ? req.body.options : [];
    const options = rawOpts.map((o) => String(o || '').trim().slice(0, 80)).filter(Boolean).slice(0, 6);
    if (!question || options.length < 2) {
      return res.status(400).json({ error: 'Question and at least 2 options required' });
    }
    const id = uuidv4();
    await sql`
      INSERT INTO polls (id, group_id, created_by, question, options)
      VALUES (${id}, ${groupId}, ${me.id}, ${question}, ${JSON.stringify(options)}::jsonb)
    `;
    const polls = await hydratePolls();
    await triggerGroup(groupId, 'poll-updated', { pollId: id }).catch(() => {});
    return res.status(201).json({ polls });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
