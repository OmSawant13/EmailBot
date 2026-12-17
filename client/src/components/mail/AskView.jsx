import { useEffect, useState } from 'react';
import { Sparkles, ArrowLeft, ArrowUp, Info } from 'lucide-react';
import { askInbox } from '../../api';
import { formatReceived } from '../../lib/format';
import { Avatar } from './ThreadList';

// Renders the answer with [n] citations as clickable chips.
function Answer({ text, sources, onOpen }) {
  const parts = text.split(/(\[\d+\])/g);
  return (
    <div className="whitespace-pre-wrap text-[15.5px] leading-[1.7] text-ink">
      {parts.map((p, i) => {
        const m = p.match(/^\[(\d+)\]$/);
        const src = m && sources.find((s) => s.n === Number(m[1]));
        if (!src) return <span key={i}>{p.replace(/\*\*/g, '')}</span>;
        return (
          <button key={i} onClick={() => onOpen(src)} title={src.subject}
            className="mx-0.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-md bg-brand-soft text-brand-ink text-[11px] font-semibold align-[2px] hover:bg-brand hover:text-on-brand transition">
            {src.n}
          </button>
        );
      })}
    </div>
  );
}

function Thinking() {
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-sm text-ink-3">
        <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="w-1.5 h-1.5 rounded-full bg-brand animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />)}</span>
        Reading your mail…
      </p>
      {[0, 1, 2].map((i) => <div key={i} className="h-3.5 rounded bg-sunken animate-pulse" style={{ width: `${92 - i * 18}%` }} />)}
    </div>
  );
}

export default function AskView({ question, onOpen, onBack, onAsk }) {
  const [state, setState] = useState({ loading: true });
  const [follow, setFollow] = useState('');

  useEffect(() => {
    let cancelled = false;
    askInbox(question)
      .then((res) => !cancelled && setState({ ...res }))
      .catch((err) => !cancelled && setState({ error: err.message }));
    return () => { cancelled = true; };
  }, [question]);

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="h-12 shrink-0 flex items-center gap-2 px-2 sm:px-3 border-b border-line">
        <button onClick={onBack} className="p-2 rounded-lg hover:bg-raised text-ink-3 hover:text-ink" aria-label="Back"><ArrowLeft size={17} /></button>
        <span className="text-sm font-medium text-ink-2 flex items-center gap-1.5"><Sparkles size={14} className="text-brand" /> Ask your inbox</span>
      </div>
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="max-w-3xl mx-auto px-4 sm:px-8 py-8 space-y-7">
          <div className="flex justify-end">
            <p className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-brand text-on-brand text-[15px] leading-relaxed">{question}</p>
          </div>

          <div className="flex gap-3 sm:gap-4">
            <div className="w-8 h-8 rounded-xl ai-gradient text-on-ai flex items-center justify-center shrink-0 glow"><Sparkles size={15} /></div>
            <div className="flex-1 min-w-0 pt-1 space-y-6">
              {state.loading && <Thinking />}
              {state.error && <p className="text-sm text-warn">{state.error}</p>}
              {state.answer && (
                <>
                  <Answer text={state.answer} sources={state.sources || []} onOpen={onOpen} />
                  {state.sources?.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3 mb-2.5">Sources</p>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {state.sources.map((s) => (
                          <button key={s.id} onClick={() => onOpen(s)}
                            className="group flex items-start gap-3 p-3 rounded-xl border border-line bg-surface hover:border-brand/40 hover:shadow-soft text-left transition">
                            <span className="mt-0.5 min-w-[20px] h-5 px-1 rounded-md bg-brand-soft text-brand-ink text-[11px] font-semibold flex items-center justify-center">{s.n}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <Avatar name={s.from?.name} email={s.from?.email} size={18} />
                                <span className="truncate text-xs font-medium text-ink-2">{s.from?.name}</span>
                                <span className="ml-auto text-[11px] text-ink-3 shrink-0">{formatReceived(s.date)}</span>
                              </span>
                              <span className="mt-1 block truncate text-sm text-ink group-hover:text-brand-ink">{s.subject}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="flex items-center gap-1.5 text-xs text-ink-3"><Info size={13} /> Answered from your synced mail. Check the sources for anything important.</p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="shrink-0 border-t border-line px-4 py-3">
        <form onSubmit={(e) => { e.preventDefault(); if (follow.trim()) onAsk(follow.trim()); }}
          className="max-w-3xl mx-auto flex items-center gap-2 h-12 pl-4 pr-1.5 rounded-2xl bg-canvas border border-line focus-within:border-brand/50 focus-within:ring-4 focus-within:ring-brand/10 transition">
          <input value={follow} onChange={(e) => setFollow(e.target.value)} placeholder="Ask another question…"
            className="flex-1 min-w-0 bg-transparent text-[15px] text-ink focus:outline-none placeholder:text-ink-3" />
          <button disabled={!follow.trim()} aria-label="Ask" className="w-9 h-9 rounded-xl ai-gradient text-on-ai flex items-center justify-center disabled:opacity-30 hover:brightness-110 transition">
            <ArrowUp size={18} />
          </button>
        </form>
      </div>
    </div>
  );
}
