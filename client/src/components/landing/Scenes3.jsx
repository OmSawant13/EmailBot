import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, ArrowUpRight } from 'lucide-react';
import { INK, SAFFRON, serif, ease } from './tokens';

// ================================================================== built by
// Everything about the developer lives here, so it's easy to edit.
// Only facts the developer confirmed; nothing invented. Add LinkedIn / portfolio / photo when ready.
const DEV = {
  name: 'Om Sawant',
  role: 'Developer, building AI products',
  initials: 'OS',
  photo: null, // e.g. '/brand/om.jpg'
  story: [
    'Every time I opened my inbox I saw everything in one long line, and had to dig for the mail that actually mattered.',
    'A deadline, an interview, a fee, always buried under promotions.',
  ],
  highlight: 'So I built the inbox I wanted: one that reads everything and tells me what matters.',
  links: [
    { label: 'GitHub', href: 'https://github.com/OmSawant13' },
    // { label: 'LinkedIn', href: 'https://www.linkedin.com/in/…' },
    { label: 'Portfolio', href: 'https://omsawant13.github.io/OmSawantPortfolio/' },
  ],
};

export function BuiltBy() {
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-28">
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>09 — Built by</p>
      <div className="mt-10 grid lg:grid-cols-[1fr_1.15fr] gap-12 items-start">
        <motion.h2 initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.9, ease }}
          className="text-[44px] sm:text-[76px] leading-[0.92] font-bold tracking-[-0.045em]" style={{ color: INK }}>
          One person,<br /><span style={{ ...serif, fontStyle: 'italic', fontWeight: 400 }}>tired of digging.</span>
        </motion.h2>

        <motion.div initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.9, delay: 0.1, ease }}
          className="relative rounded-[32px] p-7 sm:p-9" style={{ background: '#fffdf8', boxShadow: '0 1px 0 rgba(20,18,16,.06), 0 30px 60px -36px rgba(20,18,16,.35)' }}>
          <div className="flex items-center gap-4">
            {DEV.photo ? (
              <img src={DEV.photo} alt={DEV.name} className="w-16 h-16 rounded-full object-cover" />
            ) : (
              <span className="w-16 h-16 rounded-full flex items-center justify-center text-[22px] font-bold" style={{ background: INK, color: SAFFRON }}>{DEV.initials}</span>
            )}
            <div>
              <p className="text-[26px] leading-tight" style={{ ...serif, color: INK }}>{DEV.name}</p>
              <p className="text-[14px]" style={{ color: 'rgba(20,18,16,.6)' }}>{DEV.role}</p>
            </div>
          </div>

          <div className="mt-6 space-y-3 text-[17px] sm:text-[18px] leading-relaxed" style={{ color: 'rgba(20,18,16,.78)' }}>
            {DEV.story.map((line) => <p key={line}>{line}</p>)}
            <p className="font-semibold" style={{ color: INK }}>
              <span className="px-1 bg-no-repeat bg-[position:0_88%] bg-[length:100%_62%]" style={{ backgroundImage: `linear-gradient(${SAFFRON}, ${SAFFRON})` }}>{DEV.highlight}</span>
            </p>
          </div>

          {DEV.links.length > 0 && (
            <div className="mt-7 pt-6 border-t flex flex-wrap gap-3" style={{ borderColor: 'rgba(20,18,16,.1)' }}>
              {DEV.links.map((l) => (
                <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" data-cursor="Open"
                  className="group inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-[14px] font-semibold transition-colors hover:text-[#f3efe6]"
                  style={{ background: 'rgba(20,18,16,.06)', color: INK }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = INK; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(20,18,16,.06)'; }}>
                  {l.label} <ArrowUpRight size={15} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </a>
              ))}
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
}

// ================================================================== FAQ
// Honest answers to what stops people from clicking "Continue with Google".
const FAQ = [
  ['Is my mail safe?', 'EmailBot keeps a copy of your recent mail in its database so sorting, search and answers are instant. The content of your mail (subjects, text, previews) is stored encrypted, so the database alone reveals nothing. To understand a mail, its text is sent to our AI provider; it is never used for ads or sold.'],
  ['How do alerts work?', 'In Settings → Alerts, turn on notifications for your browser or connect Telegram. You get a message when something important arrives, when a task is due today or tomorrow, or when a mail looks like a scam, plus a morning brief at the time you choose. Each mail alerts you once, and one-time codes are never sent anywhere.'],
  ['Does EmailBot change anything in my Gmail?', 'Only when you ask it to: archive, mark as read, snooze, send, or unsubscribe. Sorting into sections happens inside EmailBot; your Gmail folders stay as they are.'],
  ['Can I leave and take my data with me?', 'Yes. Settings → “Delete my data and disconnect” removes everything EmailBot stored, in one click. Your Gmail itself is not touched.'],
  ['Why does Google show an “unverified app” warning?', 'EmailBot is new and still going through Google’s review. Until then, Google shows that screen. Click “Advanced” → “Go to EmailBot” to continue.'],
  ['Is it free?', 'Yes, while EmailBot is in early access.'],
  ['Which email accounts work?', 'Gmail and Google Workspace accounts, for now.'],
];

function Item({ q, a, open, onToggle }) {
  return (
    <div className="border-t" style={{ borderColor: 'rgba(20,18,16,.15)' }}>
      <button onClick={onToggle} aria-expanded={open} data-cursor={open ? 'Close' : 'Open'}
        className="w-full py-6 flex items-center gap-6 text-left">
        <span className="flex-1 text-[21px] sm:text-[28px] font-semibold tracking-[-0.02em]" style={{ color: INK }}>{q}</span>
        <motion.span animate={{ rotate: open ? 45 : 0, background: open ? SAFFRON : 'rgba(20,18,16,.06)' }} transition={{ duration: 0.3, ease }}
          className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center" style={{ color: INK }}>
          <Plus size={20} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
            <p className="pb-7 pr-16 max-w-3xl text-[17px] sm:text-[19px] leading-relaxed" style={{ color: 'rgba(20,18,16,.7)' }}>{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section className="max-w-6xl mx-auto px-6 sm:px-10 py-24">
      <p className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>10 — Questions</p>
      <h2 className="mt-5 mb-10 text-[44px] sm:text-[76px] leading-[0.92] font-bold tracking-[-0.045em]" style={{ color: INK }}>
        Fair <span style={{ ...serif, fontStyle: 'italic', fontWeight: 400 }}>questions.</span>
      </h2>
      <div className="border-b" style={{ borderColor: 'rgba(20,18,16,.15)' }}>
        {FAQ.map(([q, a], i) => <Item key={q} q={q} a={a} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} />)}
      </div>
    </section>
  );
}

