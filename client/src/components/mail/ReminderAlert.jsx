import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, Check, Clock, ArrowUpRight } from 'lucide-react';

const SNOOZES = [
  { label: '10 min', ms: 10 * 60 * 1000 },
  { label: '1 hour', ms: 60 * 60 * 1000 },
  { label: 'Tomorrow 9 AM', at: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime(); } },
];

// Fired reminders, right in front of you: they stay on screen until you tick them off or snooze them.
export default function ReminderAlert({ items, onDone, onSnooze, onOpen }) {
  const [snoozing, setSnoozing] = useState(null);
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[80] w-[min(560px,calc(100vw-24px))] space-y-2 pointer-events-none">
      <AnimatePresence>
        {items.map((r) => (
          <motion.div key={r.id} layout initial={{ opacity: 0, y: -30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            role="alert" className="pointer-events-auto rounded-3xl p-4 sm:p-5 shadow-pop border border-white/10"
            style={{ background: '#141210', color: '#f3efe6' }}>
            <div className="flex items-start gap-3.5">
              <motion.span animate={{ rotate: [0, -14, 12, -8, 6, 0] }} transition={{ duration: 0.9, repeat: Infinity, repeatDelay: 2.4 }}
                className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-brand text-on-brand">
                <BellRing size={20} />
              </motion.span>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#f3efe6]/60">
                  Reminder · {new Date(r.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
                  {r.missed && <span className="ml-2 text-brand">missed</span>}
                </p>
                <p className="mt-0.5 text-[17px] font-semibold leading-snug">{r.text}</p>
                {r.subject && <p className="mt-0.5 text-[13px] text-[#f3efe6]/60 truncate">About: {r.subject}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button onClick={() => onDone(r)} className="h-9 px-4 rounded-full bg-brand text-on-brand text-[13px] font-semibold inline-flex items-center gap-1.5 hover:brightness-110">
                    <Check size={15} strokeWidth={2.6} /> Done
                  </button>
                  {snoozing === r.id ? SNOOZES.map((s) => (
                    <button key={s.label} onClick={() => { setSnoozing(null); onSnooze(r, s.at ? s.at() : Date.now() + s.ms); }}
                      className="h-9 px-3.5 rounded-full border border-white/15 text-[13px] font-medium hover:bg-white/10">{s.label}</button>
                  )) : (
                    <button onClick={() => setSnoozing(r.id)} className="h-9 px-3.5 rounded-full border border-white/15 text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-white/10">
                      <Clock size={14} /> Remind me later
                    </button>
                  )}
                  {r.threadId && (
                    <button onClick={() => onOpen(r)} className="h-9 px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1 hover:bg-white/10">
                      Open mail <ArrowUpRight size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
