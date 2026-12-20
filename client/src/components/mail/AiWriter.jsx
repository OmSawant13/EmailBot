import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, Loader2, X, RotateCcw, Check } from 'lucide-react';
import { aiWrite, aiRefine } from '../../api';

const CHANGES = [
  { id: 'shorter', label: 'Shorter' },
  { id: 'polite', label: 'More polite' },
  { id: 'formal', label: 'More formal' },
  { id: 'hinglish', label: 'Hinglish' },
];

// "Write with AI" inside the composer: describe the email in one line → 3 drafts → pick one →
// adjust it (shorter, more polite…). Only ever fills the composer; sending is always the user's call.
// mode: 'new' | 'reply' | 'forward'; context: the mail being answered (plain text).
// The panel's memory (request, drafts, history) is owned by the composer (`memory`), so it survives
// switching to full screen and back. Shape: { instruction, options, applied, history }.

export default function AiWriter({ mode = 'new', to, subject, body, context, onApply, onClose, wide, memory, setMemory }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { instruction, options, applied, history } = memory;
  const set = (patch) => setMemory((m) => ({ ...m, ...(typeof patch === 'function' ? patch(m) : patch) }));
  const setInstruction = (v) => set({ instruction: v });
  const setOptions = (v) => set({ options: v });
  const setApplied = (v) => set({ applied: v });
  const setHistory = (fn) => set((m) => ({ history: fn(m.history) }));

  const write = async () => {
    if (!instruction.trim()) return;
    setBusy('write'); setError(''); setOptions(null);
    try {
      const r = await aiWrite({ instruction, mode, to, subject, context });
      setOptions(r.options);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  const use = (o) => {
    setHistory((h) => [...h, { subject, body }]);
    onApply({ subject: o.subject, body: o.body });
    setApplied(true);
    setOptions(null);
  };
  const change = async (how) => {
    if (!body.trim()) return;
    setBusy(how); setError('');
    try {
      const r = await aiRefine({ body, subject, how, mode, context });
      setHistory((h) => [...h, { subject, body }]);
      onApply(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    onApply(prev);
  };

  const placeholder = mode === 'reply'
    ? 'How should you reply? e.g. "Say yes and ask for the agenda"'
    : 'What should this email say? e.g. "Ask my manager for leave on 24–26 Dec for a family function"';

  return (
    <div className="border-b border-line bg-brand-soft/40 px-4 py-3">
      <div className="flex items-center gap-2 mb-2">
        <Sparkles size={15} className="text-brand-ink" />
        <span className="text-xs font-semibold uppercase tracking-wider text-brand-ink">Write with AI</span>
        <span className="text-xs text-ink-3">· drafts only, you always send</span>
        <button onClick={onClose} className="ml-auto p-1 rounded-md text-ink-3 hover:text-ink hover:bg-raised" aria-label="Close AI writer"><X size={14} /></button>
      </div>

      {!applied && (
        <div className="flex gap-2">
          <input value={instruction} onChange={(e) => setInstruction(e.target.value)} autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); write(); } }}
            placeholder={placeholder}
            className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-line bg-surface text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:border-brand" />
          <button onClick={write} disabled={busy === 'write' || !instruction.trim()}
            className="h-10 px-4 rounded-xl bg-brand text-on-brand text-sm font-semibold hover:bg-brand-hover disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0">
            {busy === 'write' ? <><Loader2 size={15} className="animate-spin" /> Writing…</> : options ? 'Rewrite' : 'Write'}
          </button>
        </div>
      )}

      {busy === 'write' && (
        <div className={`mt-3 grid gap-2 ${wide ? 'sm:grid-cols-3' : ''}`}>
          {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-surface/80 animate-pulse" />)}
        </div>
      )}

      <AnimatePresence>
        {options && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className={`mt-3 grid gap-2 ${wide ? 'sm:grid-cols-3' : ''} ${wide ? '' : 'max-h-[260px] overflow-y-auto custom-scrollbar pr-1'}`}>
            {options.map((o, i) => (
              <motion.button key={o.style} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}
                onClick={() => use(o)}
                className="group text-left rounded-xl border border-line bg-surface p-3 hover:border-brand hover:shadow-lift transition">
                <span className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-ink">{o.style}</span>
                  <span className="ml-auto text-xs font-semibold text-ink-3 group-hover:text-brand-ink inline-flex items-center gap-1"><Check size={12} /> Use this</span>
                </span>
                {o.subject && <p className="mt-1 text-sm font-semibold text-ink line-clamp-1">{o.subject}</p>}
                <p className={`mt-1 text-[13px] leading-snug text-ink-2 whitespace-pre-line ${wide ? 'line-clamp-[9]' : 'line-clamp-4'}`}>{o.body}</p>
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {applied && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-ink-3 mr-1">Change it:</span>
          {CHANGES.map((c) => (
            <button key={c.id} onClick={() => change(c.id)} disabled={Boolean(busy)}
              className="h-8 px-3 rounded-full border border-line bg-surface text-xs font-semibold text-ink-2 hover:text-ink hover:border-line-strong disabled:opacity-50 inline-flex items-center gap-1.5">
              {busy === c.id && <Loader2 size={12} className="animate-spin" />}{c.label}
            </button>
          ))}
          {history.length > 0 && (
            <button onClick={undo} disabled={Boolean(busy)} className="h-8 px-3 rounded-full text-xs font-semibold text-ink-3 hover:text-ink inline-flex items-center gap-1.5">
              <RotateCcw size={12} /> Undo
            </button>
          )}
          <button onClick={() => { setApplied(false); setOptions(null); }} className="ml-auto h-8 px-3 rounded-full text-xs font-semibold text-ink-3 hover:text-ink">New drafts</button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-warn">{error}</p>}
    </div>
  );
}
