import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import { INK, PAPER_2, SAFFRON, CORAL, serif, ease } from './tokens';

const Label = ({ children }) => (
  <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>{children}</p>
);

// ================================================================== never miss it
// A phone lock screen: the things that matter arrive one by one, the way they would with the app closed.
const PINGS = [
  { icon: '⭐', title: 'Your Semester 5 results are out', body: 'Exam Cell · Result Declaration', via: 'Telegram' },
  { icon: '📌', title: 'Submit lab report · due today, 5 PM', body: 'Prof. Mehta', via: 'Notification' },
  { icon: '⚠️', title: 'Likely scam', body: '“Pay ₹399 to start your internship”', via: 'Telegram', warn: true },
  { icon: '☀️', title: 'Good morning, Priya', body: '2 important updates · 1 due today · 1 scam blocked', via: '8:00 AM brief' },
];
const POINTS = [
  ['⭐', 'Important news', 'results, offers, money in or out, account alerts'],
  ['📌', 'Due today or tomorrow', 'so a deadline never surprises you'],
  ['⚠️', 'Likely scams', 'before you click anything'],
  ['☀️', 'A morning brief', 'your whole day, in 30 seconds'],
];

function Phone() {
  const ref = useRef(null);
  const inView = useInView(ref, { margin: '-120px' });
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduce || !inView) return undefined;
    const t = setTimeout(() => setN((x) => (x >= PINGS.length + 2 ? 0 : x + 1)), n === 0 ? 700 : n > PINGS.length ? 2600 : 1900);
    return () => clearTimeout(t);
  }, [n, inView, reduce]);
  const shown = reduce ? PINGS : PINGS.slice(0, Math.min(n, PINGS.length));
  return (
    <div ref={ref} className="relative mx-auto w-[300px] sm:w-[330px] h-[600px] rounded-[48px] p-3 shadow-2xl" style={{ background: INK }}>
      <div className="relative h-full rounded-[38px] overflow-hidden"
        style={{ background: 'radial-gradient(120% 70% at 50% 0%, #3a2c1d 0%, #16120e 60%)' }}>
        <div className="absolute top-3 left-1/2 -translate-x-1/2 w-24 h-6 rounded-full bg-black" />
        <div className="pt-16 text-center text-white">
          <p className="text-[13px] font-semibold opacity-70">Monday, 21 December</p>
          <p className="mt-1 text-[64px] leading-none font-semibold tracking-[-0.03em]">9:41</p>
        </div>
        <div className="absolute inset-x-3 top-[190px] flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {[...shown].reverse().map((p) => (
              <motion.div key={p.title} layout initial={{ opacity: 0, y: -24, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.25 } }} transition={{ type: 'spring', stiffness: 340, damping: 28 }}
                className="rounded-[20px] px-3.5 py-3 backdrop-blur-xl" style={{ background: 'rgba(255,253,248,.88)' }}>
                <div className="flex items-center gap-2 text-[11px] font-semibold" style={{ color: 'rgba(20,18,16,.66)' }}>
                  <img src="/brand/logo-app.svg" alt="" className="w-4 h-4 rounded-[5px]" />
                  EmailBot · {p.via}
                  <span className="ml-auto font-medium">now</span>
                </div>
                <p className="mt-1 text-[14px] font-semibold leading-snug" style={{ color: p.warn ? CORAL : INK }}>{p.icon} {p.title}</p>
                <p className="text-[12.5px] leading-snug" style={{ color: 'rgba(20,18,16,.62)' }}>{p.body}</p>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

export function NeverMiss() {
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-28 grid lg:grid-cols-[1.05fr_1fr] gap-14 lg:gap-10 items-center">
      <div>
        <Label>02 — Never miss it</Label>
        <h2 className="mt-5 text-[clamp(44px,6.4vw,92px)] leading-[0.9] font-bold tracking-[-0.045em]" style={{ color: INK }}>
          It finds you.<br /><span style={{ ...serif, fontStyle: 'italic' }}>Even with the app closed.</span>
        </h2>
        <p className="mt-6 max-w-xl text-[18px] sm:text-[20px] leading-relaxed" style={{ color: 'rgba(20,18,16,.72)' }}>
          When something matters, EmailBot tells you on Telegram or as a notification, within minutes. You don’t have to open your inbox to know.
        </p>
        <div className="mt-8 space-y-3">
          {POINTS.map(([icon, a, b], i) => (
            <motion.div key={a} initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.6, delay: i * 0.08, ease }} className="flex items-baseline gap-3">
              <span className="text-[20px]" aria-hidden>{icon}</span>
              <p className="text-[18px] sm:text-[20px]" style={{ color: INK }}><span className="font-semibold">{a}</span> <span style={{ color: 'rgba(20,18,16,.6)' }}>· {b}</span></p>
            </motion.div>
          ))}
        </div>
        <p className="mt-7 text-[14px]" style={{ color: 'rgba(20,18,16,.66)' }}>Each mail alerts you once. One-time codes are never sent anywhere.</p>
      </div>
      <Phone />
    </section>
  );
}

