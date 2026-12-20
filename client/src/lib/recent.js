// Recent searches and Ask questions, remembered in this browser only (a convenience).
const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } };
const write = (key, list) => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* private mode */ } };

export function remember(kind, text) {
  const key = `emailbot-recent-${kind}`;
  const t = String(text || '').trim();
  if (!t) return;
  write(key, [t, ...read(key).filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8));
}
export const recent = (kind) => read(`emailbot-recent-${kind}`);
export const forget = (kind) => write(`emailbot-recent-${kind}`, []);
