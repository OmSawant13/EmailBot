import { useEffect, useRef, useState } from 'react';
import {
  Star, Archive, Trash2, MailOpen, Mail, RotateCw, ChevronLeft, ChevronRight, ShieldAlert, FolderInput, Inbox, Undo2,
  CalendarClock, Check, Minus, Paperclip
} from 'lucide-react';
import { formatReceived, dueLabel, dueTone } from '../../lib/format';
import { avatarTone, initials } from '../../lib/ui';
import { formatWhen } from '../../lib/time';
import { BADGE_ACTS } from '../../lib/kinds';
import { KindBadge } from './SmartActions';

export function DueChip({ due }) {
  const label = dueLabel(due);
  if (!label) return null;
  return (
    <span className={`shrink-0 inline-flex items-center gap-1 px-1.5 h-5 rounded-md text-[11px] font-semibold ${dueTone(due)}`}>
      <CalendarClock size={11} strokeWidth={2.4} /> {label}
    </span>
  );
}

export function SectionChip({ meta }) {
  if (!meta) return null;
  return <span className={`shrink-0 inline-flex items-center px-1.5 h-5 rounded-md text-[11px] font-medium ${meta.chip}`}>{meta.name}</span>;
}

export function Avatar({ name, email, size = 32 }) {
  return (
    <span className={`shrink-0 rounded-full flex items-center justify-center font-semibold ${avatarTone(email || name)}`}
      style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {size < 28 ? initials(name, email).slice(0, 1) : initials(name, email)}
    </span>
  );
}

function IconBtn({ icon: Icon, title, onClick, className = '' }) {
  return (
    <button title={title} aria-label={title} onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`p-2 rounded-lg hover:bg-sunken text-ink-3 hover:text-ink transition ${className}`}>
      <Icon size={17} />
    </button>
  );
}

function Checkbox({ checked, indeterminate, onChange, label }) {
  return (
    <button type="button" role="checkbox" aria-checked={indeterminate ? 'mixed' : checked} aria-label={label}
      onClick={(e) => { e.stopPropagation(); onChange(); }}
      className={`w-[18px] h-[18px] rounded-[5px] border-[1.5px] flex items-center justify-center transition
        ${checked || indeterminate ? 'bg-brand border-brand text-on-brand' : 'border-line-strong hover:border-ink-3 bg-surface'}`}>
      {indeterminate ? <Minus size={12} strokeWidth={3} /> : checked ? <Check size={12} strokeWidth={3} /> : null}
    </button>
  );
}

function senderLabel(t) {
  const names = t.senders?.length ? t.senders : [t.from?.name || t.from?.email || ''];
  return names.slice(0, 3).join(', ');
}

