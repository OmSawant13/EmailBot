import { useEffect, useState } from 'react';
import { CalendarClock, X } from 'lucide-react';
import { listScheduled, cancelScheduled } from '../../api';
import { formatWhen } from '../../lib/time';

// Mails waiting to be sent at a chosen time (they sit in Gmail Drafts until then).
export default function ScheduledView({ notify, onChanged }) {
  const [items, setItems] = useState(null);
  const load = () => listScheduled().then((r) => setItems(r.items)).catch((err) => notify({ message: err.message, error: true }));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cancel = async (s) => {
    setItems((list) => list.filter((x) => x.draftId !== s.draftId));
    await cancelScheduled(s.draftId).catch(() => {});
    notify({ message: 'Not sending it. It’s still in your Drafts.' });
    onChanged?.();
  };
  return (
    <div className="h-full overflow-y-auto custom-scrollbar">
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-8">
        <h1 className="font-display text-[26px] font-bold tracking-[-0.02em] text-ink">Scheduled</h1>
        <p className="mt-1 text-sm text-ink-3">Mail you chose to send later. It waits in Gmail Drafts and goes out at the time shown.</p>
        {!items && <div className="mt-6 h-16 rounded-2xl bg-sunken animate-pulse" />}
        {items?.length === 0 && (
          <div className="mt-10 text-center text-sm text-ink-3">
            <CalendarClock size={28} className="mx-auto mb-3 text-line-strong" />
            Nothing scheduled. Use the clock next to Send to pick a time.
          </div>
        )}
        {items?.length > 0 && (
          <ul className="mt-6 rounded-2xl border border-line bg-surface divide-y divide-line overflow-hidden">
            {items.map((s) => (
              <li key={s.draftId} className="flex items-center gap-4 px-4 py-3">
                <CalendarClock size={18} className="text-brand shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{s.subject || '(no subject)'}</p>
                  <p className="text-xs text-ink-3 truncate">to {s.to}</p>
                </div>
                <span className="text-xs font-medium text-ink-2 tabular-nums shrink-0">{formatWhen(s.sendAt)}</span>
                <button onClick={() => cancel(s)} title="Don’t send (keeps the draft)" className="p-2 rounded-lg text-ink-3 hover:bg-raised hover:text-ink">
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
