import { useState } from 'react';
import { Logo } from './TopBar';
import { PenLine, Sun, Inbox, Star, Send, File as FileIcon, ShieldAlert, Trash2, Mails, ChevronDown, Settings2 } from 'lucide-react';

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

function Heading({ children, action }) {
  return (
    <div className="flex items-center justify-between pl-3 pr-1 mt-5 mb-1">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</span>
      {action}
    </div>
  );
}

// view: { type: 'today' | 'folder' | 'section' | 'search' | 'ask', ... }
export default function Sidebar({
  open, view, sections, sectionsById, counts, inboxUnread, todayCount, subsections = {}, sectionStats = {}, onNavigate, onCompose, onEditSections,
}) {
  const [showMore, setShowMore] = useState(false);
  const is = (type, key) => view.type === type && (view.folder === key || view.id === key || type === 'today');

  return (
    <nav className={`${open ? 'flex animate-[rise_.2s_ease-out]' : 'hidden'} lg:flex flex-col w-[260px] shrink-0 px-3 pb-4 overflow-y-auto custom-scrollbar
      fixed lg:relative inset-y-0 left-0 z-40 lg:z-20 h-full bg-sidebar border-r border-line shadow-pop lg:shadow-none pt-3 lg:pt-0`}>
      <div className="hidden lg:flex h-16 shrink-0 items-center px-1"><Logo /></div>
      <button onClick={onCompose}
        className="group mb-5 flex items-center gap-3 h-12 pl-4 pr-5 rounded-2xl ai-gradient text-on-ai text-[14px] font-semibold glow hover:brightness-110 hover:-translate-y-px transition active:scale-[.98] w-fit">
        <PenLine size={18} /> Compose
        <kbd className="ml-2 text-[10px] font-sans font-medium px-1.5 py-0.5 rounded bg-black/10 text-on-ai/80">C</kbd>
      </button>

      <div className="space-y-0.5">
        <Item icon={Sun} label="Today" active={is('today')} count={todayCount} tone="alert" iconClass="dot-3"
          onClick={() => onNavigate({ type: 'today' })} />
        {PRIMARY.map((f) => (
          <Item key={f.key} icon={f.icon} label={f.label} active={is('folder', f.key)}
            count={f.key === 'inbox' ? inboxUnread : 0} onClick={() => onNavigate({ type: 'folder', folder: f.key })} />
        ))}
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

      <div className="mt-auto pt-6 px-3">
        <p className="text-[11px] text-ink-3 leading-relaxed">
          Press <kbd className="px-1 rounded border border-line text-ink-2">?</kbd> for shortcuts
        </p>
      </div>
    </nav>
  );
}
