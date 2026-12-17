// Removes tracking pixels from an email's HTML before it is shown: tiny or hidden images whose
// only job is to tell the sender when/where you opened the mail. Real images are left alone.
// Detected by what they ARE (1x1, hidden, open-tracking URL), not by a list of companies.
const TRACK_URL = /(\/(open|opens|track|tracking|trk|pixel|beacon|wf\/open|o\.gif|e\.gif|t\.gif|openlog|mo|imp)(\/|\.|\?|$))|[?&](open|track|tracking)=|\/o\/[a-z0-9_-]{20,}/i;

const tiny = (v) => v !== null && v !== '' && Number.parseFloat(v) <= 2;

function isTracker(img) {
  const src = img.getAttribute('src') || '';
  if (!src || src.startsWith('data:')) return false;
  const style = (img.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
  const w = img.getAttribute('width');
  const h = img.getAttribute('height');
  const sizedTiny = (tiny(w) && tiny(h)) || /(^|;)width:[0-2](px)?(;|$)/.test(style) && /(^|;)height:[0-2](px)?(;|$)/.test(style);
  const hidden = /display:none|visibility:hidden|opacity:0(;|$)|max-height:0/.test(style);
  return sizedTiny || hidden || (TRACK_URL.test(src) && (tiny(w) || tiny(h) || !img.getAttribute('alt')));
}

// Returns { html, blocked } where blocked is the number of tracking images removed.
export function stripTrackers(html) {
  if (!html || !/<img/i.test(html)) return { html, blocked: 0 };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let blocked = 0;
  for (const img of [...doc.querySelectorAll('img')]) {
    if (isTracker(img)) { img.remove(); blocked++; }
  }
  return { html: blocked ? doc.body.innerHTML : html, blocked };
}
