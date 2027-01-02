import React, { useState } from 'react';
import { Lock, Delete } from 'lucide-react';
import toast from 'react-hot-toast';

export default function AppLockScreen({ expectedPin, onUnlock }: { expectedPin: string; onUnlock: () => void }) {
  const [pin, setPin] = useState('');

  function press(digit: string) {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      if (next === expectedPin) {
        onUnlock();
      } else {
        toast.error('Incorrect PIN');
        setTimeout(() => setPin(''), 180);
      }
    }
  }

  return (
    <div className="keep-dark fixed inset-0 z-[500] bg-black flex flex-col items-center justify-center p-6 text-white">
      <img src="/icons/icon-192.png" alt="NIRO" className="w-16 h-16 rounded-2xl mb-4 shadow-glow" />
      <div className="flex items-center gap-1.5 text-sm font-semibold text-white/80 mb-5">
        <Lock size={15} className="text-brand-400" /> Enter NIRO PIN
      </div>

      {/* Dots */}
      <div className="flex gap-3.5 mb-8">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`w-3.5 h-3.5 rounded-full transition-all border ${
              pin.length > i ? 'bg-brand-500 border-brand-400 scale-110' : 'border-white/25'
            }`}
          />
        ))}
      </div>

      {/* Keypad */}
      <div className="grid grid-cols-3 gap-3 max-w-[260px] w-full">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            onClick={() => press(d)}
            className="h-14 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] text-xl font-semibold text-white active:scale-95 transition-all"
          >
            {d}
          </button>
        ))}
        <div />
        <button
          onClick={() => press('0')}
          className="h-14 rounded-2xl bg-white/[0.07] hover:bg-white/[0.14] text-xl font-semibold text-white active:scale-95 transition-all"
        >
          0
        </button>
        <button
          onClick={() => setPin((p) => p.slice(0, -1))}
          className="h-14 rounded-2xl bg-white/[0.05] hover:bg-white/[0.12] flex items-center justify-center text-white/75"
        >
          <Delete size={20} />
        </button>
      </div>
    </div>
  );
}
