import { useState } from 'react';
import { Bell, X, Mail as MailIcon } from 'lucide-react';
import { createReminder } from '../../api';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function presets(now) {
  const at = (days, h, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d; };
  const inHour = new Date(now + 60 * 60 * 1000); inHour.setSeconds(0, 0);
  const list = [{ label: 'In 1 hour', d: inHour }];
  if (new Date(now).getHours() < 19) list.push({ label: 'This evening', d: at(0, 19) });
  list.push({ label: 'Tomorrow morning', d: at(1, 9) });
  const mon = new Date(now); mon.setDate(mon.getDate() + (((8 - mon.getDay()) % 7) || 7)); mon.setHours(9, 0, 0, 0);
  list.push({ label: 'Monday 9 AM', d: mon });
  return list;
}

// "Remind me": what, and exactly when. Optional email to yourself so it reaches your phone too.
export default function ReminderDialog({ initial = {}, onClose, onSaved, notify }) {
  const [now] = useState(() => Date.now());
  const start = (() => {
    if (initial.date) { const [y, m, d] = initial.date.split('-').map(Number); return new Date(y, m - 1, d, 9, 0); }
    const d = new Date(now + 60 * 60 * 1000); d.setMinutes(0, 0, 0); return d;
  })();
  const [text, setText] = useState(initial.text || '');
  const [date, setDate] = useState(ymd(start));
  const [time, setTime] = useState(hm(start));
  const [email, setEmail] = useState(false);
  const [busy, setBusy] = useState(false);

  const when = new Date(`${date}T${time}`);
  const past = !(when.getTime() > now);
  const save = async (e) => {
    e?.preventDefault();
    if (!text.trim() || past) return;
    setBusy(true);
    try {
      const r = await createReminder({ text: text.trim(), at: when.getTime(), threadId: initial.threadId || undefined, email });
      notify?.({ message: `Reminder set for ${when.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` });
      onSaved?.(r);
    } catch (err) {
      notify?.({ message: err.message, error: true });
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-[fade_.15s_ease-out]" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-surface border border-line rounded-3xl shadow-pop p-6 animate-[pop_.2s_ease-out]">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl bg-brand-soft flex items-center justify-center"><Bell size={19} className="text-brand" /></span>
          <h2 className="font-display text-xl font-bold text-ink">Remind me</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto p-2 rounded-lg text-ink-3 hover:bg-raised hover:text-ink"><X size={18} /></button>
        </div>
        {initial.subject && <p className="mt-3 text-xs text-ink-3 truncate">About: {initial.subject}</p>}
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="What should I remind you about?"
          className="mt-4 w-full h-12 px-4 rounded-2xl bg-sunken border border-line text-[15px] text-ink placeholder:text-ink-3 focus:outline-none focus:border-brand" />

        <div className="mt-4 flex flex-wrap gap-2">
          {presets(now).map(({ label, d }) => {
            const on = ymd(d) === date && hm(d) === time;
            return (
              <button key={label} type="button" onClick={() => { setDate(ymd(d)); setTime(hm(d)); }}
                className={`h-9 px-3.5 rounded-full text-[13px] font-medium border transition ${on ? 'bg-brand text-on-brand border-transparent' : 'border-line text-ink-2 hover:text-ink hover:bg-raised'}`}>
                {label}
              </button>
            );
          })}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <input type="date" value={date} min={ymd(new Date(now))} onChange={(e) => setDate(e.target.value)}
            className="h-11 px-3 rounded-xl bg-sunken border border-line text-sm text-ink focus:outline-none focus:border-brand" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
            className="h-11 px-3 rounded-xl bg-sunken border border-line text-sm text-ink focus:outline-none focus:border-brand" />
        </div>

        <label className="mt-4 flex items-start gap-3 cursor-pointer select-none">
          <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="mt-1 accent-[var(--brand)] w-4 h-4" />
          <span className="text-sm text-ink-2"><MailIcon size={14} className="inline -mt-0.5 mr-1" />Also email me at that time
            <span className="block text-xs text-ink-3">It arrives in your Gmail, so your phone buzzes even if EmailBot is closed.</span></span>
        </label>

        <p className={`mt-4 text-sm ${past ? 'text-warn' : 'text-ink-2'}`}>
          {past ? 'Pick a time in the future.' : <>I’ll remind you <span className="font-semibold text-ink">{when.toLocaleString([], { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>.</>}
        </p>
        <button disabled={busy || !text.trim() || past}
          className="mt-5 w-full h-12 rounded-full bg-brand text-on-brand font-semibold hover:bg-brand-hover transition disabled:opacity-50">
          {busy ? 'Saving…' : 'Set reminder'}
        </button>
      </form>
    </div>
  );
}
