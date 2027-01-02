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
    id: 'solid',
    label: 'Pure Black',
    cssDark: '#000000',
    cssLight: '#f4f6fb',
  },
  {
    id: 'grid',
    label: 'Grid',
    cssDark: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), #000000',
    cssLight: 'radial-gradient(rgba(15,23,42,0.08) 1px, transparent 1px), #f8fafc',
  },
  {
    id: 'aurora',
    label: 'Aurora',
    cssDark: 'radial-gradient(ellipse 70% 50% at 15% 15%, rgba(6,182,212,0.16), transparent 60%), radial-gradient(ellipse 60% 50% at 85% 85%, rgba(124,58,237,0.18), transparent 60%), #000000',
    cssLight: 'radial-gradient(ellipse 70% 50% at 15% 15%, rgba(6,182,212,0.14), transparent 60%), radial-gradient(ellipse 60% 50% at 85% 85%, rgba(124,58,237,0.14), transparent 60%), #f8fafc',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    cssDark: 'radial-gradient(ellipse 65% 45% at 80% 10%, rgba(244,63,94,0.16), transparent 60%), radial-gradient(ellipse 60% 45% at 20% 90%, rgba(245,158,11,0.14), transparent 60%), #050507',
    cssLight: 'radial-gradient(ellipse 65% 45% at 80% 10%, rgba(244,63,94,0.10), transparent 60%), radial-gradient(ellipse 60% 45% at 20% 90%, rgba(245,158,11,0.12), transparent 60%), #fffbeb',
  },
  {
    id: 'emerald',
    label: 'Forest',
    cssDark: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(16,185,129,0.15), transparent 60%), #020605',
    cssLight: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(16,185,129,0.10), transparent 60%), #f0fdf4',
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
