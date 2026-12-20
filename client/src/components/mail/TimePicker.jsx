import { useEffect, useRef, useState } from 'react';
import { formatWhen, toLocalInput } from '../../lib/time';

// Small popover: quick presets + a custom date/time. Used for snooze and send later.
export default function TimePicker({ title, presets, onPick, onClose, align = 'right', place = 'top-10' }) {
  const ref = useRef(null);
  const [openedAt] = useState(() => Date.now()); // the server re-checks the time is in the future
  const [custom, setCustom] = useState(() => toLocalInput(new Date(openedAt + 2 * 60 * 60 * 1000)));
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  const customTime = new Date(custom);
  const customOk = !Number.isNaN(customTime.getTime()) && customTime.getTime() > openedAt + 60000;
  return (
    <div ref={ref} className={`absolute z-50 ${place} ${align === 'right' ? 'right-0' : 'left-0'} w-72 p-1.5 rounded-xl bg-surface border border-line shadow-pop animate-[pop_.12s_ease-out]`}>
      <p className="px-2.5 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{title}</p>
      {presets.map((p) => (
        <button key={p.label} onClick={() => onPick(p.time.getTime())}
          className="w-full flex items-center justify-between gap-3 h-9 px-2.5 rounded-lg text-sm text-ink-2 hover:bg-raised hover:text-ink">
          <span>{p.label}</span>
          <span className="text-xs text-ink-3">{formatWhen(p.time)}</span>
        </button>
      ))}
      <div className="mt-1.5 pt-2 border-t border-line px-2.5 pb-1.5 flex items-center gap-2">
        <input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)}
          className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-sunken text-xs text-ink focus:outline-none" />
        <button disabled={!customOk} onClick={() => onPick(customTime.getTime())}
          className="h-8 px-3 rounded-lg bg-brand text-on-brand text-xs font-semibold disabled:opacity-40">Set</button>
      </div>
    </div>
  );
}
