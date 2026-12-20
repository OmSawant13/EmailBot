// Date helpers shared by the inbox views.
const DAY = 24 * 60 * 60 * 1000;

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

// Received time, Gmail-style: "4:32 PM" today, "12 Dec" this year, "12/12/25" older.
export function formatReceived(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (startOfDay(d) === startOfDay(now)) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  return d.toLocaleDateString();
}

export function formatFull(ts) {
  return new Date(ts).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

// Days from today to a YYYY-MM-DD date (negative = past). null if no date.
export function daysUntil(due) {
  if (!due) return null;
  const [y, m, d] = due.split('-').map(Number);
  return Math.round((new Date(y, m - 1, d).getTime() - startOfDay(Date.now())) / DAY);
}

// A task stops nagging after this: 2 weeks past its date, or 3 weeks old when it had no date.
// (Same limit as the Today list on the server.)
export const STALE_PAST_DUE_DAYS = 14;
export const STALE_NO_DUE_DAYS = 21;
export function actionExpired(t) {
  if (!t) return false;
  if (t.due) return daysUntil(t.due) < -STALE_PAST_DUE_DAYS;
  return Boolean(t.date) && Date.now() - t.date > STALE_NO_DUE_DAYS * DAY;
}

export function dueLabel(due) {
  const n = daysUntil(due);
  if (n === null) return null;
  if (n < -STALE_PAST_DUE_DAYS) return 'Past';
  if (n < 0) return n === -1 ? '1d overdue' : `${-n}d overdue`;
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  const [y, m, d] = due.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], n < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' });
}

export function dueTone(due) {
  const n = daysUntil(due);
  if (n === null || n < -STALE_PAST_DUE_DAYS) return 'bg-sunken text-ink-3';
  if (n < 0) return 'tone-urgent';
  if (n <= 2) return 'tone-urgent';
  if (n <= 7) return 'tone-soon';
  return 'bg-sunken text-ink-2';
}

export const isRecent = (ts, days) => Date.now() - ts < days * DAY;
