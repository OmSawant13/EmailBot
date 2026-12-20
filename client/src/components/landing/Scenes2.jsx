import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useReducedMotion, useMotionValueEvent, AnimatePresence } from 'framer-motion';
import { INK, SAFFRON, PAPER, PAPER_2, serif, ease } from './tokens';

// ================================================================== persona rail
// Three very different inboxes. Desktop: vertical scroll rides sideways, resting on each panel.
// Phones/tablets: the cards simply stack (no sideways scroll-jacking on small screens).
const PANELS = [
  {
    who: 'runs a team', tab: 'Team', bg: PAPER_2, fg: INK,
    sections: ['Clients', 'Team', 'Finance', 'Travel'],
    know: 'Q3 budget approved',
    mails: [['Contract redlines: need your sign-off', 'Today', true], ['Q3 review moved to Thu 3 PM', 'Thu', true], ['Invoice #482 due Friday', 'Fri'], ['Flight 6E-2134 · check-in open', 'Sat']],
  },
  {
    who: 'is in college', tab: 'College', bg: INK, fg: PAPER,
    sections: ['Academics', 'Internships', 'Events', 'Hostel'],
    know: 'Semester 5 results are out',
    mails: [['End-sem timetable released', 'Tomorrow', true], ['Interview: Round 2, Fri 4 PM', 'Fri', true], ['Assignment 3 due Monday', 'Mon'], ['Hackathon registrations open', '22 Dec']],
  },
  {
    who: 'runs a shop', tab: 'Shop', bg: '#dfe7dc', fg: INK,
    sections: ['Orders', 'Suppliers', 'Accounts', 'Returns'],
    know: 'Payment of ₹48,200 received',
    mails: [['New order #1043: 12 units', 'Ship today', true], ['GST return due 20 Dec', '20 Dec', true], ['Packaging quote: ₹18 per unit', 'Reply'], ['Shipment delayed to Monday', 'Mon']],
  },
];

