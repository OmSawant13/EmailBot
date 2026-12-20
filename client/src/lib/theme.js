// Light / dark / system theme, saved per browser. index.html applies it before first paint.
import { useEffect, useState } from 'react';

const KEY = 'emailbot-theme-v2'; // v2: default changed to light (user preference)
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

function apply(theme) {
  const dark = theme === 'dark' || (theme === 'system' && media().matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function useTheme(initial) {
  const [theme, setTheme] = useState(() => {
    if (initial) return initial;
    try { return localStorage.getItem(KEY) || 'light'; } catch { return 'light'; }
  });
  useEffect(() => {
    apply(theme);
    try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
    if (theme !== 'system') return undefined;
    const m = media();
    const onChange = () => apply('system');
    m.addEventListener('change', onChange);
    return () => m.removeEventListener('change', onChange);
  }, [theme]);
  return [theme, setTheme];
}

// Accent color (one Radix accent over a shared neutral base), saved per browser.
export const PALETTES = [
  { id: 'emailbot', name: 'EmailBot', swatch: ['#ee8a30', '#ee8a30', '#ee8a30'] },
  { id: 'notion', name: 'Notion', swatch: ['#37352f', '#37352f', '#37352f'] },
  { id: 'clay', name: 'Clay', swatch: ['#c15f3c', '#c15f3c', '#c15f3c'] },
  { id: 'forest', name: 'Forest', swatch: ['#2f7d5b', '#2f7d5b', '#2f7d5b'] },
  { id: 'plum', name: 'Plum', swatch: ['#8a4d8e', '#8a4d8e', '#8a4d8e'] },
];
const PKEY = 'emailbot-palette-v2'; // v2: new EmailBot theme is the default for everyone
export const DEFAULT_PALETTE = 'emailbot';

export function usePalette(initial) {
  const [palette, setPalette] = useState(() => {
    if (PALETTES.some((p) => p.id === initial)) return initial; // ignore unknown/old names (e.g. from an old link)
    try {
      const saved = localStorage.getItem(PKEY);
      return PALETTES.some((p) => p.id === saved) ? saved : DEFAULT_PALETTE;
    } catch { return DEFAULT_PALETTE; }
  });
  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    try { localStorage.setItem(PKEY, palette); } catch { /* private mode */ }
  }, [palette]);
  return [palette, setPalette];
}
