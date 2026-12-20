import { useRef } from 'react';
import { motion, useScroll, useTransform, useMotionTemplate, useReducedMotion } from 'framer-motion';
import { ShieldCheck, Link2, Sparkles, Mail, Check } from 'lucide-react';
import { INK, SAFFRON, CORAL, PAPER, serif } from './tokens';

// ================================================================== read-along
// A paragraph that gets "read" as you scroll: words ink in one by one, the important bits
// get a saffron highlighter swipe, and the scam gets struck out in red.
const STORY = [
  ['Every day your inbox hides'], ['a fee due Friday,', 'hl'], ['a client call that'], ['moved to 4 PM,', 'hl'],
  ['an offer letter waiting'], ['for your signature', 'hl'], ['and one mail pretending to be'], ['your bank.', 'scam'],
  ['EmailBot reads all of it, so you don’t have to.', 'end'],
];
const WORDS = STORY.flatMap(([text, mark]) => text.split(' ').map((w, i, all) => ({ w, mark, first: i === 0, last: i === all.length - 1 })));

function Word({ word, i, n, progress }) {
  const start = (i / n) * 0.72 + 0.04;
  const end = start + 0.05;
  const opacity = useTransform(progress, [start, end], [0.13, 1]);
  const sweep = useTransform(progress, [end, end + 0.05], [0, 100]);
  const bgSize = useMotionTemplate`${sweep}% 62%`;
  const strike = useTransform(progress, [end + 0.02, end + 0.06], [0, 1]);
  if (word.mark === 'hl') {
    return (
      <motion.span style={{ opacity, backgroundSize: bgSize, backgroundImage: `linear-gradient(${SAFFRON}, ${SAFFRON})` }}
        className={`bg-no-repeat bg-[position:0_88%] ${word.first ? 'pl-1' : ''} ${word.last ? 'pr-1' : ''}`}>{word.w} </motion.span>
    );
  }
  if (word.mark === 'scam') {
    return (
      <motion.span style={{ opacity }} className="relative inline-block mr-[0.25em]">
        {word.w}
        <motion.span style={{ scaleX: strike, background: CORAL }} className="absolute left-0 right-0 top-[55%] h-[0.09em] origin-left" />
      </motion.span>
    );
  }
  return <motion.span style={{ opacity, ...(word.mark === 'end' ? serif : {}), ...(word.mark === 'end' ? { fontStyle: 'italic' } : {}) }}>{word.w} </motion.span>;
}

export function ReadAlong() {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  return (
    <section ref={ref} className="relative" style={{ height: reduce ? 'auto' : '260vh' }}>
      <div className={`${reduce ? '' : 'sticky top-0 h-screen'} flex items-center`}>
        <div className="max-w-6xl mx-auto px-6 sm:px-10 py-24">
          <p className="mb-10 text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>01 — It reads, so you don’t</p>
          <p className="text-[34px] sm:text-[60px] leading-[1.12] font-semibold tracking-[-0.03em]" style={{ color: INK }}>
            {WORDS.map((w, i) => (reduce
              ? <span key={i}>{w.w} </span>
              : <Word key={i} word={w} i={i} n={WORDS.length} progress={scrollYProgress} />))}
          </p>
        </div>
      </div>
    </section>
  );
}

// ================================================================== x-ray
// One mail tilts into 3D and splits into the layers EmailBot checks; then it gets stamped.
const LAYERS = [
  { Icon: Mail, title: 'The mail' },
  { Icon: ShieldCheck, title: 'Who really sent it', body: 'accounts@acme-supplies.com · verified by Gmail ✓' },
  { Icon: Link2, title: 'Where the links go', body: '1 link → acme-supplies.com/pay · no tricks ✓' },
  { Icon: Sparkles, title: 'What it wants from you', body: 'Pay ₹24,000 by Friday, 20 Dec' },
];

