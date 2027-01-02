import React, { useEffect, useRef, useState } from 'react';
import { Lock, Delete, Fingerprint, ScanFace, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';
import { getBiometricLabel, verifyBiometric } from '../../lib/biometrics';
import { useAppStore } from '../../store/useAppStore';
import { disconnectPusher } from '../../lib/pusher';
import Spinner from './Spinner';

interface Props {
  expectedPin: string;
  biometricEnabled?: boolean;
  biometricCredId?: string;
  onUnlock: () => void;
}

export default function AppLockScreen({
  expectedPin,
  biometricEnabled = false,
  biometricCredId = '',
  onUnlock,
}: Props) {
  const clearAuth = useAppStore((s) => s.clearAuth);
  const [pin, setPin] = useState('');
  const [scanning, setScanning] = useState(false);
  const [bioError, setBioError] = useState<string | null>(null);
  const [showKeypad, setShowKeypad] = useState(() => !(biometricEnabled && biometricCredId));
  const autoPromptedRef = useRef(false);

  const hasBio = Boolean(biometricEnabled && biometricCredId);
  const bioLabel = getBiometricLabel();

  async function triggerBiometric() {
    if (!hasBio || scanning) return;
    setScanning(true);
    setBioError(null);
    const res = await verifyBiometric(biometricCredId);
    setScanning(false);
    if (res.ok) {
      onUnlock();
    } else {
      setBioError(res.reason || 'Could not verify biometric scan.');
      if (expectedPin) setShowKeypad(true);
    }
  }

  useEffect(() => {
    if (!hasBio || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    const t = setTimeout(() => {
      triggerBiometric();
    }, 320);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasBio]);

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

  function handleSignOutFallback() {
    disconnectPusher();
    clearAuth();
    toast.success('Signed out');
  }

  return (
    <div className="keep-dark fixed inset-0 z-[500] bg-black flex flex-col items-center justify-center p-6 text-white overflow-y-auto">
      <img src="/icons/icon-192.png" alt="NIRO" className="w-16 h-16 rounded-2xl mb-4 shadow-glow" />
      <div className="flex items-center gap-1.5 text-sm font-semibold text-white/85 mb-5">
        <Lock size={15} className="text-brand-400" />
        {hasBio && !showKeypad ? `Unlock with ${bioLabel}` : 'Enter NIRO PIN'}
      </div>

      {/* Biometric scanner hero button */}
      {hasBio && (
        <div className="flex flex-col items-center mb-6 w-full max-w-[260px]">
          <button
            type="button"
            onClick={triggerBiometric}
            disabled={scanning}
            className="w-full py-4 px-5 rounded-3xl bg-gradient-to-br from-brand-500/20 to-violet-600/20 border border-brand-400/35 hover:border-brand-300/60 active:scale-[0.98] transition-all flex flex-col items-center gap-2.5 disabled:opacity-70"
          >
            <div className="flex items-center gap-3 text-brand-300">
              {scanning ? (
                <Spinner size={28} className="text-brand-300" />
              ) : (
                <>
                  <Fingerprint size={28} />
                  <ScanFace size={28} />
                </>
              )}
            </div>
            <span className="text-xs font-semibold text-white">
              {scanning ? 'Waiting for biometric scan…' : `Tap to use ${bioLabel}`}
            </span>
          </button>
          {bioError && (
            <p className="text-[11px] text-amber-300/90 text-center mt-2">{bioError}</p>
          )}
          {expectedPin && (
            <button
              type="button"
              onClick={() => setShowKeypad((v) => !v)}
              className="mt-3 text-xs text-white/55 hover:text-white underline underline-offset-2"
            >
              {showKeypad ? 'Hide PIN keypad' : 'Use 4-digit PIN instead'}
            </button>
          )}
        </div>
      )}

      {/* 4-digit PIN keypad */}
      {expectedPin && showKeypad && (
        <>
          <div className="flex gap-3.5 mb-6">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={`w-3.5 h-3.5 rounded-full transition-all border ${
                  pin.length > i ? 'bg-brand-500 border-brand-400 scale-110' : 'border-white/25'
                }`}
              />
            ))}
          </div>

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
              aria-label="Delete digit"
            >
              <Delete size={20} />
            </button>
          </div>
        </>
      )}

      {/* Emergency recovery if biometrics-only fails on a new/broken sensor */}
      {hasBio && !expectedPin && (
        <button
          type="button"
          onClick={handleSignOutFallback}
          className="mt-6 flex items-center gap-1.5 text-xs text-white/40 hover:text-red-400 transition-colors"
        >
          <LogOut size={13} /> Sign out instead
        </button>
      )}
    </div>
  );
}
