import React, { useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import GlassSheet from '../layout/GlassSheet';
import NiroOrb from '../layout/NiroOrb';
import Spinner from '../layout/Spinner';
import api from '../../lib/api';

interface Msg {
  role: 'user' | 'assistant';
  text: string;
}

export default function NiroAssistantModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([
    { role: 'assistant', text: 'Hi! Ask me to "summarize my recent messages", "suggest replies", or chat with anything.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask(promptText: string) {
    const q = promptText.trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setInput('');
    setBusy(true);
    try {
      const r = await api.post('/ai/ask', { prompt: q });
      setMessages((prev) => [...prev, { role: 'assistant', text: r.data.reply || 'Done!' }]);
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', text: 'Could not reach NIRO assistant right now.' }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassSheet open={open} onClose={onClose} title="@niro Smart Assistant" subtitle="Summaries, reply ideas & Q&A">
      <div className="flex flex-col h-[64vh]">
        <div className="flex flex-col items-center pt-3 pb-1">
          <NiroOrb size={68} active={busy} />
          <div className="flex gap-1.5 mt-2 flex-wrap justify-center px-3">
            {['Summarize my recent messages', 'Suggest replies'].map((chip) => (
              <button
                key={chip}
                onClick={() => ask(chip)}
                className="px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-semibold text-white/85 flex items-center gap-1"
              >
                <Sparkles size={10} className="text-cyan-300" /> {chip}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={m.role === 'user' ? 'message-bubble-out text-xs' : 'message-bubble-in text-xs whitespace-pre-wrap'}>
                {m.text}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex justify-start">
              <div className="message-bubble-in py-2 px-3">
                <span className="typing-dot" /> <span className="typing-dot" /> <span className="typing-dot" />
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); ask(input); }}
          className="p-3 border-t border-glass flex items-center gap-2"
        >
          <input
            className="input rounded-full py-2 text-xs flex-1"
            placeholder="Ask @niro anything…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" disabled={busy || !input.trim()} className="niro-send-orb w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0">
            {busy ? <Spinner size={15} className="text-white" /> : <Send size={15} />}
          </button>
        </form>
      </div>
    </GlassSheet>
  );
}