function Row({ t, selected, focused, onToggle, sectionMeta, showSection, onOpen, onAction, folder }) {
  const ref = useRef(null);
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: 'nearest' }); }, [focused]);
  const isDraft = (t.labelIds || []).includes('DRAFT') && folder === 'drafts';
  const unread = t.unread;

  const hoverActions = (
    <span className="hidden sm:group-hover:flex absolute right-2 top-1/2 -translate-y-1/2 items-center gap-0.5 pl-6 bg-gradient-to-l from-raised via-raised to-transparent">
      {folder === 'trash'
        ? <IconBtn icon={Undo2} title="Restore" onClick={() => onAction([t.id], 'untrash')} />
        : <>
          {(t.labelIds || []).includes('INBOX')
            ? <IconBtn icon={Archive} title="Archive (e)" onClick={() => onAction([t.id], 'archive')} />
            : <IconBtn icon={Inbox} title="Move to Inbox" onClick={() => onAction([t.id], 'inbox')} />}
          <IconBtn icon={Trash2} title="Delete (#)" onClick={() => onAction([t.id], 'trash')} />
        </>}
      <IconBtn icon={unread ? MailOpen : Mail} title={unread ? 'Mark as read' : 'Mark as unread'}
        onClick={() => onAction([t.id], unread ? 'read' : 'unread')} />
    </span>
  );

  return (
    <li
      ref={ref}
      onClick={() => onOpen(t)}
      className={`group relative flex items-center gap-3 px-3 sm:px-4 py-2.5 sm:py-0 sm:h-[52px] cursor-pointer border-b border-line/70 transition-colors
        ${selected ? 'bg-select' : 'hover:bg-raised'}
        ${focused ? 'before:absolute before:left-0 before:inset-y-1 before:w-[3px] before:rounded-r before:bg-brand' : ''}`}
    >
      <span className="hidden sm:flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
        <Checkbox checked={selected} onChange={() => onToggle(t.id)} label="Select conversation" />
        <button onClick={() => onAction([t.id], t.starred ? 'unstar' : 'star')} className="p-1 rounded-md" aria-label={t.starred ? 'Unstar' : 'Star'}>
          <Star size={17} className={t.starred ? 'star-on' : 'text-line-strong hover:text-ink-3'} />
        </button>
      </span>

      {unread && !focused && <span className="absolute left-1 sm:left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-brand" aria-label="Unread" />}
      <Avatar name={t.from?.name} email={t.from?.email} size={34} />

      {/* phones: two lines; wider screens: one Gmail-like row */}
      <span className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-4">
        <span className="flex items-center gap-2 sm:w-48 shrink-0 min-w-0">
          <span className={`truncate text-[14px] ${unread ? 'font-semibold text-ink' : 'text-ink-2'}`}>
            {isDraft ? <span className="text-warn">Draft</span> : senderLabel(t)}
          </span>
          {t.count > 1 && <span className="text-[11px] text-ink-3 tabular-nums">{t.count}</span>}
          <span className={`sm:hidden ml-auto shrink-0 text-xs tabular-nums ${unread ? 'font-semibold text-brand' : 'text-ink-3'}`}>{formatReceived(t.date)}</span>
        </span>
        <span className="flex-1 min-w-0 flex items-center gap-1.5">
          {t.risk && (
            <span title={t.risk.reasons?.[0]} className={`shrink-0 inline-flex items-center gap-1 px-1.5 h-5 rounded-md text-[11px] font-semibold ${t.risk.level === 'danger' ? 'tone-urgent' : 'note-warn'}`}>
              <ShieldAlert size={11} strokeWidth={2.4} /> {t.risk.level === 'danger' ? 'Likely scam' : 'Careful'}
            </span>
          )}
          {showSection && <SectionChip meta={sectionMeta} />}
          {BADGE_ACTS.has(t.kind) && <KindBadge kind={t.kind} label={t.facts?.label} />}
          <DueChip due={t.due} />
          <span className="truncate text-[14px]">
            <span className={unread ? 'font-semibold text-ink' : 'text-ink-2'}>{t.subject || '(no subject)'}</span>
            <span className="text-ink-3"> — {t.snippet}</span>
          </span>
        </span>
      </span>

      <span className="hidden sm:flex items-center gap-2 shrink-0 min-w-20 justify-end">
        {t.files?.length > 0 && <Paperclip size={13} className="text-ink-3" aria-label="Has attachments" />}
        {t.snoozeUntil
          ? <span className="inline-flex items-center gap-1 text-xs text-ink-2 tabular-nums"><Clock size={12} /> {formatWhen(t.snoozeUntil)}</span>
          : <span className={`text-xs tabular-nums ${unread ? 'font-semibold text-ink' : 'text-ink-3'}`}>{formatReceived(t.date)}</span>}
      </span>
      {hoverActions}
    </li>
  );
}

