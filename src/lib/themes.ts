export interface ChatAccentPreset {
  id: string;
  label: string;
  from: string;
  to: string;
  solid: string;
}

export const CHAT_ACCENTS: ChatAccentPreset[] = [
  { id: 'niro', label: 'NIRO Neon', from: '#06b6d4', to: '#7c3aed', solid: '#6366f1' },
  { id: 'indigo', label: 'Indigo', from: '#6366f1', to: '#8b5cf6', solid: '#6366f1' },
  { id: 'emerald', label: 'Emerald', from: '#10b981', to: '#0d9488', solid: '#059669' },
  { id: 'rose', label: 'Rose Glow', from: '#f43f5e', to: '#a855f7', solid: '#e11d48' },
  { id: 'amber', label: 'Sunset', from: '#f59e0b', to: '#ea580c', solid: '#d97706' },
  { id: 'mono', label: 'Monochrome', from: '#3f3f46', to: '#18181b', solid: '#52525b' },
];

export interface ChatWallpaperPreset {
  id: string;
  label: string;
  cssDark: string;
  cssLight: string;
}

export const CHAT_WALLPAPERS: ChatWallpaperPreset[] = [
  {
    id: 'aurora',
    label: 'Liquid Glass',
    cssDark: 'radial-gradient(ellipse 75% 55% at 15% 10%, rgba(56,189,248,0.16), transparent 60%), radial-gradient(ellipse 65% 55% at 88% 85%, rgba(167,139,250,0.20), transparent 60%), radial-gradient(ellipse 50% 40% at 60% 25%, rgba(244,114,182,0.10), transparent 60%), rgba(5,5,10,0.72)',
    cssLight: 'radial-gradient(ellipse 78% 60% at 12% 8%, rgba(186,230,253,0.65), transparent 62%), radial-gradient(ellipse 72% 58% at 90% 90%, rgba(221,214,254,0.72), transparent 64%), radial-gradient(ellipse 55% 45% at 65% 28%, rgba(251,207,232,0.42), transparent 62%), rgba(240,242,255,0.48)',
  },
  {
    id: 'solid',
    label: 'Pure',
    cssDark: '#000000',
    cssLight: 'rgba(244,246,255,0.78)',
  },
  {
    id: 'grid',
    label: 'Grid',
    cssDark: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), #05050a',
    cssLight: 'radial-gradient(rgba(99,102,241,0.14) 1px, transparent 1px), rgba(240,242,255,0.62)',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    cssDark: 'radial-gradient(ellipse 65% 45% at 80% 10%, rgba(244,63,94,0.16), transparent 60%), radial-gradient(ellipse 60% 45% at 20% 90%, rgba(245,158,11,0.14), transparent 60%), #050507',
    cssLight: 'radial-gradient(ellipse 65% 45% at 80% 10%, rgba(244,114,182,0.22), transparent 60%), radial-gradient(ellipse 60% 45% at 20% 90%, rgba(253,186,116,0.24), transparent 60%), rgba(255,247,252,0.68)',
  },
  {
    id: 'emerald',
    label: 'Forest',
    cssDark: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(16,185,129,0.15), transparent 60%), #020605',
    cssLight: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(110,231,183,0.28), transparent 60%), rgba(240,253,248,0.68)',
  },
];

export function applyChatTheme(accentId: string, wallpaperId: string, theme: 'light' | 'dark') {
  const accent = CHAT_ACCENTS.find((a) => a.id === accentId) || CHAT_ACCENTS[0];
  const wp = CHAT_WALLPAPERS.find((w) => w.id === wallpaperId) || CHAT_WALLPAPERS[0];
  const root = document.documentElement;
  root.style.setProperty('--niro-accent-from', accent.from);
  root.style.setProperty('--niro-accent-to', accent.to);
  root.style.setProperty('--niro-accent-solid', accent.solid);
  root.style.setProperty('--niro-chat-bg', theme === 'dark' ? wp.cssDark : wp.cssLight);
  root.style.setProperty('--niro-chat-bg-size', wp.id === 'grid' ? '22px 22px' : 'cover');
}