function Panel({ p, i, rail }) {
  const dark = p.bg === INK;
  const line = dark ? 'rgba(243,239,230,.25)' : 'rgba(20,18,16,.2)';
  return (
    <div className={`rounded-[32px] lg:rounded-[40px] p-6 sm:p-10 lg:p-14 [@media(min-width:1024px)_and_(max-height:820px)]:p-9 flex flex-col lg:flex-row gap-8 lg:gap-14 lg:items-center
      ${rail ? 'shrink-0 w-[78vw] max-w-[1180px]' : 'w-full'}`}
      style={{ background: p.bg, color: p.fg }}>
      <div className="lg:w-[46%]">
        <p className="text-[12px] sm:text-[13px] font-semibold uppercase tracking-[0.2em] opacity-60">{String(i + 1).padStart(2, '0')} / 03</p>
        <h3 className="mt-4 text-[clamp(40px,5.2vw,84px)] [@media(min-width:1024px)_and_(max-height:820px)]:text-[clamp(40px,4.4vw,64px)] leading-[0.9] font-bold tracking-[-0.045em]">
          For the one who<br /><span style={{ ...serif, fontStyle: 'italic', fontWeight: 400, color: dark ? SAFFRON : INK }}>{p.who}.</span>
        </h3>
        <div className="mt-7 flex flex-wrap gap-2">
          {p.sections.map((s) => (
            <span key={s} className="px-3.5 sm:px-4 h-9 sm:h-10 inline-flex items-center rounded-full border text-[14px] sm:text-[15px] font-semibold" style={{ borderColor: line }}>{s}</span>
          ))}
        </div>
        <p className="mt-4 text-[13px] sm:text-[14px] opacity-60">Sections made from this person’s own mail. Nobody typed them in.</p>
      </div>
      <div className="lg:flex-1 rounded-[24px] p-4 sm:p-6 space-y-2.5" style={{ background: dark ? 'rgba(243,239,230,.06)' : 'rgba(255,253,248,.72)' }}>
        <div className="flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: dark ? 'rgba(255,154,31,.14)' : 'rgba(255,154,31,.16)' }}>
          <span aria-hidden>⭐</span>
          <span className="flex-1 min-w-0">
            <span className="sm:hidden block text-[10px] font-bold uppercase tracking-[0.14em] opacity-70">Worth knowing</span>
            <span className="block text-[15px] sm:text-[16px] font-semibold leading-snug">{p.know}</span>
          </span>
          <span className="hidden sm:inline shrink-0 text-[11px] font-bold uppercase tracking-[0.14em] opacity-70">Worth knowing</span>
        </div>
        <p className="pt-2 text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: dark ? SAFFRON : '#b35f00' }}>● Needs you</p>
        {p.mails.map(([s, tag, hot]) => (
          <div key={s} className="flex items-center gap-3 rounded-2xl px-4 py-3 sm:py-3.5" style={{ background: dark ? 'rgba(243,239,230,.06)' : '#fffdf8' }}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: hot ? SAFFRON : dark ? 'rgba(243,239,230,.3)' : 'rgba(20,18,16,.25)' }} />
            <span className="flex-1 min-w-0 text-[15px] sm:text-[16px] font-medium leading-snug line-clamp-2">{s}</span>
            <span className="shrink-0 px-2.5 h-7 inline-flex items-center rounded-full text-[12px] font-bold whitespace-nowrap"
              style={{ background: hot ? SAFFRON : dark ? 'rgba(243,239,230,.1)' : 'rgba(20,18,16,.07)', color: hot ? INK : 'inherit' }}>{tag}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const Label = () => (
  <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>04 — Not one inbox. Yours.</p>
);

function useWide(query = '(min-width: 1024px)') {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}

// Desktop ride: 0 → 1 → 2 with a rest on each panel, so one panel is always fully in view.
function Rail() {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const t = useTransform(scrollYProgress, [0.14, 0.4, 0.58, 0.84], [0, 1, 1, 2]);
  // Panel = 78vw (max 1180px) + 24px gap; the rail starts so panel 0 is centred.
  const x = useTransform(t, (v) => `calc(${-v} * (min(78vw, 1180px) + 24px))`);
  const [active, setActive] = useState(0);
  useMotionValueEvent(t, 'change', (v) => setActive(Math.round(v)));
  const jump = (i) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const at = [0.05, 0.49, 0.92][i]; // the middle of each panel's rest
    window.scrollTo({ top: top + at * (el.offsetHeight - window.innerHeight), behavior: 'smooth' });
  };
  return (
    <section ref={ref} className="relative" style={{ height: '320vh' }}>
      <div className="sticky top-0 h-screen overflow-hidden flex flex-col justify-center pt-24 pb-6">
        <div className="w-full max-w-7xl mx-auto px-10 mb-6"><Label /></div>
        <motion.div style={{ x, paddingLeft: 'calc((100vw - min(78vw, 1180px)) / 2)' }} className="flex gap-6 w-max">
          {PANELS.map((p, i) => <Panel key={p.who} p={p} i={i} rail />)}
        </motion.div>
        <div className="mt-7 flex justify-center gap-2" role="tablist" aria-label="Inboxes">
          {PANELS.map((p, i) => (
            <button key={p.tab} role="tab" aria-selected={active === i} onClick={() => jump(i)}
              className="h-9 px-4 rounded-full text-[13px] font-semibold transition-colors"
              style={active === i ? { background: INK, color: PAPER } : { color: 'rgba(20,18,16,.55)', border: '1px solid rgba(20,18,16,.15)' }}>
              {p.tab}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PersonaRail() {
  const reduce = useReducedMotion();
  const wide = useWide();
  if (wide && !reduce) return <Rail />;
  return (
    <section className="max-w-3xl mx-auto px-5 sm:px-10 py-20 space-y-5">
      <Label />
      {PANELS.map((p, i) => (
        <motion.div key={p.who} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.6, ease }}>
          <Panel p={p} i={i} />
        </motion.div>
      ))}
    </section>
  );
}

// ================================================================== ask
const QA = [
  { q: 'client meeting kab hai?', a: ['Thursday, 3 PM', 'with Nimbus Labs, Room 4B. It moved from Wednesday.'] },
  { q: 'which invoices are still unpaid?', a: ['Two:', 'Acme #482 (₹24,000, due Fri) and Orbit #77 (₹9,500, due 28 Dec).'] },
  { q: 'fee kab tak bharni hai?', a: ['By 20 Dec,', '₹42,500 for Semester VI, on the student portal.'] },
  { q: 'GST return ka last date?', a: ['20 December.', 'Your consultant sent the summary on 12 Dec.'] },
];
export function AskStrip() {
  const reduce = useReducedMotion();
  const [k, setK] = useState(0);
  const [n, setN] = useState(0);
  const { q, a } = QA[k];
  const typed = reduce ? q.length : n;
  useEffect(() => {
    if (reduce) return undefined;
    const t = n < q.length ? setTimeout(() => setN(n + 1), 60) : setTimeout(() => { setK((k + 1) % QA.length); setN(0); }, 3800);
    return () => clearTimeout(t);
  }, [n, k, q.length, reduce]);
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-32">
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>05 — Just ask. Hinglish chalega.</p>
      <p className="mt-10 text-[40px] sm:text-[84px] leading-[0.98] tracking-[-0.03em]" style={{ ...serif, color: INK }}>
        “{q.slice(0, typed)}<span className={`inline-block w-[3px] h-[0.8em] align-baseline ml-1 ${typed < q.length ? 'animate-pulse' : 'opacity-0'}`} style={{ background: SAFFRON }} />”
      </p>
      <div className="mt-8 min-h-[90px]">
        <AnimatePresence mode="wait">
          {typed >= q.length && (
            <motion.p key={k} initial={{ opacity: 0, y: 16, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.6, ease }} className="text-[22px] sm:text-[32px] leading-snug font-semibold tracking-[-0.02em] max-w-4xl" style={{ color: INK }}>
              <span className="px-1.5" style={{ background: SAFFRON }}>{a[0]}</span> {a[1]}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

// ================================================================== keyboard
// Features as real keycaps (it's a keyboard-first app). Press one to read about it.
const KEYS = [
  { k: '⌘K', name: 'Command bar', d: 'Jump anywhere, do anything, without touching the mouse.' },
  { k: 'B', name: 'Snooze', d: 'Hide a mail until tomorrow morning. It comes back on top.' },
  { k: 'Z', name: 'Undo send', d: 'Typo? Wrong person? You have 8 seconds.' },
  { k: 'L', name: 'Send later', d: 'Write at 2 AM, send at 9. Nobody needs to know.' },
  { k: 'W', name: 'Waiting on others', d: 'Mail you sent that nobody answered, with a one-tap nudge.' },
  { k: 'U', name: 'Unsubscribe', d: 'One click. Junk gone for good, not just hidden.' },
  { k: 'T', name: 'No trackers', d: 'Senders can’t see when, where or how often you open their mail.' },
  { k: '✓', name: 'Autopilot', d: 'Paid? Replied? Rescheduled? Your to-do list updates itself, and says why.' },
  { k: '🔑', name: 'Codes', d: 'An OTP arrives? It waits in a corner with Copy, for 20 minutes. It never leaves the app.' },
  { k: '👎', name: 'Teach it', d: 'Not important? One tap, and EmailBot remembers that sender. Always important works too.' },
];
export function Keyboard() {
  const [on, setOn] = useState(0);
  const cur = KEYS[on];
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-28">
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>07 — Built for speed</p>
      <h2 className="mt-5 text-[44px] sm:text-[84px] leading-[0.9] font-bold tracking-[-0.045em]" style={{ color: INK }}>
        Press a key.<br /><span style={{ ...serif, fontStyle: 'italic' }}>Feel the difference.</span>
      </h2>
      <div className="mt-12 rounded-[28px] p-6 sm:p-8 min-h-[132px]" style={{ background: INK, color: PAPER }}>
        <AnimatePresence mode="wait">
          <motion.div key={on} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
            <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: SAFFRON }}>{cur.k} · {cur.name}</p>
            <p className="mt-2 text-[22px] sm:text-[28px] font-semibold tracking-[-0.02em]">{cur.d}</p>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mt-8 grid grid-cols-5 lg:grid-cols-10 gap-3 sm:gap-4">
        {KEYS.map((key, i) => (
          <button key={key.k} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onClick={() => setOn(i)} data-cursor="Press"
            className="group relative aspect-square rounded-2xl outline-none" aria-label={key.name}>
            <span className="absolute inset-0 rounded-2xl translate-y-[7px]" style={{ background: i === on ? '#c46f0a' : '#cfc7b6' }} />
            <span className={`absolute inset-0 rounded-2xl flex flex-col items-center justify-center gap-1 border transition-transform duration-150
              ${i === on ? 'translate-y-[5px]' : 'group-hover:translate-y-[3px]'}`}
              style={{ background: i === on ? SAFFRON : '#fffdf8', borderColor: 'rgba(20,18,16,.12)', color: INK }}>
              <span className="text-[22px] sm:text-[26px] font-bold">{key.k}</span>
              <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-wider opacity-60">{key.name}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

// ================================================================== trust
export function Trust() {
  const rows = [
    ['Locked, even from us.', 'Mail content is stored encrypted. A leaked database reveals nothing.'],
    ['Never sends on its own.', 'Drafts are drafts. Every email leaves only when you press Send.'],
    ['Codes stay here.', 'One-time codes are never forwarded to Telegram, notifications or the brief.'],
    ['No ads. Never sold.', 'Your mail is used for one thing: helping you.'],
    ['Nobody watches you read.', 'Tracking pixels are stripped before a mail is shown.'],
    ['Leave in one click.', 'Delete everything EmailBot stored. Your Gmail stays untouched.'],
  ];
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-24">
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>08 — Yours, always</p>
      <div className="mt-8 divide-y" style={{ borderColor: 'rgba(20,18,16,.15)' }}>
        {rows.map(([a, b], i) => (
          <motion.div key={a} initial={{ opacity: 0, x: -30 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.8, delay: i * 0.08, ease }}
            className="group py-8 grid sm:grid-cols-[1.2fr_1fr] gap-3 items-baseline border-t" style={{ borderColor: 'rgba(20,18,16,.15)' }}>
            <p className="text-[32px] sm:text-[52px] leading-none font-bold tracking-[-0.04em] transition-transform duration-500 group-hover:translate-x-3" style={{ color: INK }}>{a}</p>
            <p className="text-[17px] sm:text-[19px]" style={{ color: 'rgba(20,18,16,.65)' }}>{b}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

