// Gmail-style keyboard shortcuts: the key listener (ignores typing in fields) and the key list.
// The handler map lives in App.
import { useEffect, useRef } from 'react';

export const SHORTCUT_GROUPS = [
  {
    title: 'Navigate',
    keys: [['j / k', 'Next / previous conversation'], ['o or Enter', 'Open conversation'], ['u or Esc', 'Back to list'],
      ['g then h', 'Go to Today'], ['g then i', 'Go to Inbox'], ['g then s', 'Go to Starred'], ['g then t', 'Go to Sent'], ['g then d', 'Go to Drafts'],
      ['/', 'Search'], ['⌘ + K', 'Command palette'], ['?', 'Show shortcuts']],
  },
  {
    title: 'Act',
    keys: [['c', 'Compose'], ['e', 'Archive'], ['#', 'Delete'], ['!', 'Report spam'], ['s', 'Star / unstar'], ['x', 'Select conversation'],
      ['Shift + i', 'Mark as read'], ['Shift + u', 'Mark as unread'], ['r', 'Reply'], ['a', 'Reply all'], ['f', 'Forward'], ['⌘ + Enter', 'Send']],
  },
];

const typing = (el) => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

// onKey(key, event) gets "j", "#", "I" (shift+i), "g h" (sequence)…; return true if handled.
export function useShortcuts(onKey) {
  const ref = useRef(onKey);
  useEffect(() => { ref.current = onKey; });
  useEffect(() => {
    let pendingG = 0;
    const listener = (e) => {
      // ⌘K / Ctrl+K works everywhere, even while typing.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (ref.current('palette', e)) e.preventDefault();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      let key = e.key;
      if (pendingG && Date.now() - pendingG < 1200) {
        pendingG = 0;
        key = `g ${key.toLowerCase()}`;
      } else if (key === 'g') {
        pendingG = Date.now();
        return;
      }
      if (ref.current(key, e)) e.preventDefault();
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
