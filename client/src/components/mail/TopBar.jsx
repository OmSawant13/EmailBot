import { useState, useRef, useEffect } from 'react';
import { PALETTES } from '../../lib/theme';
import { Menu, Search, Sparkles, X, LogOut, Unplug, ListChecks, Keyboard, Sun, Moon, Monitor, Command, History } from 'lucide-react';
import { recent, forget } from '../../lib/recent';

// A question ("…?" or starting with a question word) goes to Ask; anything else is a Gmail search.
const isQuestion = (t) => /\?$/.test(t)
  || /^(what|when|where|which|who|why|how|is|are|do|does|did|can|kya|kab|kaun|kaha|kitna|kitne|kaise)\b/i.test(t);

export function Logo({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      {/* The EmailBot logo: white mark on black. */}
      <img src="/brand/logo-app.svg" alt="" className="w-8 h-8 rounded-[9px]" />
      {!compact && <span className="text-[19px] font-semibold tracking-tight text-ink">EmailBot</span>}
    </div>
  );
}

const THEMES = [{ id: 'system', icon: Monitor, label: 'Auto' }, { id: 'light', icon: Sun, label: 'Light' }, { id: 'dark', icon: Moon, label: 'Dark' }];

export default function TopBar({
  className = '', user, gmailEmail, initialQuery, theme, onTheme, colors, onColors, onSearch, onAsk, onToggleSidebar, onEditSections, onShortcuts, onPalette, onDisconnect, onLogout, onHome,
}) {
  const [q, setQ] = useState(initialQuery || '');
  const [menu, setMenu] = useState(false);
  const [history, setHistory] = useState(null); // recent searches + questions, shown on focus
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const submit = (e) => {
    e.preventDefault();
    const t = q.trim();
    if (!t) return;
    if (isQuestion(t) && !t.includes(':')) onAsk(t); else onSearch(t);
    e.target.querySelector('input')?.blur();
  };
  const question = q.trim() && isQuestion(q.trim()) && !q.includes(':');

  return (
    <header className={`h-16 shrink-0 flex items-center gap-2 px-2 sm:px-3 ${className}`}>
      <button onClick={onToggleSidebar} className="lg:hidden p-2.5 rounded-full hover:bg-raised text-ink-2" aria-label="Main menu">
        <Menu size={20} />
      </button>
      <button onClick={onHome} className="lg:hidden rounded-lg active:scale-[.98]" aria-label="EmailBot: go to Today"><Logo compact /></button>

      <form onSubmit={submit} className="flex-1 max-w-[720px] relative group ml-1 sm:ml-2">
        <Search size={18} className="absolute z-10 left-4 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
        <input
          id="search-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }}
          onFocus={() => setHistory([...recent('search').map((t) => ({ t, ask: false })), ...recent('ask').map((t) => ({ t, ask: true }))].slice(0, 8))}
          onBlur={() => setTimeout(() => setHistory(null), 150)}
          autoComplete="off"
          placeholder="Search or ask anything"
          className="glass glass-edge w-full h-11 pl-11 pr-32 rounded-2xl text-[15px] text-ink placeholder:text-ink-3
            focus:outline-none focus:border-brand/50 focus:ring-4 focus:ring-brand/15 transition"
        />
        {history?.length > 0 && !q.trim() && (
          <div className="absolute z-40 left-0 right-0 top-[calc(100%+6px)] rounded-2xl border border-line bg-surface shadow-pop p-1.5 animate-[fade_.12s_ease-out]">
            <div className="flex items-center justify-between px-2.5 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
              Recent
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { forget('search'); forget('ask'); setHistory([]); }}
                className="normal-case tracking-normal font-medium hover:text-ink-2">Clear</button>
            </div>
            {history.map(({ t, ask }) => (
              <button key={`${ask}-${t}`} type="button" onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setQ(t); setHistory(null); document.getElementById('search-input')?.blur(); (ask ? onAsk : onSearch)(t); }}
                className="w-full flex items-center gap-3 h-9 px-2.5 rounded-lg text-sm text-ink-2 hover:bg-raised hover:text-ink text-left">
                {ask ? <Sparkles size={15} className="text-ink-3 shrink-0" /> : <History size={15} className="text-ink-3 shrink-0" />}
                <span className="truncate">{t}</span>
              </button>
            ))}
          </div>
        )}
        <div className="absolute z-10 right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {q ? (
            <button type="button" onClick={() => setQ('')} className="p-1.5 rounded-lg hover:bg-raised text-ink-3" aria-label="Clear search"><X size={16} /></button>
          ) : (
            <button type="button" onClick={onPalette} title="Command palette"
              className="hidden sm:flex items-center gap-0.5 h-7 px-1.5 rounded-md border border-line text-[11px] font-medium text-ink-3 hover:text-ink-2 hover:bg-raised">
              <Command size={11} />K
            </button>
          )}
          <button
            type="button"
            onClick={() => q.trim() && onAsk(q.trim())}
            title="Ask your inbox: AI answers from your mail"
            disabled={!q.trim()}
            className={`flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition
              ${q.trim() ? 'ai-gradient text-on-ai glow hover:brightness-110' : 'bg-raised text-ink-3'}
              ${question ? 'ring-2 ring-brand/40' : ''}`}
          >
            <Sparkles size={14} /> Ask
          </button>
        </div>
      </form>

      <div className="flex items-center gap-1 ml-auto relative" ref={menuRef}>
        <button onClick={() => setMenu((m) => !m)} className="p-1 rounded-full hover:bg-raised transition" aria-label="Account and settings">
          {user.photoURL
            ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-8 h-8 rounded-full ring-2 ring-surface" />
            : <div className="w-8 h-8 rounded-full ai-gradient text-on-ai flex items-center justify-center text-sm font-semibold">{(user.displayName || '?')[0]}</div>}
        </button>
        {menu && (
          <div className="absolute right-0 top-12 z-50 w-72 rounded-2xl bg-surface shadow-pop border border-line p-1.5 text-sm animate-[pop_.15s_ease-out]">
            <div className="px-3 py-3 flex items-center gap-3">
              {user.photoURL
                ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-full" />
                : <div className="w-10 h-10 rounded-full ai-gradient text-on-ai flex items-center justify-center font-semibold">{(user.displayName || '?')[0]}</div>}
              <div className="min-w-0">
                <p className="font-medium text-ink truncate">{user.displayName}</p>
                <p className="text-ink-3 text-xs truncate">{gmailEmail}</p>
              </div>
            </div>
            <div className="mx-1.5 mb-1.5 p-1 grid grid-cols-3 gap-1 rounded-xl bg-sunken">
              {THEMES.map(({ id, icon: Icon, label }) => (
                <button key={id} onClick={() => onTheme(id)}
                  className={`flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-medium transition
                    ${theme === id ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink-2'}`}>
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
            <div className="px-3 pt-1 pb-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3 mb-2">Colors</p>
              <div className="flex flex-wrap items-center gap-2">
                {PALETTES.map((p) => (
                  <button key={p.id} onClick={() => onColors(p.id)} title={p.name} aria-label={`${p.name} colors`}
                    className={`relative w-9 h-9 rounded-full transition hover:scale-110 ${colors === p.id ? 'ring-2 ring-offset-2 ring-ink ring-offset-surface' : ''}`}
                    style={{ background: `conic-gradient(from 200deg, ${p.swatch[0]}, ${p.swatch[1]}, ${p.swatch[2]}, ${p.swatch[0]})` }} />
                ))}
              </div>
            </div>
            <div className="h-px bg-line mx-2 my-1" />
            <MenuItem icon={ListChecks} onClick={() => { setMenu(false); onEditSections(); }}>Edit sections</MenuItem>
            <MenuItem icon={Keyboard} hint="?" onClick={() => { setMenu(false); onShortcuts(); }}>Keyboard shortcuts</MenuItem>
            <MenuItem icon={Command} hint="⌘K" onClick={() => { setMenu(false); onPalette(); }}>Command palette</MenuItem>
            <div className="h-px bg-line mx-2 my-1" />
            <MenuItem icon={Unplug} onClick={() => { setMenu(false); onDisconnect(); }}>Disconnect Gmail</MenuItem>
            <MenuItem icon={LogOut} onClick={() => { setMenu(false); onLogout(); }}>Sign out</MenuItem>
          </div>
        )}
      </div>
    </header>
  );
}

function MenuItem({ icon: Icon, children, hint, onClick }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-3 h-9 rounded-lg hover:bg-raised text-ink-2 hover:text-ink text-left transition">
      <Icon size={16} className="text-ink-3" /> <span className="flex-1">{children}</span>
      {hint && <kbd className="text-[11px] font-sans text-ink-3">{hint}</kbd>}
    </button>
  );
}
