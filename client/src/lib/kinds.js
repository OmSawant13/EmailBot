// What a mail wants from the reader (set by the sorter, universal for any kind of inbox).
// The badge text is the mail's own label from the AI ("Exam", "Invoice", "Hearing"...); the
// icon comes from the action.
import { CalendarClock, ListTodo, CreditCard, Reply, Activity, FileText, Tag } from 'lucide-react';

export const ACTS = {
  attend: { label: 'Attend', Icon: CalendarClock },
  do: { label: 'To do', Icon: ListTodo },
  pay: { label: 'Pay', Icon: CreditCard },
  reply: { label: 'Reply', Icon: Reply },
  track: { label: 'Update', Icon: Activity },
  read: { label: 'Info', Icon: FileText },
  offer: { label: 'Offer', Icon: Tag },
};

// Actions worth a badge in lists (info and offers are obvious from the section).
export const BADGE_ACTS = new Set(['attend', 'do', 'pay', 'reply', 'track']);

// "Add to Google Calendar" link (no API, opens Calendar's own create page).
export function calendarLink({ title, due, time, place, link }) {
  if (!due) return null;
  const day = due.replace(/-/g, '');
  let dates;
  if (time) {
    const [h, m] = time.split(':').map(Number);
    const start = `${day}T${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
    const endH = Math.min(23, h + 1);
    dates = `${start}/${day}T${String(endH).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
  } else {
    const [y, mo, d] = due.split('-').map(Number);
    const next = new Date(y, mo - 1, d + 1);
    dates = `${day}/${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
  }
  const q = new URLSearchParams({ action: 'TEMPLATE', text: title || 'Event', dates });
  if (place) q.set('location', place);
  if (link) q.set('details', link);
  return `https://calendar.google.com/calendar/render?${q}`;
}

// True when a mail has something to act on (link, date, time or place).
export function hasSmartActions(t) {
  return Boolean(t?.links?.meet || t?.links?.form || t?.links?.register || t?.due || t?.facts?.time || t?.facts?.place);
}
