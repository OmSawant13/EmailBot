import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Star, ListChecks, CalendarClock, ShieldCheck, Sparkles, AlarmClock, Bell } from 'lucide-react';
import { getBrief } from '../../api';

// The morning brief as a story: one card per part of your day, tap through, done in ~30 seconds.
// Fixed dark "night-to-morning" look regardless of theme, so it feels like a moment, not a page.
const INK = '#141210';
const SAFFRON = '#ff9a1f';
const SECONDS = 6;
const ease = [0.22, 1, 0.36, 1];

function Item({ children, onClick, i }) {
  return (
    <motion.button initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.08, duration: 0.5, ease }}
      onClick={(e) => { e.stopPropagation(); onClick?.(); }}
      className="w-full text-left rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 px-4 py-3.5 transition-colors">
      {children}
    </motion.button>
  );
}

function Heading({ icon: Icon, kicker, title }) {
  return (
    <div className="mb-6">
      <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5, ease }}
        className="inline-flex w-12 h-12 rounded-2xl items-center justify-center mb-5" style={{ background: `${SAFFRON}22`, color: SAFFRON }}>
        <Icon size={22} />
      </motion.span>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="text-xs font-semibold uppercase tracking-[0.18em] text-white/50">{kicker}</motion.p>
      <motion.h2 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12, duration: 0.55, ease }}
        className="mt-2 font-display text-[34px] sm:text-[42px] leading-[1.02] font-bold tracking-[-0.03em] text-white">{title}</motion.h2>
    </div>
  );
}

const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

