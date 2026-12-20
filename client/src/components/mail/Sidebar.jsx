import { useState } from 'react';
import { Logo } from './TopBar';
import { PenLine, Sun, Sparkles, Inbox, Star, Send, File as FileIcon, ShieldAlert, Trash2, Mails, ChevronDown, Settings2, Clock, CalendarClock, CalendarDays, Settings, Loader2, CheckCircle2 } from 'lucide-react';
import { ago } from '../../lib/time';

const PRIMARY = [
  { key: 'inbox', label: 'Inbox', icon: Inbox },
  { key: 'starred', label: 'Starred', icon: Star },
  { key: 'sent', label: 'Sent', icon: Send },
  { key: 'drafts', label: 'Drafts', icon: FileIcon },
];
const MORE = [
  { key: 'all', label: 'All Mail', icon: Mails },
  { key: 'spam', label: 'Spam', icon: ShieldAlert },
  { key: 'trash', label: 'Trash', icon: Trash2 },
];

function Item({ icon: Icon, label, active, count, tone, iconClass = '', onClick }) {
  return (
    <button
      onClick={onClick}
      className={`group w-full h-9 flex items-center gap-3 pl-3 pr-2.5 rounded-lg text-[14px] transition-colors ${
        active ? 'glass glass-edge text-ink font-semibold' : 'text-ink-2 hover:bg-raised hover:text-ink border border-transparent'}`}
    >
      <Icon size={17} strokeWidth={active ? 2.3 : 1.9} className={active ? 'text-brand' : iconClass || 'text-ink-3 group-hover:text-ink-2'} />
      <span className="flex-1 text-left truncate">{label}</span>
      {count > 0 && (
        <span className={`min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums ${
          tone === 'alert' ? 'bg-brand-soft text-brand-ink' : tone === 'muted' ? 'text-ink-3 font-medium' : active ? 'bg-brand text-on-brand' : 'bg-sunken text-ink-2'}`}>
          {count > 999 ? '999+' : count}
        </span>
      )}
    </button>
  );
}

// What's happening in the background, in one quiet line (so half-filled sections don't look broken).
function SyncStatus({ status }) {
  if (!status) return null;
  const task = status.tasks?.[0];
  return (
    <div className="px-3 pt-2 pb-1 text-[11px] leading-snug text-ink-3" aria-live="polite">
      {task ? (
        <span className="flex items-center gap-1.5">
          <Loader2 size={12} className="animate-spin shrink-0" />
          <span className="truncate">{task.label}{task.total ? ` ${task.done}/${task.total}` : '…'}</span>
        </span>
      ) : (
        <span className="flex items-center gap-1.5">
          <CheckCircle2 size={12} className="shrink-0" />
          <span className="truncate">Up to date{status.lastSyncAt ? ` · checked ${ago(status.lastSyncAt)}` : ''}</span>
        </span>
      )}
      {status.mails > 0 && <span className="block pl-[18px] tabular-nums">{status.mails.toLocaleString()} mails on this device</span>}
    </div>
  );
}

function Heading({ children, action }) {
  return (
    <div className="flex items-center justify-between pl-3 pr-1 mt-5 mb-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</span>
      {action}
    </div>
  );
}

// view: { type: 'today' | 'folder' | 'section' | 'search' | 'ask', ... }
// ---------------------------------------------------------------- resizable width (desktop)
const WIDTH_KEY = 'emailbot-sidebar-width';
const DEFAULT_W = 260;
const MIN_W = 210;
const MAX_W = 380;
const clampW = (w) => Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
function useSidebarWidth() {
  const [w, setW] = useState(() => {
    try { const v = Number(localStorage.getItem(WIDTH_KEY)); return v ? clampW(v) : DEFAULT_W; } catch { return DEFAULT_W; }
  });
  const set = (next) => {
    const v = clampW(next);
    setW(v);
    try { localStorage.setItem(WIDTH_KEY, String(v)); } catch { /* private mode */ }
  };
  return [w, set];
}

// The sidebar's right edge: drag to resize, double-click to reset, ← / → with the keyboard.
function ResizeHandle({ width, setWidth }) {
  const startDrag = (e) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width;
    const move = (ev) => setWidth(w0 + ev.clientX - x0);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none'; // no text gets selected while dragging
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div role="separator" aria-orientation="vertical" aria-label="Resize sidebar" aria-valuemin={MIN_W} aria-valuemax={MAX_W} aria-valuenow={width}
      tabIndex={0} title="Drag to resize · double-click to reset"
      onPointerDown={startDrag} onDoubleClick={() => setWidth(DEFAULT_W)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); setWidth(width - 16); }
        if (e.key === 'ArrowRight') { e.preventDefault(); setWidth(width + 16); }
      }}
      className="hidden lg:block relative z-30 w-2 -ml-1 -mr-1 shrink-0 cursor-col-resize group focus:outline-none">
      <span className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[3px] rounded-full bg-transparent group-hover:bg-brand/50 group-focus-visible:bg-brand/70 group-active:bg-brand transition-colors" />
    </div>
  );
}

