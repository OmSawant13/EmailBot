import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import { INK, PAPER, SAFFRON, serif, ease } from './tokens';

// The real app, not a mock-up: screenshots of the actual screens (sample data, made-up names).
const TABS = [
  { id: 'today', label: 'Today', src: '/landing/today.webp', w: 2160, h: 1350, note: 'What’s important, what needs you, and your week, on one screen.' },
  { id: 'sections', label: 'Your sections', src: '/landing/sections.webp', w: 2160, h: 1350, note: 'Sections made from your own mail, with smaller groups inside.' },
  { id: 'calendar', label: 'Calendar', src: '/landing/calendar.webp', w: 2160, h: 1350, note: 'Every date from your mail, plus your own reminders.' },
  { id: 'brief', label: 'Morning brief', src: '/landing/brief.webp', w: 780, h: 1688, note: 'Your day in 30 seconds, every morning.', phone: true },
];

export function RealThing() {
  const ref = useRef(null);
  const inView = useInView(ref, { margin: '-140px' });
  const reduce = useReducedMotion();
  const [on, setOn] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (reduce || !inView || hold) return undefined;
    const t = setTimeout(() => setOn((x) => (x + 1) % TABS.length), 5200);
    return () => clearTimeout(t);
  }, [on, inView, hold, reduce]);
  const tab = TABS[on];
  return (
    <section ref={ref} className="max-w-6xl mx-auto px-6 sm:px-10 py-28" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}>
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>03 — The real thing</p>
      <h2 className="mt-5 text-[clamp(44px,6.4vw,92px)] leading-[0.9] font-bold tracking-[-0.045em]" style={{ color: INK }}>
        No mock-ups.<br /><span style={{ ...serif, fontStyle: 'italic' }}>This is the app.</span>
      </h2>

      <div className="mt-10 flex flex-wrap gap-2" role="tablist" aria-label="App screens">
        {TABS.map((t, i) => (
          <button key={t.id} role="tab" aria-selected={on === i} onClick={() => setOn(i)} data-cursor="View"
            className="relative h-10 px-4 rounded-full text-[14px] font-semibold overflow-hidden transition-colors"
            style={on === i ? { background: INK, color: PAPER } : { color: INK, border: '1px solid rgba(20,18,16,.18)' }}>
            {on === i && !reduce && !hold && inView && (
              <motion.span key={`bar-${on}`} className="absolute left-0 bottom-0 h-[2px]" style={{ background: SAFFRON }}
                initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: 5.2, ease: 'linear' }} />
            )}
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6 rounded-[22px] sm:rounded-[28px] overflow-hidden shadow-2xl" style={{ background: '#e7e1d4', border: '1px solid rgba(20,18,16,.12)' }}>
        {/* window bar */}
        <div className="h-9 sm:h-11 flex items-center gap-2 px-4" style={{ background: '#ece6da' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => <span key={c} className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full" style={{ background: c }} />)}
          <span className="mx-auto text-[12px] font-semibold" style={{ color: 'rgba(20,18,16,.66)' }}>EmailBot · {tab.label}</span>
          <span className="w-12" />
        </div>
        <div className="relative aspect-[16/10]" style={{ background: tab.phone ? INK : '#fff' }}>
          <AnimatePresence mode="wait">
            <motion.div key={tab.id} initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease }} className="absolute inset-0 flex items-center justify-center">
              {tab.phone ? (
                <img src={tab.src} width={tab.w} height={tab.h} alt="EmailBot morning brief on a phone" loading="lazy" decoding="async"
                  className="h-[92%] w-auto rounded-[26px] shadow-2xl" />
              ) : (
                <img src={tab.src} width={tab.w} height={tab.h} alt={`EmailBot ${tab.label} screen`} loading="lazy" decoding="async"
                  className="w-full h-full object-cover object-top" />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      <p className="mt-4 text-[15px] sm:text-[17px]" style={{ color: 'rgba(20,18,16,.65)' }}>
        {tab.note} <span className="text-[13px]" style={{ color: 'rgba(20,18,16,.66)' }}>Real screens, sample data.</span>
      </p>
    </section>
  );
}
