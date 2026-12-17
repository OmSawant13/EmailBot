// Small visual helpers shared by the mail views.

// Stable color per sender, so the same person always gets the same avatar.
const AVATAR_TONES = Array.from({ length: 7 }, (_, i) => `tint-${i}`); // muted tints, see index.css

function hash(s = '') {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export const avatarTone = (key) => AVATAR_TONES[hash(key) % AVATAR_TONES.length];

export function initials(name = '', email = '') {
  const clean = (name || email.split('@')[0] || '?').replace(/["'()[\]]/g, '').trim();
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2 && /^[a-z]/i.test(parts[1])) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] || '?').slice(0, 1).toUpperCase();
}
