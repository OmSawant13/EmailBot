import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useReducedMotion, AnimatePresence } from 'framer-motion';
import { INK, SAFFRON, PAPER, PAPER_2, serif, ease } from './tokens';

// ================================================================== persona rail
// Vertical scroll drives a sideways ride through three very different inboxes.
const PANELS = [
  {
    who: 'runs a team', bg: PAPER_2, fg: INK,
    sections: ['Clients', 'Team', 'Finance', 'Travel'],
    mails: [['Contract redlines: need your sign-off', 'Today', true], ['Q3 review moved to Thu 3 PM', 'Thu', true], ['Invoice #482 due Friday', 'Fri'], ['Flight 6E-2134 · check-in open', 'Sat']],
  },
  {
    who: 'is in college', bg: INK, fg: PAPER,
    sections: ['Academics', 'Internships', 'Events', 'Hostel'],
    mails: [['End-sem timetable released', 'Tomorrow', true], ['Interview: Round 2, Fri 4 PM', 'Fri', true], ['Assignment 3 due Monday', 'Mon'], ['Hackathon registrations open', '22 Dec']],
  },
  {
    who: 'runs a shop', bg: '#dfe7dc', fg: INK,
    sections: ['Orders', 'Suppliers', 'Accounts', 'Returns'],
    mails: [['New order #1043: 12 units', 'Ship today', true], ['GST return due 20 Dec', '20 Dec', true], ['Packaging quote: ₹18 per unit', 'Reply'], ['Shipment delayed to Monday', 'Mon']],
  },
];

function Panel({ p, i }) {
  const dark = p.bg === INK;
  return (
    <div className="shrink-0 w-[88vw] lg:w-[78vw] h-[78vh] rounded-[36px] p-8 sm:p-12 flex flex-col lg:flex-row gap-10 lg:items-center"
      style={{ background: p.bg, color: p.fg }}>
      <div className="lg:w-1/2">
        <p className="text-[13px] font-semibold uppercase tracking-[0.2em] opacity-60">{String(i + 1).padStart(2, '0')} / 03</p>
        <h3 className="mt-4 text-[44px] sm:text-[80px] leading-[0.9] font-bold tracking-[-0.045em]">
          For the one who<br /><span style={{ ...serif, fontStyle: 'italic', color: dark ? SAFFRON : INK }}>{p.who}.</span>
        </h3>
        <div className="mt-8 flex flex-wrap gap-2">
          {p.sections.map((s) => (
            <span key={s} className="px-4 h-10 inline-flex items-center rounded-full border text-[15px] font-semibold"
              style={{ borderColor: dark ? 'rgba(243,239,230,.25)' : 'rgba(20,18,16,.2)' }}>{s}</span>
          ))}
        </div>
        <p className="mt-4 text-[14px] opacity-60">Sections made from this person’s own mail. Nobody typed them in.</p>
      </div>
      <div className="lg:w-1/2 rounded-[28px] p-5 sm:p-6 space-y-2.5" style={{ background: dark ? 'rgba(243,239,230,.06)' : 'rgba(255,253,248,.7)' }}>
        <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: dark ? SAFFRON : '#b35f00' }}>● Needs you today</p>
        {p.mails.map(([s, tag, hot]) => (
          <div key={s} className="flex items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: dark ? 'rgba(243,239,230,.06)' : '#fffdf8' }}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: hot ? SAFFRON : dark ? 'rgba(243,239,230,.3)' : 'rgba(20,18,16,.25)' }} />
            <span className="flex-1 min-w-0 truncate text-[15px] sm:text-[16px] font-medium">{s}</span>
            <span className="shrink-0 px-2.5 h-7 inline-flex items-center rounded-full text-[12px] font-bold"
              style={{ background: hot ? SAFFRON : dark ? 'rgba(243,239,230,.1)' : 'rgba(20,18,16,.07)', color: hot ? INK : 'inherit' }}>{tag}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PersonaRail() {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const x = useTransform(scrollYProgress, [0.08, 0.92], ['0%', '-66.6%']);
  if (reduce) {
    return <section className="py-20 px-6 space-y-6 flex flex-col items-center">{PANELS.map((p, i) => <Panel key={p.who} p={p} i={i} />)}</section>;
  }
  return (
    <section ref={ref} className="relative" style={{ height: '320vh' }}>
      <div className="sticky top-0 h-screen overflow-hidden flex flex-col justify-center">
        <p className="px-6 sm:px-10 mb-6 text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>03 — Not one inbox. Yours.</p>
        <motion.div style={{ x }} className="flex gap-6 pl-6 sm:pl-10 w-max">
          {PANELS.map((p, i) => <Panel key={p.who} p={p} i={i} />)}
        </motion.div>
      </div>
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
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>04 — Just ask. Hinglish chalega.</p>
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
];
export function Keyboard() {
  const [on, setOn] = useState(0);
  const cur = KEYS[on];
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-28">
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>05 — Built for speed</p>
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
      <div className="mt-8 grid grid-cols-4 sm:grid-cols-8 gap-3 sm:gap-4">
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
    ['No ads. Never sold.', 'Your mail is used for one thing: helping you.'],
    ['Nobody watches you read.', 'Tracking pixels are stripped before a mail is shown.'],
    ['Leave in one click.', 'Delete everything EmailBot stored. Your Gmail stays untouched.'],
  ];
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-24">
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>06 — Yours, always</p>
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