function MoveMenu({ options, onPick }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 h-8 px-2.5 ml-1 rounded-lg text-sm text-ink-2 hover:bg-sunken">
        <FolderInput size={16} /> <span className="hidden sm:inline">Move to</span>
      </button>
      {open && (
        <div className="absolute left-0 top-10 z-30 w-56 p-1.5 rounded-xl bg-surface border border-line shadow-pop animate-[pop_.12s_ease-out]">
          {options.map((s) => (
            <button key={s.id} onClick={() => { setOpen(false); onPick(s.id); }}
              className="w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-sm text-ink-2 hover:bg-raised hover:text-ink">
              <s.Icon size={16} className={s.dot} /> {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const EMPTY_ART = (
  <svg viewBox="0 0 120 90" className="w-28 h-auto" fill="none">
    <rect x="18" y="22" width="84" height="56" rx="10" className="fill-sunken" />
    <path d="M18 34l42 26 42-26" className="stroke-line-strong" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="94" cy="22" r="12" className="fill-brand" />
    <path d="M89 22l3.5 3.5L99 19" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function ThreadList({
  threads, loading, error, banner, title, subtitle, emptyText, folder, showSection, sectionsById, sections,
  selection, setSelection, pageInfo, onPrev, onNext, onRefresh, onOpen, onAction, onMove, focusId,
  subsections, activeSub, subCounts, onPickSub, footer, onBulk,
}) {
  const allSelected = threads.length > 0 && threads.every((t) => selection.has(t.id));
  const someSelected = !allSelected && threads.some((t) => selection.has(t.id));
  const ids = [...selection];
  const toggle = (id) => setSelection((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const selectedThreads = threads.filter((t) => selection.has(t.id));
  const anyUnread = selectedThreads.some((t) => t.unread);
  const moveOptions = sections ? [...sections.map((s) => sectionsById[s.id]), sectionsById.other, sectionsById.noise] : [];

  return (
    <div className="flex flex-col h-full min-h-0">
      {title && (
        <div className="px-4 sm:px-5 pt-4 pb-1 flex items-baseline gap-3">
          <h1 className="font-display text-[26px] font-bold tracking-[-0.02em] text-ink">{title}</h1>
          {subtitle && <p className="text-sm text-ink-3 truncate">{subtitle}</p>}
        </div>
      )}
      {subsections?.length > 0 && (
        <div className="px-4 sm:px-5 pt-2 pb-1 flex gap-2 overflow-x-auto custom-scrollbar">
          {[{ id: null, name: 'All' }, ...subsections].map((s) => {
            const on = (activeSub || null) === s.id;
            // Same number as the sidebar: unread (Gmail's convention). The total is in the tooltip and the list header.
            const c = s.id ? subCounts?.[s.id] : null;
            const n = c?.unread || 0;
            const tip = [s.description, c ? `${c.total} mail${c.total === 1 ? '' : 's'} · ${c.unread} unread` : null].filter(Boolean).join('\n');
            return (
              <button key={s.id || 'all'} onClick={() => onPickSub(s.id)} title={tip || undefined}
                className={`shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-medium border transition
                  ${on ? 'bg-ink text-canvas border-ink' : 'bg-surface text-ink-2 border-line hover:border-line-strong hover:text-ink'}`}>
                {s.name}
                {n ? <span className={`text-[11px] tabular-nums ${on ? 'opacity-70' : 'text-ink-3'}`}>{n}</span> : null}
              </button>
            );
          })}
        </div>
      )}
      <div className="h-12 shrink-0 flex items-center gap-1 px-3 sm:px-4 border-b border-line">
        <span className="p-1.5">
          <Checkbox checked={allSelected} indeterminate={someSelected} label="Select all"
            onChange={() => setSelection(allSelected || someSelected ? new Set() : new Set(threads.map((t) => t.id)))} />
        </span>
        {ids.length === 0 ? (
          <>
            <IconBtn icon={RotateCw} title="Refresh" onClick={onRefresh} className={loading ? '[&>svg]:animate-spin' : ''} />
            {onBulk && threads.length > 0 && (
              <span className="flex items-center gap-1 ml-1">
                <button onClick={() => onBulk('read')} className="h-8 px-2.5 rounded-lg text-xs font-medium text-ink-2 hover:bg-sunken hover:text-ink">Mark all read</button>
                <button onClick={() => onBulk('archive')} className="h-8 px-2.5 rounded-lg text-xs font-medium text-ink-2 hover:bg-sunken hover:text-ink">Archive all</button>
              </span>
            )}
          </>
        ) : (
          <div className="flex items-center gap-0.5 animate-[fade_.15s_ease-out]">
            <span className="text-xs font-semibold text-brand-ink bg-brand-soft rounded-md px-2 h-6 flex items-center mr-1 tabular-nums">{ids.length} selected</span>
            {folder === 'trash'
              ? <IconBtn icon={Undo2} title="Restore" onClick={() => onAction(ids, 'untrash')} />
              : <>
                <IconBtn icon={Archive} title="Archive" onClick={() => onAction(ids, 'archive')} />
                {folder === 'spam'
                  ? <IconBtn icon={Inbox} title="Not spam" onClick={() => onAction(ids, 'notspam')} />
                  : <IconBtn icon={ShieldAlert} title="Report spam" onClick={() => onAction(ids, 'spam')} />}
                <IconBtn icon={Trash2} title="Delete" onClick={() => onAction(ids, 'trash')} />
              </>}
            <IconBtn icon={anyUnread ? MailOpen : Mail} title={anyUnread ? 'Mark as read' : 'Mark as unread'}
              onClick={() => onAction(ids, anyUnread ? 'read' : 'unread')} />
            {sections && <MoveMenu options={moveOptions} onPick={(id) => onMove(ids, id)} />}
          </div>
        )}
        {pageInfo && (
          <div className="ml-auto flex items-center gap-0.5 text-xs text-ink-3 tabular-nums">
            <span className="mr-2 hidden sm:inline">{pageInfo.label}</span>
            <IconBtn icon={ChevronLeft} title="Newer" onClick={onPrev} className={pageInfo.hasPrev ? '' : 'opacity-30 pointer-events-none'} />
            <IconBtn icon={ChevronRight} title="Older" onClick={onNext} className={pageInfo.hasNext ? '' : 'opacity-30 pointer-events-none'} />
          </div>
        )}
      </div>

      {banner}
      {error && <p className="mx-4 mt-3 px-4 py-2.5 rounded-xl text-sm note-warn">{error}</p>}

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {loading && threads.length === 0 ? (
          <ul>
            {Array.from({ length: 10 }, (_, i) => (
              <li key={i} className="flex items-center gap-3 px-4 h-[52px] border-b border-line/70">
                <span className="w-[34px] h-[34px] rounded-full bg-sunken animate-pulse" />
                <span className="w-40 h-3 rounded bg-sunken animate-pulse" />
                <span className="flex-1 h-3 rounded bg-sunken animate-pulse" style={{ maxWidth: `${70 - (i % 4) * 10}%` }} />
              </li>
            ))}
          </ul>
        ) : threads.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-20 px-6">
            {EMPTY_ART}
            <p className="mt-4 text-[15px] font-medium text-ink">{emptyText}</p>
          </div>
        ) : (
          <ul>
            {threads.map((t) => (
              <Row key={t.id} t={t} folder={folder} selected={selection.has(t.id)} focused={t.id === focusId} onToggle={toggle}
                sectionMeta={sectionsById[t.category]} showSection={showSection}
                onOpen={onOpen} onAction={onAction} />
            ))}
          </ul>
        )}
        {threads.length > 0 && footer}
      </div>
    </div>
  );
}
