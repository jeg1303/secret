import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { triggerConv, triggerGroup } from '../../_lib/pusherServer.js';

const TRIVIA_BANK = [
  { q: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], answer: 1 },
  { q: 'How many continents are on Earth?', options: ['5', '6', '7', '8'], answer: 2 },
  { q: 'Which ocean is the largest?', options: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], answer: 3 },
  { q: 'Who painted the Mona Lisa?', options: ['Van Gogh', 'Da Vinci', 'Picasso', 'Monet'], answer: 1 },
  { q: 'What is the chemical symbol for Gold?', options: ['Ag', 'Gd', 'Au', 'Go'], answer: 2 },
];

function checkTicTacToeWinner(board: (string | null)[]): string | null {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? 'draw' : null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const sql = getRawSql();
  const mode = String(req.query.mode || '');

  try {
    // ── GROUP TASKS, EVENTS & EXPENSE SPLITTER ─────────────────────────────
    if (mode === 'group-items') {
      const groupId = String(req.query.groupId || '');
      if (req.method === 'GET') {
        const rows = await sql`
          SELECT gi.*, u.name AS creator_name
          FROM group_items gi
          JOIN users u ON u.id = gi.created_by
          WHERE gi.group_id = ${groupId}
          ORDER BY gi.created_at DESC
          LIMIT 100
        `;
        return res.status(200).json({ items: Array.from(rows) });
      }
      if (req.method === 'POST') {
        const kind = ['task', 'event', 'expense'].includes(String(req.body?.kind)) ? String(req.body.kind) : 'task';
        const title = String(req.body?.title || '').trim().slice(0, 140);
        if (!title) return res.status(400).json({ error: 'Title required' });
        const description = String(req.body?.description || '').trim().slice(0, 300);
        const amount = Number(req.body?.amount || 0) || 0;
        const dueAt = req.body?.dueAt ? new Date(String(req.body.dueAt)).toISOString() : null;
        const dataJson = req.body?.dataJson || (kind === 'event' ? { rsvp: { [me.id]: 'yes' } } : kind === 'expense' ? { splitCount: Number(req.body?.splitCount || 2), paidBy: me.name } : {});
        const id = uuidv4();
        const rows = await sql`
          INSERT INTO group_items (id, group_id, created_by, kind, title, description, amount, due_at, data_json)
          VALUES (${id}, ${groupId}, ${me.id}, ${kind}, ${title}, ${description}, ${amount}, ${dueAt}, ${JSON.stringify(dataJson)}::jsonb)
          RETURNING *
        `;
        await triggerGroup(groupId, 'group-items-updated', { id }).catch(() => {});
        return res.status(201).json({ item: rows[0] });
      }
      if (req.method === 'PATCH' && req.query.id) {
        const id = String(req.query.id);
        const existing = await sql`SELECT * FROM group_items WHERE id = ${id} AND group_id = ${groupId} LIMIT 1`;
        if (!existing.length) return res.status(404).json({ error: 'Not found' });
        const row = existing[0] as any;
        const done = typeof req.body?.done === 'boolean' ? req.body.done : row.done;
        let dataJson = row.data_json || {};
        if (req.body?.rsvp && ['yes', 'no', 'maybe'].includes(String(req.body.rsvp))) {
          dataJson = { ...dataJson, rsvp: { ...(dataJson.rsvp || {}), [me.id]: String(req.body.rsvp) } };
        }
        await sql`UPDATE group_items SET done = ${done}, data_json = ${JSON.stringify(dataJson)}::jsonb WHERE id = ${id}`;
        await triggerGroup(groupId, 'group-items-updated', { id }).catch(() => {});
        return res.status(200).json({ ok: true, done, dataJson });
      }
      if (req.method === 'DELETE' && req.query.id) {
        await sql`DELETE FROM group_items WHERE id = ${String(req.query.id)} AND group_id = ${groupId}`;
        await triggerGroup(groupId, 'group-items-updated', { id: String(req.query.id) }).catch(() => {});
        return res.status(200).json({ ok: true });
      }
    }

    // ── IN-CHAT MINI-GAMES (Tic-Tac-Toe & Trivia Duel) ─────────────────────
    if (mode === 'games') {
      const convId = String(req.query.id || '');
      const convType = req.query.type === 'group' ? 'group' : 'conversation';
      if (req.method === 'GET') {
        const rows = await sql`
          SELECT * FROM chat_games
          WHERE conv_id = ${convId} AND conv_type = ${convType}
          ORDER BY updated_at DESC
          LIMIT 15
        `;
        return res.status(200).json({ games: Array.from(rows) });
      }
      if (req.method === 'POST') {
        const gameType = req.body?.gameType === 'trivia' ? 'trivia' : 'tictactoe';
        const id = uuidv4();
        const stateJson = gameType === 'tictactoe'
          ? { board: Array(9).fill(null), players: { X: me.id, O: null }, lastMove: null }
          : { question: TRIVIA_BANK[Math.floor(Math.random() * TRIVIA_BANK.length)], answers: {} };
        const rows = await sql`
          INSERT INTO chat_games (id, conv_id, conv_type, game_type, state_json, turn_user_id)
          VALUES (${id}, ${convId}, ${convType}, ${gameType}, ${JSON.stringify(stateJson)}::jsonb, ${me.id})
          RETURNING *
        `;
        const event = { game: rows[0] };
        if (convType === 'group') await triggerGroup(convId, 'game-updated', event).catch(() => {});
        else await triggerConv(convId, 'game-updated', event).catch(() => {});
        return res.status(201).json(event);
      }
    }

    if (mode === 'game-move' && req.method === 'POST' && req.query.gameId) {
      const gameId = String(req.query.gameId);
      const rows = await sql`SELECT * FROM chat_games WHERE id = ${gameId} LIMIT 1`;
      if (!rows.length) return res.status(404).json({ error: 'Game not found' });
      const game = rows[0] as any;
      const state = game.state_json || {};

      if (game.game_type === 'tictactoe') {
        const idx = Number(req.body?.cell);
        if (idx < 0 || idx > 8 || state.board[idx] || game.winner_id) {
          return res.status(400).json({ error: 'Invalid move' });
        }
        let symbol: 'X' | 'O' = 'X';
        if (state.players.X === me.id) symbol = 'X';
        else {
          if (!state.players.O) state.players.O = me.id;
          symbol = state.players.O === me.id ? 'O' : 'X';
        }
        state.board[idx] = symbol;
        state.lastMove = { cell: idx, symbol, by: me.name };
        const winSym = checkTicTacToeWinner(state.board);
        const winnerId = winSym === 'draw' ? '00000000-0000-0000-0000-000000000000' : winSym ? me.id : null;
        await sql`
          UPDATE chat_games SET state_json = ${JSON.stringify(state)}::jsonb, winner_id = ${winnerId}, updated_at = NOW()
          WHERE id = ${gameId}
        `;
      } else {
        const choice = Number(req.body?.choice);
        state.answers = { ...(state.answers || {}), [me.id]: { name: me.name, choice, correct: choice === state.question.answer } };
        await sql`UPDATE chat_games SET state_json = ${JSON.stringify(state)}::jsonb, updated_at = NOW() WHERE id = ${gameId}`;
      }

      const updated = await sql`SELECT * FROM chat_games WHERE id = ${gameId} LIMIT 1`;
      const event = { game: updated[0] };
      if (game.conv_type === 'group') await triggerGroup(String(game.conv_id), 'game-updated', event).catch(() => {});
      else await triggerConv(String(game.conv_id), 'game-updated', event).catch(() => {});
      return res.status(200).json(event);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    console.error('[niro/social]', mode, err);
    return res.status(500).json({ error: err?.message || 'Social feature error' });
  }
}
