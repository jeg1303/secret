import React, { useEffect, useState } from 'react';
import { Gamepad2, Trophy, HelpCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSheet from '../layout/GlassSheet';
import api from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

interface ChatGame {
  id: string;
  game_type: 'tictactoe' | 'trivia';
  state_json: any;
  winner_id: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  chatId: string;
  convType: 'conversation' | 'group';
}

export default function ChatGamesModal({ open, onClose, chatId, convType }: Props) {
  const me = useAppStore((s) => s.user);
  const [games, setGames] = useState<ChatGame[]>([]);

  async function load() {
    try {
      const r = await api.get(`/chats/${chatId}/games?type=${convType === 'group' ? 'group' : 'conv'}`);
      setGames(r.data.games || []);
    } catch {}
  }

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, chatId]);

  async function startGame(gameType: 'tictactoe' | 'trivia') {
    try {
      const r = await api.post(`/chats/${chatId}/games?type=${convType === 'group' ? 'group' : 'conv'}`, { gameType });
      setGames((prev) => [r.data.game, ...prev]);
      toast.success(gameType === 'tictactoe' ? 'Tic-Tac-Toe started!' : 'Trivia duel posted!');
    } catch {
      toast.error('Could not start game');
    }
  }

  async function makeMove(gameId: string, payload: Record<string, unknown>) {
    try {
      const r = await api.post(`/games/${gameId}/move`, payload);
      setGames((prev) => prev.map((g) => (g.id === gameId ? r.data.game : g)));
    } catch {
      toast.error('Invalid move');
    }
  }

  return (
    <GlassSheet open={open} onClose={onClose} title="Chat Mini-Games" subtitle="Synced live with this chat">
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={() => startGame('tictactoe')}
            className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-white text-xs font-semibold"
          >
            <Gamepad2 size={20} className="text-cyan-400" />
            New Tic-Tac-Toe
          </button>
          <button
            onClick={() => startGame('trivia')}
            className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-white text-xs font-semibold"
          >
            <HelpCircle size={20} className="text-pink-400" />
            New Trivia Duel
          </button>
        </div>

        <div className="space-y-3">
          {games.length === 0 ? (
            <p className="text-center text-xs text-white/45 py-8">Start a game above to challenge your chat!</p>
          ) : (
            games.map((g) => (
              <div key={g.id} className="card p-3.5 space-y-2.5">
                {g.game_type === 'tictactoe' ? (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white flex items-center gap-1.5">
                        <Gamepad2 size={14} className="text-cyan-400" /> Tic-Tac-Toe
                      </span>
                      {g.winner_id && (
                        <span className="text-emerald-400 font-semibold flex items-center gap-1">
                          <Trophy size={12} /> {g.winner_id === '00000000-0000-0000-0000-000000000000' ? 'Draw!' : 'Game Over'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 max-w-[200px] mx-auto">
                      {(g.state_json?.board || Array(9).fill(null)).map((cell: string | null, idx: number) => (
                        <button
                          key={idx}
                          disabled={Boolean(cell || g.winner_id)}
                          onClick={() => makeMove(g.id, { cell: idx })}
                          className="h-14 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xl font-black text-white flex items-center justify-center disabled:opacity-90"
                        >
                          <span className={cell === 'X' ? 'text-cyan-300' : 'text-pink-300'}>{cell || ''}</span>
                        </button>
                      ))}
                    </div>
                    {g.state_json?.lastMove && (
                      <p className="text-[10px] text-center text-white/45">
                        Last: {g.state_json.lastMove.by} placed {g.state_json.lastMove.symbol}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-xs font-bold text-white">{g.state_json?.question?.q}</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(g.state_json?.question?.options || []).map((opt: string, idx: number) => {
                        const myAns = me ? g.state_json?.answers?.[me._id] : null;
                        const picked = myAns?.choice === idx;
                        const correct = idx === g.state_json?.question?.answer;
                        return (
                          <button
                            key={idx}
                            onClick={() => makeMove(g.id, { choice: idx })}
                            className={`py-2 px-3 rounded-xl text-xs font-medium border transition-colors ${
                              myAns && correct
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                : picked && !correct
                                ? 'bg-red-500/20 border-red-400 text-red-300'
                                : 'bg-white/[0.06] border-white/10 text-white/85 hover:bg-white/[0.12]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.values(g.state_json?.answers || {}).map((a: any, i) => (
                        <span key={i} className={`text-[10px] px-2 py-0.5 rounded-full ${a.correct ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/55'}`}>
                          {a.name}: {a.correct ? '✓' : '✗'}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </GlassSheet>
  );
}
