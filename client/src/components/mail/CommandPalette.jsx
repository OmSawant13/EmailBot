import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Sparkles, CornerDownLeft, ArrowRight } from 'lucide-react';

// ⌘K: one box to jump anywhere, run an action, search mail or ask the AI.
// commands: [{ id, label, group, icon, hint?, keywords?, run }]
export default function CommandPalette({ commands, onSearch, onAsk, onClose }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    const matched = t
      ? commands.filter((c) => `${c.label} ${c.keywords || ''} ${c.group}`.toLowerCase().includes(t))
      : commands;
    const extra = q.trim()
      ? [
        { id: 'ask', group: 'Ask', label: `Ask: “${q.trim()}”`, icon: Sparkles, ai: true, run: () => onAsk(q.trim()) },
        { id: 'search', group: 'Search', label: `Search mail for “${q.trim()}”`, icon: Search, run: () => onSearch(q.trim()) },
      ]
      : [];
    // A question goes first as "Ask"; otherwise matching commands first.
    return /\?$|^(what|when|which|who|how|kya|kab|kaun)\b/i.test(q.trim()) ? [...extra, ...matched] : [...matched, ...extra];
  }, [q, commands, onAsk, onSearch]);

  const selected = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const run = (item) => { if (!item) return; onClose(); item.run(); };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(items[selected]); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  let lastGroup = null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-start justify-center p-4 pt-[12vh] animate-[fade_.12s_ease-out]" onClick={onClose}>
      <div className="w-full max-w-xl bg-surface border border-line rounded-2xl shadow-pop overflow-hidden animate-[pop_.16s_ease-out]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-4 h-14 border-b border-line">
          <Search size={18} className="text-ink-3" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKeyDown}
            placeholder="Type a command, search, or ask a question…"
            className="flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-3 focus:outline-none" />
          <kbd className="text-[10px] font-sans font-medium text-ink-3 border border-line rounded px-1.5 py-0.5">ESC</kbd>
        </div>
        <ul ref={listRef} className="max-h-[52vh] overflow-y-auto custom-scrollbar p-2">
          {items.length === 0 && <li className="px-3 py-8 text-center text-sm text-ink-3">Nothing matches.</li>}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            const Icon = item.icon;
            return (
              <li key={item.id}>
                {header && <p className="px-3 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{header}</p>}
                <button data-idx={i} onMouseMove={() => setActive(i)} onClick={() => run(item)}
                  className={`w-full flex items-center gap-3 h-10 px-3 rounded-lg text-sm text-left transition-colors
                    ${i === selected ? 'bg-select text-ink' : 'text-ink-2'}`}>
                  {item.ai
                    ? <span className="w-6 h-6 rounded-md ai-gradient flex items-center justify-center"><Icon size={13} className="text-on-ai" /></span>
                    : <Icon size={17} className={item.iconClass || 'text-ink-3'} />}
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.hint && <kbd className="text-[11px] font-sans text-ink-3">{item.hint}</kbd>}
                  {i === selected && (item.ai || item.id === 'search' ? <CornerDownLeft size={14} className="text-ink-3" /> : <ArrowRight size={14} className="text-ink-3" />)}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-4 px-4 h-9 border-t border-line text-[11px] text-ink-3">
          <span><kbd className="font-sans">↑↓</kbd> to move</span>
          <span><kbd className="font-sans">↵</kbd> to run</span>
          <span className="ml-auto flex items-center gap-1"><Sparkles size={11} className="text-brand" /> End with “?” to ask AI</span>
        </div>
      </div>
    </div>
  );
}