// Story: a real mail (flat) → it splits into the layers EmailBot checks → EmailBot's own saffron
// layer drops in on top with the logo and the answer → everything folds into one branded bundle.
function Layer({ layer, i, progress }) {
  const base = useTransform(progress, [0.15, 0.42, 0.8, 0.9], [0, i * 95, i * 95, 0]);
  const drop = useTransform(progress, [0.5, 0.64], [i === 3 ? 260 : 0, 0]);
  const z = useTransform([base, drop], ([a, b]) => a + b);
  const show = useTransform(progress, i === 3 ? [0.5, 0.6] : [0.15, 0.25], [0, 1]);
  const label = useTransform(progress, [0.3 + i * 0.05, 0.36 + i * 0.05], [0, 1]);
  const card = { border: '1px solid rgba(20,18,16,.14)', boxShadow: '0 30px 60px -30px rgba(20,18,16,.35)' };

  if (i === 0) {
    // The mail as you'd see it in an inbox.
    return (
      <motion.div style={{ z, transformStyle: 'preserve-3d' }} className="absolute inset-0 rounded-[26px] p-6 sm:p-7 flex flex-col" >
        <div className="absolute inset-0 rounded-[26px]" style={{ ...card, background: '#fffdf8' }} />
        <div className="relative flex items-center gap-3">
          <span className="w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-bold" style={{ background: 'rgba(20,18,16,.08)', color: INK }}>AS</span>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold" style={{ color: INK }}>Acme Supplies</p>
            <p className="text-[12px] truncate" style={{ color: 'rgba(20,18,16,.66)' }}>accounts@acme-supplies.com · 9:41 AM</p>
          </div>
        </div>
        <p className="relative mt-4 text-[19px] sm:text-[22px] font-bold tracking-[-0.02em]" style={{ color: INK }}>Invoice #482 for December</p>
        <p className="relative mt-1.5 text-[14px] leading-relaxed line-clamp-2" style={{ color: 'rgba(20,18,16,.6)' }}>
          Hi, please find attached invoice #482 for ₹24,000. Payment is due by Friday, 20 December. You can pay online at…
        </p>
        <p className="relative mt-auto text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'rgba(20,18,16,.66)' }}>01 · The mail</p>
      </motion.div>
    );
  }
  if (i === 3) {
    // EmailBot's layer: the logo and the one thing that matters.
    return (
      <motion.div style={{ z, opacity: show, transformStyle: 'preserve-3d' }} className="absolute inset-0 rounded-[26px] p-6 sm:p-7 flex flex-col">
        <div className="absolute inset-0 rounded-[26px]" style={{ ...card, background: SAFFRON }} />
        <div className="relative flex items-center gap-2.5">
          <img src="/brand/logo-app.svg" alt="" className="w-11 h-11 rounded-[12px]" />
          <span className="text-[18px] font-bold tracking-tight" style={{ color: INK }}>EmailBot</span>
          <span className="ml-auto text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'rgba(20,18,16,.6)' }}>Read it for you</span>
        </div>
        <p className="relative mt-auto text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'rgba(20,18,16,.6)' }}>04 · What it wants from you</p>
        <p className="relative mt-1 text-[24px] sm:text-[30px] leading-tight font-bold tracking-[-0.03em]" style={{ color: INK }}>Pay ₹24,000 by Friday, 20 Dec</p>
        <p className="relative mt-1 text-[13px]" style={{ color: 'rgba(20,18,16,.6)' }}>From “Invoice #482” · Acme Supplies</p>
      </motion.div>
    );
  }
  return (
    <motion.div style={{ z, opacity: show, transformStyle: 'preserve-3d' }} className="absolute inset-0 rounded-[26px] p-6 sm:p-7 flex flex-col justify-end">
      <div className="absolute inset-0 rounded-[26px]" style={{ ...card, background: 'rgba(255,253,248,.72)', backdropFilter: 'blur(6px)' }} />
      <motion.div style={{ opacity: label }} className="relative flex items-center gap-3">
        <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(20,18,16,.06)', color: INK }}><layer.Icon size={18} /></span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'rgba(20,18,16,.66)' }}>{String(i + 1).padStart(2, '0')} · {layer.title}</p>
          <p className="text-[15px] sm:text-[17px] font-semibold truncate" style={{ color: INK }}>{layer.body}</p>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function XRay() {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const rx = useTransform(scrollYProgress, [0.12, 0.42, 0.8, 0.9], [0, 56, 56, 0]);
  const rz = useTransform(scrollYProgress, [0.12, 0.42, 0.8, 0.9], [0, -34, -34, 0]);
  const stampScale = useTransform(scrollYProgress, [0.9, 0.95], [2.6, 1]);
  const stampOpacity = useTransform(scrollYProgress, [0.9, 0.93], [0, 1]);
  const scan = useTransform(scrollYProgress, [0.05, 0.2], ['-20%', '110%']);
  const scanOpacity = useTransform(scrollYProgress, [0.04, 0.06, 0.18, 0.21], [0, 1, 1, 0]);
  const copy = [
    useTransform(scrollYProgress, [0.1, 0.2], [0, 1]),
    useTransform(scrollYProgress, [0.5, 0.58], [0, 1]),
  ];
  return (
    <section ref={ref} data-nav-dark className="relative" style={{ height: reduce ? 'auto' : '340vh', background: INK }}>
      <div className={`${reduce ? 'py-24' : 'sticky top-0 h-screen'} overflow-hidden flex items-center`}>
        <div className="w-full max-w-7xl mx-auto px-6 sm:px-10 grid lg:grid-cols-[1fr_1.1fr] gap-12 items-center">
          <div style={{ color: PAPER }}>
            <p className="text-[13px] font-semibold uppercase tracking-[0.2em] opacity-70">01 — X-ray vision</p>
            <h2 className="mt-5 text-[48px] sm:text-[88px] leading-[0.9] font-bold tracking-[-0.045em]">
              Every mail,<br /><span style={{ ...serif, fontStyle: 'italic', color: SAFFRON }}>taken apart.</span>
            </h2>
            <motion.p style={{ opacity: copy[0] }} className="mt-6 max-w-md text-[18px] leading-relaxed opacity-80">
              Who really sent it. Where every link really goes. What it actually wants from you, and by when.
            </motion.p>
            <motion.p style={{ opacity: copy[1] }} className="mt-4 max-w-md text-[18px] leading-relaxed" >
              <span style={{ color: SAFFRON }}>Real?</span> It lands on your Today list. <span style={{ color: CORAL }}>Fake?</span> It gets a red warning, with the reasons in plain words.
            </motion.p>
          </div>
          <div className="relative h-[380px] sm:h-[460px]" style={{ perspective: 1600 }}>
            <motion.div style={{ rotateX: rx, rotateZ: rz, transformStyle: 'preserve-3d' }} className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[260px] sm:h-[300px] mx-auto max-w-[520px]">
              {LAYERS.map((l, i) => <Layer key={l.title} layer={l} i={i} progress={scrollYProgress} />)}
              <motion.div style={{ top: scan, opacity: scanOpacity }} className="absolute inset-x-0 h-16 pointer-events-none" aria-hidden>
                <div className="w-full h-full" style={{ background: `linear-gradient(transparent, ${SAFFRON}55, transparent)` }} />
              </motion.div>
            </motion.div>
            <motion.div style={{ scale: stampScale, opacity: stampOpacity, rotate: -9, borderColor: SAFFRON }}
              className="absolute right-2 sm:right-6 -bottom-6 sm:-bottom-4 rounded-2xl border-[3px] px-5 py-3 text-center"
              aria-hidden>
              <div style={{ color: SAFFRON }} className="flex items-center gap-2 text-[15px] sm:text-[18px] font-extrabold uppercase tracking-[0.12em]">
                <Check size={20} strokeWidth={3} /> On your Today list
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
