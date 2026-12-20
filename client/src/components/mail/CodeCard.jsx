import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Copy, Check, X, KeyRound } from 'lucide-react';

// One-time codes (OTP) that arrived in the last 20 minutes: shown on every screen with a Copy
// button and a countdown, then gone (the mail itself stays in Noise). Never sent outside the app.
const HIDDEN = 'emailbot-codes-hidden';
const readHidden = () => { try { return new Set(JSON.parse(sessionStorage.getItem(HIDDEN) || '[]')); } catch { return new Set(); } };
// Show long codes in groups of three so they're easy to read; Copy always gives the exact code.
const grouped = (code) => (/^\d{6,8}$/.test(code) ? code.replace(/(\d{3})(?=\d)/g, '$1 ') : code);

// Copy, honestly: the modern clipboard first, then the classic way; false if both are blocked.
async function copyText(text) {
  try {
    // Some browsers never answer (page not focused): don't wait more than a second.
    await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 1000))]);
    return true;
  } catch { /* fall through */ }
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

function Code({ c, now, onHide }) {
  const [copied, setCopied] = useState(null); // null | 'ok' | 'manual'
  const codeRef = useRef(null);
  const left = Math.max(0, c.expiresAt - now);
  const mins = Math.ceil(left / 60000);
  const copy = async () => {
    if (await copyText(c.code)) {
      setCopied('ok');
    } else {
      // Blocked: select the code so ⌘C / Ctrl+C copies it.
      const r = document.createRange(); r.selectNodeContents(codeRef.current);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      setCopied('manual');
    }
    setTimeout(() => setCopied(null), 2500);
  };
  return (
    <motion.div layout initial={{ opacity: 0, x: 40, scale: 0.96 }} animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 40, scale: 0.96, transition: { duration: 0.25 } }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className="w-[300px] rounded-2xl glass glass-edge !bg-surface/95 shadow-pop p-4">
      <div className="flex items-center gap-2">
        <span className="w-7 h-7 rounded-lg bg-brand-soft text-brand-ink flex items-center justify-center"><KeyRound size={14} /></span>
        <p className="flex-1 min-w-0 text-xs text-ink-3 truncate">Code from <span className="font-semibold text-ink-2">{c.service}</span></p>
        <button onClick={() => onHide(c.id)} aria-label="Hide code" className="p-1 rounded-md text-ink-3 hover:text-ink hover:bg-raised"><X size={14} /></button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <p ref={codeRef} className="flex-1 font-mono text-[28px] leading-none font-bold tracking-[0.06em] text-ink tabular-nums select-all">{grouped(c.code)}</p>
        <button onClick={copy}
          className={`h-9 px-3 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition ${copied ? 'bg-sunken text-ink-2' : 'bg-brand text-on-brand hover:bg-brand-hover'}`}>
          {copied === 'ok' ? <><Check size={15} /> Copied</> : copied === 'manual' ? 'Press ⌘C' : <><Copy size={15} /> Copy</>}
        </button>
      </div>
      <div className="mt-3 h-1 rounded-full bg-sunken overflow-hidden">
        <div className="h-full rounded-full bg-brand/70 transition-[width] duration-1000" style={{ width: `${(left / (20 * 60000)) * 100}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] text-ink-3">Disappears in {mins} min{mins === 1 ? '' : 's'}. Never shared outside EmailBot.</p>
    </motion.div>
  );
}

export default function CodeCard({ codes = [] }) {
  const [now, setNow] = useState(() => Date.now());
  const [hidden, setHidden] = useState(readHidden);
  // A light clock (every 10 s) for the countdown and to drop expired codes.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(t);
  }, []);
  const hide = (id) => setHidden((s) => {
    const n = new Set(s).add(id);
    try { sessionStorage.setItem(HIDDEN, JSON.stringify([...n])); } catch { /* private mode */ }
    return n;
  });
  const live = codes.filter((c) => c.expiresAt > now && !hidden.has(c.id));
  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 items-end pointer-events-none [&>*]:pointer-events-auto" aria-live="polite">
      <AnimatePresence>{live.map((c) => <Code key={c.id} c={c} now={now} onHide={hide} />)}</AnimatePresence>
    </div>
  );
}