// ================================================================== write in one line
const PROMPTS = [
  {
    ask: 'ask my manager for leave on 24–26 Dec, family function',
    drafts: [
      ['Formal', 'Leave request: 24–26 December', 'Hello,\nI would like to request leave from 24 to 26 December (Thursday to Saturday) to attend a family function.\nThank you for considering it.'],
      ['Short', 'Leave: 24–26 Dec', 'Hello,\nI need leave from 24 to 26 December for a family function. Thank you.'],
      ['Warm', 'A few days off, 24–26 Dec', 'Hi,\nI’d love to take 24–26 December off for a family function. [Who will cover your work, if anyone]\nThanks so much!'],
    ],
  },
  {
    ask: 'say yes to the 4 PM call and ask for the agenda',
    drafts: [
      ['Formal', null, 'Hello Priya,\nThank you, I will join the call at 4 PM. Could you share the agenda beforehand?\nBest regards'],
      ['Short', null, 'Hi Priya, I’ll be there at 4. Could you send the agenda?'],
      ['Warm', null, 'Hi Priya,\nCount me in for 4 PM! Would you mind sharing the agenda so I can come prepared?\nThanks!'],
    ],
  },
];

function Drafts() {
  const ref = useRef(null);
  const inView = useInView(ref, { margin: '-120px' });
  const reduce = useReducedMotion();
  const [k, setK] = useState(0);
  const [typed, setTyped] = useState(0);
  const cur = PROMPTS[k];
  const done = reduce || typed >= cur.ask.length;
  useEffect(() => {
    if (reduce || !inView) return undefined;
    const t = done ? setTimeout(() => { setK((x) => (x + 1) % PROMPTS.length); setTyped(0); }, 6500) : setTimeout(() => setTyped((x) => x + 1), 42);
    return () => clearTimeout(t);
  }, [typed, done, inView, reduce]);
  return (
    <div ref={ref} className="mt-12 rounded-[32px] p-5 sm:p-8" style={{ background: PAPER_2 }}>
      <div className="flex items-start sm:items-center gap-3 rounded-2xl px-4 sm:px-5 py-3.5 sm:py-0 min-h-14 sm:h-14" style={{ background: '#fffdf8', border: '1px solid rgba(20,18,16,.12)' }}>
        <span className="text-[13px] font-bold uppercase tracking-[0.14em] shrink-0 pt-0.5 sm:pt-0" style={{ color: '#b35f00' }}>✨ Write</span>
        <span className="text-[16px] sm:text-[18px] sm:truncate min-h-[2.6em] sm:min-h-0" style={{ color: INK }}>
          {reduce ? cur.ask : cur.ask.slice(0, typed)}
          <span className={`inline-block w-[2px] h-[1.1em] align-middle ml-0.5 ${done ? 'opacity-0' : 'animate-pulse'}`} style={{ background: SAFFRON }} />
        </span>
      </div>
      <div className="mt-5 grid md:grid-cols-3 gap-3 min-h-[230px]">
        <AnimatePresence mode="popLayout">
          {done && cur.drafts.map(([style, subject, body], i) => (
            <motion.div key={`${k}-${style}`} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10, transition: { duration: 0.2 } }}
              transition={{ duration: 0.5, delay: 0.12 * i, ease }} className="rounded-2xl p-4 sm:p-5" style={{ background: '#fffdf8', border: '1px solid rgba(20,18,16,.1)' }}>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em]" style={{ color: '#b35f00' }}>{style}</p>
              {subject && <p className="mt-1 text-[15px] font-semibold" style={{ color: INK }}>{subject}</p>}
              <p className="mt-1.5 text-[14px] leading-relaxed whitespace-pre-line" style={{ color: 'rgba(20,18,16,.72)' }}>
                {body.split(/(\[[^\]]+\])/).map((part, j) => (part.startsWith('[')
                  ? <mark key={j} className="px-1 rounded" style={{ background: 'rgba(255,154,31,.25)', color: INK }}>{part}</mark> : part))}
              </p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {['Shorter', 'More polite', 'More formal', 'Hinglish'].map((c) => (
          <span key={c} className="h-9 px-4 inline-flex items-center rounded-full text-[13px] font-semibold" style={{ border: '1px solid rgba(20,18,16,.18)', color: INK }}>{c}</span>
        ))}
        <span className="text-[13px] ml-1" style={{ color: 'rgba(20,18,16,.66)' }}>adjust the one you pick, with undo</span>
      </div>
    </div>
  );
}

export function WriteLine() {
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-28">
      <Label>06 — Write in one line</Label>
      <h2 className="mt-5 text-[clamp(44px,6.4vw,92px)] leading-[0.9] font-bold tracking-[-0.045em]" style={{ color: INK }}>
        Say it in a line.<br /><span style={{ ...serif, fontStyle: 'italic' }}>Get three drafts.</span>
      </h2>
      <p className="mt-6 max-w-2xl text-[18px] sm:text-[20px] leading-relaxed" style={{ color: 'rgba(20,18,16,.72)' }}>
        Formal, short or warm, with the right dates and your name. It never makes up facts: anything it doesn’t know becomes a
        <mark className="mx-1 px-1 rounded" style={{ background: 'rgba(255,154,31,.25)', color: INK }}>[blank]</mark>
        for you to fill. And it never sends on its own.
      </p>
      <Drafts />
    </section>
  );
}

