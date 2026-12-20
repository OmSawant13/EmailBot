// Time presets for snooze and send-later, in the user's own time zone.
const at = (d, h, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const nextWeekday = (from, weekday) => addDays(from, ((weekday - from.getDay() + 7) % 7) || 7); // 0 = Sun

export function snoozePresets(now = new Date()) {
  const list = [];
  const later = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  if (later.getHours() < 21 && later.getDate() === now.getDate()) list.push({ label: 'Later today', time: later });
  list.push({ label: 'Tomorrow', time: at(addDays(now, 1), 9) });
  if (now.getDay() !== 6 && now.getDay() !== 0) list.push({ label: 'This weekend', time: at(nextWeekday(now, 6), 9) });
  list.push({ label: 'Next week', time: at(nextWeekday(now, 1), 9) });
  return list;
}

export function sendLaterPresets(now = new Date()) {
  const list = [{ label: 'Tomorrow morning', time: at(addDays(now, 1), 8) }, { label: 'Tomorrow afternoon', time: at(addDays(now, 1), 14) }];
  list.push({ label: 'Monday morning', time: at(nextWeekday(now, 1), 8) });
  return list;
}

export const formatWhen = (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function ago(t) {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

// Value for <input type="datetime-local"> (local time, no seconds).
export function toLocalInput(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