// Builds the cards from the brief; empty parts are skipped (no filler).
function cardsFor(b, open) {
  const cards = [];
  cards.push({
    key: 'hello',
    render: () => (
      <div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-semibold uppercase tracking-[0.18em] text-white/50">
          {new Date(`${b.date}T12:00`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}
        </motion.p>
        <motion.h1 initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 0.8, ease }}
          className="mt-4 font-display text-[52px] sm:text-[72px] leading-[0.95] font-bold tracking-[-0.04em] text-white">
          {b.greeting}<span style={{ color: SAFFRON }}>.</span>
        </motion.h1>
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, duration: 0.6, ease }}
          className="mt-6 text-xl sm:text-2xl leading-snug text-white/80 max-w-lg">
          {b.quiet ? 'Nothing needs you today. Enjoy it.' : `Here’s your day: ${b.summary}.`}
        </motion.p>
      </div>
    ),
  });
  if (b.important.length) cards.push({
    key: 'important',
    render: () => (
      <div>
        <Heading icon={Star} kicker="Worth knowing" title={b.important.length > 1 ? `${b.important.length} things you should know` : 'One thing you should know'} />
        <div className="space-y-2.5">{b.important.map((x, i) => (
          <Item key={x.id} i={i} onClick={() => open(x.id)}>
            <p className="text-[17px] font-semibold text-white">{x.title}</p>
            {x.from && <p className="mt-0.5 text-sm text-white/50">{x.from}</p>}
          </Item>
        ))}</div>
      </div>
    ),
  });
  if (b.dueToday.length || b.overdue.length) cards.push({
    key: 'due',
    render: () => (
      <div>
        <Heading icon={ListChecks} kicker="To do" title={b.dueToday.length ? `${b.dueToday.length} due today` : `${b.overdue.length} still open`} />
        <div className="space-y-2.5">
          {b.dueToday.map((x, i) => (
            <Item key={x.id} i={i} onClick={() => open(x.id)}>
              <p className="text-[17px] font-semibold text-white">{x.title}</p>
              <p className="mt-0.5 text-sm text-white/50">{[x.time && `by ${fmtTime(x.time)}`, x.from].filter(Boolean).join(' · ')}</p>
            </Item>
          ))}
          {b.overdue.map((x, i) => (
            <Item key={x.id} i={b.dueToday.length + i} onClick={() => open(x.id)}>
              <p className="text-[17px] font-semibold text-white">{x.title}</p>
              <p className="mt-0.5 text-sm" style={{ color: '#ff8a6b' }}>Overdue since {new Date(`${x.due}T12:00`).toLocaleDateString([], { day: 'numeric', month: 'short' })}</p>
            </Item>
          ))}
        </div>
      </div>
    ),
  });
  if (b.schedule.length) cards.push({
    key: 'schedule',
    render: () => (
      <div>
        <Heading icon={CalendarClock} kicker="Your schedule" title={`${b.schedule.length} on today`} />
        <div className="relative pl-6">
          <motion.span initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.8, ease }} style={{ originY: 0, background: `${SAFFRON}55` }} className="absolute left-[7px] top-2 bottom-2 w-px" />
          <div className="space-y-4">{b.schedule.map((x, i) => (
            <motion.div key={`${x.type}-${x.id}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.1, ease }} className="relative">
              <span className="absolute -left-6 top-1.5 w-3.5 h-3.5 rounded-full border-2" style={{ borderColor: SAFFRON, background: INK }} />
              <p className="text-sm font-semibold tabular-nums" style={{ color: SAFFRON }}>{x.time ? fmtTime(x.time) : 'Today'}</p>
              <button onClick={(e) => { e.stopPropagation(); if (x.type === 'event') open(x.id); else if (x.threadId) open(x.threadId); }} className="text-left">
                <p className="text-[17px] font-semibold text-white flex items-center gap-2">{x.type === 'reminder' && <Bell size={14} className="text-white/50" />}{x.title}</p>
                {x.place && <p className="text-sm text-white/50">{x.place}</p>}
              </button>
            </motion.div>
          ))}</div>
        </div>
      </div>
    ),
  });
  if (b.scams.length || b.noise) cards.push({
    key: 'shield',
    render: () => (
      <div>
        <Heading icon={ShieldCheck} kicker="While you slept" title="Handled for you" />
        <div className={`grid gap-3 ${b.scams.length && b.noise ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {[[b.scams.length, b.scams.length === 1 ? 'likely scam blocked' : 'likely scams blocked'], [b.noise, 'promos & alerts kept out of your way']].filter(([n]) => n > 0).map(([n, label], i) => (
            <motion.div key={label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.1, ease }}
              className="rounded-2xl bg-white/[0.06] border border-white/10 p-4">
              <p className="font-display text-[44px] leading-none font-bold text-white tabular-nums">{n}</p>
              <p className="mt-2 text-sm text-white/60">{label}</p>
            </motion.div>
          ))}
        </div>
        {b.scams[0]?.why && <p className="mt-4 text-sm text-white/50">Latest: “{b.scams[0].subject}”: {b.scams[0].why}</p>}
      </div>
    ),
  });
  cards.push({
    key: 'done',
    render: () => (
      <div className="text-center">
        <motion.span initial={{ scale: 0.4, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }}
          className="inline-flex w-16 h-16 rounded-3xl items-center justify-center mb-6" style={{ background: SAFFRON, color: INK }}>
          <Sparkles size={28} />
        </motion.span>
        <h2 className="font-display text-[44px] sm:text-[56px] leading-none font-bold tracking-[-0.03em] text-white">You’re all set.</h2>
        <p className="mt-4 text-lg text-white/60">{b.week ? `${b.week} more coming up this week. They’re on Today.` : 'Everything else can wait.'}</p>
      </div>
    ),
  });
  return cards;
}

export default function BriefStory({ onClose, onOpen, fetchBrief = getBrief }) {
  const [b, setB] = useState(null);
  const [error, setError] = useState(null);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => { fetchBrief().then(setB).catch((err) => setError(err.message)); }, [fetchBrief]);
  const open = useCallback((id) => { onClose(); onOpen(id); }, [onClose, onOpen]);
  const cards = useMemo(() => (b ? cardsFor(b, open) : []), [b, open]);
  const last = cards.length - 1;
  const next = useCallback(() => (i >= last ? onClose() : setI((x) => x + 1)), [i, last, onClose]);
  const prev = useCallback(() => setI((x) => Math.max(0, x - 1)), []);

  // Auto-advance (paused while pressing/hovering a card); the last card waits for you.
  useEffect(() => {
    if (!cards.length || paused || i >= last) return undefined;
    const t = setTimeout(next, SECONDS * 1000);
    return () => clearTimeout(t);
  }, [i, paused, cards.length, last, next]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

  const tap = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX - r.left < r.width * 0.3) prev(); else next();
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}
      className="fixed inset-0 z-[80] flex items-center justify-center p-0 sm:p-6" style={{ background: 'rgba(8,7,6,0.72)', backdropFilter: 'blur(10px)' }}
      role="dialog" aria-label="Your morning brief">
      <motion.div initial={{ y: 30, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ duration: 0.45, ease }}
        onClick={tap} onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)}
        className="relative w-full h-full sm:h-[min(760px,92vh)] sm:max-w-[460px] sm:rounded-[32px] overflow-hidden select-none cursor-pointer"
        style={{ background: `radial-gradient(120% 70% at 80% -10%, ${SAFFRON}38 0%, transparent 55%), radial-gradient(90% 60% at 0% 110%, #ff5e3a22 0%, transparent 60%), ${INK}` }}>
        {/* progress */}
        <div className="absolute top-0 inset-x-0 p-4 flex gap-1.5 z-10">
          {cards.map((c, k) => (
            <span key={c.key} className="h-[3px] flex-1 rounded-full bg-white/20 overflow-hidden">
              <motion.span key={`${c.key}-${k === i}`} className="block h-full bg-white rounded-full"
                initial={{ width: k < i ? '100%' : '0%' }}
                animate={{ width: k < i ? '100%' : k === i ? '100%' : '0%' }}
                transition={k === i && k < last ? { duration: paused ? 1e6 : SECONDS, ease: 'linear' } : { duration: 0.2 }} />
            </span>
          ))}
        </div>
        <button onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="Close brief"
          className="absolute top-7 right-4 z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center">
          <X size={18} />
        </button>

        <div className="absolute inset-0 flex flex-col justify-center px-7 sm:px-9 pt-16 pb-12">
          {!b && !error && <div className="space-y-3"><div className="h-10 w-2/3 rounded-xl bg-white/10 animate-pulse" /><div className="h-6 w-1/2 rounded-xl bg-white/10 animate-pulse" /></div>}
          {error && <p className="text-white/70">{error}</p>}
          <AnimatePresence mode="wait">
            {cards[i] && (
              <motion.div key={cards[i].key} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.35, ease }}
                className="max-h-full overflow-y-auto no-scrollbar">
                {cards[i].render()}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {b && i < last && (
          <p className="absolute bottom-5 inset-x-0 text-center text-xs text-white/35 flex items-center justify-center gap-1.5"><AlarmClock size={12} /> Tap to continue</p>
        )}
      </motion.div>
    </motion.div>
  );
}
