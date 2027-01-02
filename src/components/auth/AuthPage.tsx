import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, EyeOff, MessageCircle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi, getErrorMessage } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import type { AuthUser } from '../../types';

type Mode = 'login' | 'signup' | 'forgot';

export default function AuthPage({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const setAuth = useAppStore((s) => s.setAuth);

  const [form, setForm] = useState({ name: '', email: '', password: '' });

  const update = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await authApi.login({ email: form.email, password: form.password });
        const { user, token } = res.data;
        setAuth(user as AuthUser, token);
        toast.success(`Welcome back, ${user.name}!`);
      } else if (mode === 'signup') {
        if (!form.name.trim()) return toast.error('Name is required');
        if (form.password.length < 8) return toast.error('Password must be at least 8 characters');
        const res = await authApi.signup({ name: form.name, email: form.email, password: form.password });
        const { user, token } = res.data;
        setAuth(user as AuthUser, token);
        toast.success(`Account created! Your ID: ${user.userId}`);
      } else {
        await authApi.forgotPassword(form.email);
        toast.success('Password reset email sent!');
        setMode('login');
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Something went wrong'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden bg-black">
      {/* Orb decorations */}
      <div className="orb w-96 h-96 -top-32 -right-32" style={{ background: 'radial-gradient(circle, rgba(99,102,241,0.4), transparent)', animation: 'orbFloat 8s ease-in-out infinite' }} />
      <div className="orb w-80 h-80 -bottom-24 -left-24" style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.35), transparent)', animation: 'orbFloat 10s ease-in-out infinite reverse' }} />
      <div className="orb w-48 h-48 top-1/2 left-1/3" style={{ background: 'radial-gradient(circle, rgba(236,72,153,0.2), transparent)', animation: 'orbFloat 12s ease-in-out infinite' }} />

      <motion.div
        className="relative w-full max-w-md"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
      >
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-4 glow-brand"
            style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', boxShadow: '0 0 32px rgba(99,102,241,0.4)' }}>
            <MessageCircle size={32} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gradient">Naanga Naalu Peru</h1>
          <p className="text-sm text-white/40 mt-1">Private messaging for your inner circle</p>
        </div>

        {/* Card */}
        <div className="card p-8">
          {/* Tab switcher */}
          {mode !== 'forgot' && (
            <div className="flex p-1 rounded-xl mb-6" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(99,102,241,0.15)' }}>
              {(['login', 'signup'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`flex-1 py-2 px-4 rounded-lg text-sm font-semibold transition-all duration-200 ${
                    mode === m
                      ? 'text-white'
                      : 'text-white/40 hover:text-white/70'
                  }`}
                  style={mode === m ? {
                    background: 'linear-gradient(135deg,rgba(99,102,241,0.35),rgba(139,92,246,0.25))',
                    border: '1px solid rgba(99,102,241,0.3)',
                    boxShadow: '0 0 16px rgba(99,102,241,0.15)',
                  } : {}}
                >
                  {m === 'login' ? 'Sign In' : 'Sign Up'}
                </button>
              ))}
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.form
              key={mode}
              onSubmit={handleSubmit}
              className="space-y-4"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              {mode === 'forgot' && (
                <div className="mb-2">
                  <h2 className="text-lg font-semibold text-white/90">Reset Password</h2>
                  <p className="text-sm text-white/50 mt-1">We'll send a reset link to your email.</p>
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label className="block text-sm font-medium text-white/60 mb-1.5">Full Name</label>
                  <input type="text" className="input" placeholder="Your full name"
                    value={form.name} onChange={update('name')} required autoComplete="name" />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-white/60 mb-1.5">Email</label>
                <input type="email" className="input" placeholder="you@example.com"
                  value={form.email} onChange={update('email')} required autoComplete="email" />
              </div>

              {mode !== 'forgot' && (
                <div>
                  <label className="block text-sm font-medium text-white/60 mb-1.5">Password</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      className="input pr-11"
                      placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
                      value={form.password} onChange={update('password')} required
                      minLength={mode === 'signup' ? 8 : undefined}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    />
                    <button type="button" onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white/70 transition-colors">
                      {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {mode === 'login' && (
                    <button type="button" onClick={() => setMode('forgot')}
                      className="mt-1.5 text-xs text-brand-400 hover:text-brand-300 font-medium transition-colors">
                      Forgot password?
                    </button>
                  )}
                </div>
              )}

              <button type="submit" disabled={loading} className="btn-primary w-full mt-2 flex items-center justify-center gap-2">
                {loading ? <Loader2 size={18} className="animate-spin" /> : null}
                {mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'}
              </button>

              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="w-full text-sm text-surface-500 hover:text-surface-700 dark:hover:text-surface-300 text-center"
                >
                  Back to sign in
                </button>
              )}
            </motion.form>
          </AnimatePresence>
        </div>

        <div className="text-center mt-6 space-y-2">
          <p className="text-xs text-white/30">
            Your conversations are private and end-to-end secured.
          </p>
          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-xs text-white/40 hover:text-white/80 underline underline-offset-4 transition-colors"
            >
              Admin Login
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