export default function Sidebar({
  open, view, sections, sectionsById, counts, inboxUnread, todayCount, subsections = {}, sectionStats = {}, onNavigate, onCompose, onEditSections,
  status, snoozedCount = 0, scheduledCount = 0,
}) {
  const [showMore, setShowMore] = useState(false);
  const is = (type, key) => view.type === type && (view.folder === key || view.id === key || type === 'today');
  const [width, setWidth] = useSidebarWidth();

  return (
    <>
    <nav style={{ width: `min(${width}px, 85vw)` }}
      className={`${open ? 'flex animate-[rise_.2s_ease-out]' : 'hidden'} lg:flex flex-col shrink-0 px-3 pb-4 overflow-y-auto custom-scrollbar
      fixed lg:relative inset-y-0 left-0 z-40 lg:z-20 h-full bg-sidebar border-r border-line shadow-pop lg:shadow-none pt-3 lg:pt-0`}>
      <div className="hidden lg:flex h-16 shrink-0 items-center px-1">
        <button onClick={() => onNavigate({ type: 'today' })} title="Go to Today" aria-label="EmailBot: go to Today"
          className="rounded-xl -mx-1 px-1 py-1 hover:opacity-80 active:scale-[.98] transition">
          <Logo />
        </button>
      </div>
      <button onClick={onCompose}
        className="group mb-5 shrink-0 flex items-center gap-3 h-12 pl-4 pr-5 rounded-2xl ai-gradient text-on-ai text-[14px] font-semibold glow hover:brightness-110 hover:-translate-y-px transition active:scale-[.98] w-fit">
        <PenLine size={18} /> Compose
        <kbd className="ml-2 text-[10px] font-sans font-medium px-1.5 py-0.5 rounded bg-black/10 text-on-ai/80">C</kbd>
      </button>

      <div className="space-y-0.5">
        <Item icon={Sun} label="Today" active={is('today')} count={todayCount} tone="alert" iconClass="dot-3"
          onClick={() => onNavigate({ type: 'today' })} />
        <Item icon={Sparkles} label="Important" active={view.type === 'section' && view.id === 'important'} count={counts.important || 0}
          onClick={() => onNavigate({ type: 'section', id: 'important' })} />
        <Item icon={CalendarDays} label="Calendar" active={view.type === 'calendar'} onClick={() => onNavigate({ type: 'calendar' })} />
        {PRIMARY.map((f) => (
          <Item key={f.key} icon={f.icon} label={f.label} active={is('folder', f.key)}
            count={f.key === 'inbox' ? inboxUnread : 0} onClick={() => onNavigate({ type: 'folder', folder: f.key })} />
        ))}
        <Item icon={Clock} label="Snoozed" active={view.type === 'snoozed'} count={snoozedCount} tone="muted" onClick={() => onNavigate({ type: 'snoozed' })} />
        <Item icon={CalendarClock} label="Scheduled" active={view.type === 'scheduled'} count={scheduledCount} tone="muted" onClick={() => onNavigate({ type: 'scheduled' })} />
        <button onClick={() => setShowMore((m) => !m)} className="w-full h-9 flex items-center gap-3 pl-3 rounded-lg text-[14px] text-ink-3 hover:bg-raised hover:text-ink-2">
          <ChevronDown size={17} className={`transition-transform ${showMore ? 'rotate-180' : ''}`} /> {showMore ? 'Less' : 'More'}
        </button>
        {showMore && MORE.map((f) => (
          <Item key={f.key} icon={f.icon} label={f.label} active={is('folder', f.key)} onClick={() => onNavigate({ type: 'folder', folder: f.key })} />
        ))}
      </div>

      <Heading action={(
        <button onClick={onEditSections} className="p-1.5 rounded-md hover:bg-raised text-ink-3 hover:text-ink-2" title="Edit sections" aria-label="Edit sections">
          <Settings2 size={14} />
        </button>
      )}>
        Sections
      </Heading>
      <div className="space-y-0.5">
        {sections.map((s) => {
          const meta = sectionsById[s.id];
          const open = view.type === 'section' && view.id === s.id;
          const subs = subsections[s.id] || [];
          return (
            <div key={s.id}>
              <Item icon={meta.Icon} label={s.name} active={open && !view.sub} count={counts[s.id] || 0} iconClass={meta.dot}
                onClick={() => onNavigate({ type: 'section', id: s.id })} />
              {open && subs.length > 0 && (
                <div className="ml-[22px] pl-3 border-l border-line my-0.5 space-y-0.5 animate-[fade_.15s_ease-out]">
                  {subs.map((sub) => {
                    const on = view.sub === sub.id;
                    const n = sectionStats[s.id]?.subs?.[sub.id]?.unread || 0;
                    return (
                      <button key={sub.id} onClick={() => onNavigate({ type: 'section', id: s.id, sub: sub.id })} title={sub.description}
                        className={`w-full h-8 flex items-center gap-2 px-2.5 rounded-lg text-[13px] transition-colors ${on ? 'bg-select text-ink font-semibold' : 'text-ink-2 hover:bg-raised hover:text-ink'}`}>
                        <span className="flex-1 text-left truncate">{sub.name}</span>
                        {n > 0 && <span className="text-[11px] font-semibold text-ink-3 tabular-nums">{n}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        <Item icon={sectionsById.other.Icon} label="Other" active={is('section', 'other')} count={counts.other || 0}
          onClick={() => onNavigate({ type: 'section', id: 'other' })} />
        <Item icon={sectionsById.noise.Icon} label="Noise" active={is('section', 'noise')} count={counts.noise || 0} tone="muted"
          onClick={() => onNavigate({ type: 'section', id: 'noise' })} />
      </div>

      <div className="mt-auto pt-6 space-y-1">
        <Item icon={Settings} label="Settings" active={view.type === 'settings'} onClick={() => onNavigate({ type: 'settings' })} />
        <SyncStatus status={status} />
      </div>
    </nav>
    <ResizeHandle width={width} setWidth={setWidth} />
    </>
  );
}
