import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, EyeOff, MessageCircle, Loader2, CheckCircle2, XCircle, AtSign, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi, getErrorMessage } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import type { AuthUser } from '../../types';

type Mode = 'login' | 'signup' | 'forgot' | 'reset';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export default function AuthPage({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const setAuth = useAppStore((s) => s.setAuth);

  const [form, setForm] = useState({
    name: '',
    username: '',
    identifier: '',
    email: '',
    password: '',
    code: '',
    newPassword: '',
  });

  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [usernameErr, setUsernameErr] = useState<string>('');
  const [googleClientId, setGoogleClientId] = useState<string>('');
  const [resetHint, setResetHint] = useState<string>('');
  const googleBtnRef = useRef<HTMLDivElement>(null);

  const update = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // Load auth config (Google Client ID)
  useEffect(() => {
    authApi.config()
      .then((r) => setGoogleClientId(r.data?.googleClientId || ''))
      .catch(() => {});
  }, []);

  // Initialize official Google Sign-In button when configured
  useEffect(() => {
    if (!googleClientId || (mode !== 'login' && mode !== 'signup')) return;
    let cancelled = false;

    const mount = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async ({ credential }) => {
          setLoading(true);
          try {
            const res = await authApi.google(credential);
            const { user, token, isNewUser } = res.data;
            setAuth(user as AuthUser, token);
            toast.success(isNewUser ? `Welcome! Your username: @${user.userId}` : `Welcome back, ${user.name}!`);
          } catch (err) {
            toast.error(getErrorMessage(err, 'Google sign-in failed'));
          } finally {
            setLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: googleBtnRef.current.offsetWidth || 300,
        text: mode === 'signup' ? 'signup_with' : 'continue_with',
      });
    };

    if (window.google?.accounts?.id) {
      mount();
    } else {
      const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
      if (!existing) {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = mount;
        document.head.appendChild(script);
      } else {
        existing.addEventListener('load', mount);
      }
    }

    return () => { cancelled = true; };
  }, [googleClientId, mode, setAuth]);

  // Live username availability check on signup
  useEffect(() => {
    if (mode !== 'signup') return;
    const raw = form.username.trim().replace(/^@+/, '').toLowerCase();
    if (!raw) {
      setUsernameStatus('idle');
      setUsernameErr('');
      return;
    }
    setUsernameStatus('checking');
    const t = setTimeout(async () => {
      try {
        const r = await authApi.checkUsername(raw);
        if (r.data.available) {
          setUsernameStatus('available');
          setUsernameErr('');
        } else {
          setUsernameStatus('taken');
          setUsernameErr(r.data.error || 'Unavailable');
        }
      } catch {
        setUsernameStatus('idle');
      }
    }, 350);
    return () => clearTimeout(t);
  }, [form.username, mode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await authApi.login({
          identifier: form.identifier.trim(),
          password: form.password,
        });
        const { user, token } = res.data;
        setAuth(user as AuthUser, token);
        toast.success(`Welcome back, @${user.userId}!`);
      } else if (mode === 'signup') {
        const cleanUser = form.username.trim().replace(/^@+/, '').toLowerCase();
        if (!form.name.trim()) return toast.error('Full name is required');
        if (usernameStatus === 'taken') return toast.error(usernameErr || 'Pick a different username');
        if (form.password.length < 8) return toast.error('Password must be at least 8 characters');
        const res = await authApi.signup({
          name: form.name.trim(),
          username: cleanUser,
          email: form.email.trim(),
          password: form.password,
        });
        const { user, token } = res.data;
        setAuth(user as AuthUser, token);
        toast.success(`Account created! Your username: @${user.userId}`);
      } else if (mode === 'forgot') {
        const r = await authApi.forgotPassword(form.identifier.trim());
        setResetHint(r.data?.message || 'Enter your 6-digit reset code below.');
        toast.success(r.data?.emailSent ? 'Reset code sent to your email!' : 'Reset code generated');
        setMode('reset');
      } else if (mode === 'reset') {
        if (form.newPassword.length < 8) return toast.error('Password must be at least 8 characters');
        const r = await authApi.resetPassword({
          identifier: form.identifier.trim(),
          code: form.code.trim(),
          newPassword: form.newPassword,
        });
        toast.success(r.data?.message || 'Password updated! Sign in now.');
        setForm((f) => ({ ...f, password: '', code: '', newPassword: '' }));
        setResetHint('');
        setMode('login');
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Something went wrong'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-y-auto bg-black">
      <motion.div
        className="relative w-full max-w-md my-auto py-4"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
      >
        {/* Logo */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl mb-3 bg-gradient-to-br from-brand-500 to-violet-600 shadow-glow-sm">
            <MessageCircle size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gradient">Naanga Naalu Peru</h1>
          <p className="text-sm text-white/45 mt-1">Private messaging, voice & video calls</p>
        </div>

        {/* Card */}
        <div className="card p-6 sm:p-7">
          {(mode === 'login' || mode === 'signup') && (
            <div className="flex p-1 rounded-xl mb-5 bg-white/[0.04] border border-white/[0.08]">
              {(['login', 'signup'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`flex-1 py-2 px-4 rounded-lg text-sm font-semibold transition-colors ${
                    mode === m ? 'bg-brand-600 text-white' : 'text-white/45 hover:text-white/80'
                  }`}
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
              className="space-y-3.5"
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              transition={{ duration: 0.15 }}
            >
              {mode === 'forgot' && (
                <div className="mb-1">
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <KeyRound size={18} className="text-brand-400" /> Forgot Password
                  </h2>
                  <p className="text-xs text-white/50 mt-1">Enter your username or email to get a 6-digit reset code.</p>
                </div>
              )}

              {mode === 'reset' && (
                <div className="mb-1">
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <KeyRound size={18} className="text-emerald-400" /> Reset Password
                  </h2>
                  {resetHint && (
                    <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5 mt-2">
                      {resetHint}
                    </p>
                  )}
                </div>
              )}

              {mode === 'signup' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-white/60 mb-1">Full Name</label>
                    <input type="text" className="input" placeholder="Your full name"
                      value={form.name} onChange={update('name')} required autoComplete="name" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-white/60 mb-1">Unique Username</label>
                    <div className="relative">
                      <AtSign size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" />
                      <input
                        type="text"
                        className="input pl-9 pr-9 lowercase"
                        placeholder="your_username"
                        value={form.username}
                        onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.replace(/\s/g, '') }))}
                        required
                        minLength={3}
                        maxLength={24}
                        autoComplete="username"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        {usernameStatus === 'checking' && <Loader2 size={15} className="animate-spin text-white/40" />}
                        {usernameStatus === 'available' && <CheckCircle2 size={16} className="text-emerald-400" />}
                        {usernameStatus === 'taken' && <XCircle size={16} className="text-red-400" />}
                      </div>
                    </div>
                    {usernameStatus === 'available' && (
                      <p className="text-[11px] text-emerald-400 mt-1">Available! No one else can take this username.</p>
                    )}
                    {usernameStatus === 'taken' && (
                      <p className="text-[11px] text-red-400 mt-1">{usernameErr}</p>
                    )}
                  </div>
                </>
              )}

              {(mode === 'login' || mode === 'forgot' || mode === 'reset') && (
                <div>
                  <label className="block text-xs font-medium text-white/60 mb-1">Username or Email</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="username or you@example.com"
                    value={form.identifier}
                    onChange={update('identifier')}
                    required
                    autoComplete="username"
                  />
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-white/60 mb-1">Email</label>
                  <input type="email" className="input" placeholder="you@example.com"
                    value={form.email} onChange={update('email')} required autoComplete="email" />
                </div>
              )}

              {mode === 'reset' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-white/60 mb-1">6-Digit Reset Code</label>
                    <input
                      type="text"
                      className="input font-mono tracking-widest text-center"
                      placeholder="123456"
                      maxLength={6}
                      value={form.code}
                      onChange={update('code')}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-white/60 mb-1">New Password</label>
                    <input
                      type={showPass ? 'text' : 'password'}
                      className="input"
                      placeholder="At least 8 characters"
                      minLength={8}
                      value={form.newPassword}
                      onChange={update('newPassword')}
                      required
                      autoComplete="new-password"
                    />
                  </div>
                </>
              )}

              {(mode === 'login' || mode === 'signup') && (
                <div>
                  <label className="block text-xs font-medium text-white/60 mb-1">Password</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      className="input pr-11"
                      placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
                      value={form.password}
                      onChange={update('password')}
                      required
                      minLength={mode === 'signup' ? 8 : undefined}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white/75"
                    >
                      {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {mode === 'login' && (
                    <div className="flex items-center justify-between mt-1.5">
                      <button
                        type="button"
                        onClick={() => setMode('reset')}
                        className="text-xs text-white/45 hover:text-white/80"
                      >
                        Have a reset code?
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('forgot')}
                        className="text-xs text-brand-400 hover:text-brand-300 font-medium"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || (mode === 'signup' && usernameStatus === 'taken')}
                className="btn-primary w-full mt-2 flex items-center justify-center gap-2"
              >
                {loading && <Loader2 size={17} className="animate-spin" />}
                {mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : mode === 'forgot'
                  ? 'Get Reset Code'
                  : 'Reset Password'}
              </button>

              {(mode === 'login' || mode === 'signup') && (
                <>
                  <div className="flex items-center gap-3 my-3">
                    <div className="h-px flex-1 bg-white/10" />
                    <span className="text-[11px] text-white/35 uppercase tracking-wider">or</span>
                    <div className="h-px flex-1 bg-white/10" />
                  </div>
                  {googleClientId ? (
                    <div ref={googleBtnRef} className="flex justify-center min-h-[42px]" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => toast('Add GOOGLE_CLIENT_ID in Vercel env vars to activate Google Sign-In', { icon: '🔑' })}
                      className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.10] border border-white/15 text-white/85 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                      </svg>
                      Continue with Google
                    </button>
                  )}
                </>
              )}

              {(mode === 'forgot' || mode === 'reset') && (
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="w-full text-xs text-white/50 hover:text-white text-center pt-1"
                >
                  Back to sign in
                </button>
              )}
            </motion.form>
          </AnimatePresence>
        </div>

        <div className="text-center mt-5 space-y-2">
          <p className="text-xs text-white/30">Private & encrypted for your circle.</p>
          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-xs text-white/45 hover:text-white underline underline-offset-4 transition-colors"
            >
              Admin Login
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
