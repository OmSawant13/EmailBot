import { X, Keyboard } from 'lucide-react';
import { SHORTCUT_GROUPS } from '../../lib/shortcuts';

const SEPARATORS = ['then', 'or', '+'];

// The "?" help sheet.
export function ShortcutsHelp({ onClose }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-[fade_.15s_ease-out]" onClick={onClose}>
      <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto custom-scrollbar bg-surface border border-line rounded-3xl shadow-pop p-6 sm:p-8 animate-[pop_.2s_ease-out]"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 mb-6">
          <span className="w-9 h-9 rounded-xl bg-brand-soft text-brand flex items-center justify-center"><Keyboard size={18} /></span>
          <h2 className="text-lg font-semibold tracking-tight text-ink">Keyboard shortcuts</h2>
          <button onClick={onClose} className="ml-auto p-2 rounded-lg hover:bg-raised text-ink-3" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="grid sm:grid-cols-2 gap-x-10 gap-y-6">
          {SHORTCUT_GROUPS.map((g) => (
            <div key={g.title}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3 mb-2.5">{g.title}</p>
              <ul className="space-y-2">
                {g.keys.map(([k, label]) => (
                  <li key={k} className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-ink-2">{label}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {(k === '/' ? ['/'] : k.split(' ').filter((p) => p !== '/')).map((part, i) => (SEPARATORS.includes(part)
                        ? <span key={i} className="text-[11px] text-ink-3">{part}</span>
                        : <kbd key={i} className="min-w-[24px] h-6 px-1.5 inline-flex items-center justify-center rounded-md border border-line border-b-2 bg-raised text-[11px] font-medium font-sans text-ink-2">{part}</kbd>))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
