import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { Check, Sparkles, ArrowUp, ArrowUpRight, VolumeX, PartyPopper, AlarmClock, Hourglass, X, History, CalendarDays, Bell, Plus, Star, Play } from 'lucide-react';
import { getWaiting, dismissWaiting, pastTasks, listReminders, updateReminder, seenImportant, setImportanceRule, removeImportanceRule } from '../../api';
import { recent } from '../../lib/recent';
import { ago } from '../../lib/time';
import { formatReceived, daysUntil } from '../../lib/format';
import { spotlight } from '../../lib/spotlight';
import { DueChip, SectionChip, Avatar } from './ThreadList';
import SmartActions, { KindBadge } from './SmartActions';
import { hasSmartActions } from '../../lib/kinds';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const rise = (i = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.45, delay: 0.04 * i, ease: [0.22, 1, 0.36, 1] },
});

// Suggested questions come from the user's own sections, so they fit any inbox.
function suggestionsFor(sections = []) {
  const out = ['What is due this week?'];
  for (const s of sections.slice(0, 2)) out.push(`What's new in ${s.name}?`);
  out.push('Who is waiting for my reply?');
  return out;
}

// ---------------------------------------------------------------- what Needs you shows
// The server sends every real task with a horizon (overdue / today / week / later) and a score.
// - Overdue and Today: always shown, all of them (they are the real deadlines).
// - This week: the WEEK_SHOWN most important (by score), listed by date; the rest behind "Show N more".
// - Later: folded; it lives in the calendar.
// Shown cards are remembered: ticking one never pulls a hidden one up to fill the gap. A NEW task
// that arrives later appears only if it would make the cut on its own.
const WEEK_SHOWN = 6;
const NO_TASKS = [];
const GROUPS = [['overdue', 'Overdue'], ['today', 'Today'], ['week', 'This week'], ['later', 'Later']];
const byDate = (a, b) => (a.due && b.due ? a.due.localeCompare(b.due) : a.due ? -1 : b.due ? 1 : 0) || b.score - a.score;

function pickShown(action, prev) {
  const ids = new Set(action.map((t) => t.id));
  const topWeek = new Set(action.filter((t) => t.horizon === 'week').sort((a, b) => b.score - a.score).slice(0, WEEK_SHOWN).map((t) => t.id));
  const shown = new Set();
  for (const t of action) {
    const always = t.horizon === 'overdue' || t.horizon === 'today';
    if (!prev) { if (always || topWeek.has(t.id)) shown.add(t.id); continue; }
    if (prev.shown.has(t.id)) shown.add(t.id); // still here: keep it
    else if (!prev.ids.has(t.id) && (always || topWeek.has(t.id))) shown.add(t.id); // genuinely new and important
  }
  return { ids, shown };
}

function useFocus(action) {
  const [state, setState] = useState({ src: null, pick: null, open: {} });
  let { pick } = state;
  // Re-pick only when the set of tasks really changed (compared by content, not array identity,
  // so a re-render with an equal list can never loop).
  const sig = action.map((t) => `${t.id}:${t.horizon}`).join('|');
  if (state.src !== sig) { // derive on new data (React's "adjust state when a prop changes")
    pick = pickShown(action, state.pick);
    setState((s) => ({ ...s, src: sig, pick }));
  }
  const open = state.open;
  const groups = GROUPS.map(([key, label]) => {
    const all = action.filter((t) => t.horizon === key);
    const items = (open[key] ? all : all.filter((t) => key !== 'later' && pick.shown.has(t.id))).sort(byDate);
    return { key, label, items, hidden: all.length - items.length };
  });
  const now = groups.filter((g) => g.key !== 'later').flatMap((g) => g.items);
  return { groups, now, count: now.length, expand: (key) => setState((s) => ({ ...s, open: { ...s.open, [key]: true } })) };
}

// One sentence that says what matters most right now.
function headline(action, people, important = []) {
  if (!action.length && !people.length && !important.length) return "Nothing needs you right now. Enjoy it.";
  const overdue = action.filter((t) => t.overdue).length;
  const next = action.find((t) => t.due && !t.overdue) || action.find((t) => !t.overdue) || action[0];
  const n = next ? daysUntil(next.due) : null;
  const when = n === null ? '' : n <= 0 ? ', due today' : n === 1 ? ', due tomorrow' : `, due in ${n} days`;
  const news = important.length ? `${important.length} important update${important.length > 1 ? 's' : ''}` : '';
  const tasks = action.length
    ? `${action.length} thing${action.length > 1 ? 's' : ''} need${action.length > 1 ? '' : 's'} you${overdue ? ` (${overdue} overdue)` : ''}`
    : '';
  const lead = [news, tasks].filter(Boolean).join(', ');
  const ppl = people.length ? `${lead ? ', and ' : ''}${people.length} ${people.length > 1 ? 'people are' : 'person is'} waiting for a reply` : '';
  return { lead, ppl, next: next && { title: next.actionTitle || next.subject, when } };
}

// A number that rolls to its new value instead of jumping.
function Count({ n, prefix = '', className = '' }) {
  return (
    <span className={`relative inline-flex overflow-hidden tabular-nums align-baseline ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={n} initial={{ y: '-100%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '100%', opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>{prefix}{n}</motion.span>
      </AnimatePresence>
    </span>
  );
}

// ------------------------------------------------------------------ done (recently completed)
// Ticked cards can be found again and un-ticked, instead of vanishing for good.
function DoneList({ items, onOpen, onUndo }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink">
        <Check size={15} className="text-brand" /> Done recently <span className="font-normal text-ink-3 tabular-nums">{items.length}</span>
        <span className="text-xs font-normal text-ink-3">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <ul className="mt-3 rounded-2xl border border-line bg-surface divide-y divide-line overflow-hidden">
          {items.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-2.5">
              <Check size={15} className="text-brand shrink-0" />
              <button onClick={() => onOpen(t)} className="flex-1 min-w-0 text-left truncate group">
                <span className="text-sm text-ink-2 line-through decoration-ink-3/50 group-hover:text-ink">{t.actionTitle || t.subject}</span>
                {t.autoDone && <span className="ml-2 text-xs text-ink-3 no-underline">· auto: {t.autoDone.why}</span>}
              </button>
              <button onClick={() => onUndo(t)} className="text-xs font-semibold text-brand-ink hover:underline shrink-0">Undo</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ 7-day strip
// Long day lists scroll inside the card; the edges fade so it's clear there's more above/below.
function FadeScroll({ children }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ top: false, bottom: false });
  const check = useCallback(() => {
    const el = ref.current; if (!el) return;
    setEdge({ top: el.scrollTop > 2, bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 2 });
  }, []);
  useEffect(() => {
    check();
    const ro = new ResizeObserver(check); if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [check]);
  const mask = `linear-gradient(to bottom, ${edge.top ? 'transparent' : '#000'} 0, #000 28px, #000 calc(100% - 36px), ${edge.bottom ? 'transparent' : '#000'} 100%)`;
  return (
    <div ref={ref} onScroll={check} data-lenis-prevent
      className="max-h-[232px] overflow-y-auto overscroll-contain scroll-smooth custom-scrollbar pr-1"
      style={{ maskImage: mask, WebkitMaskImage: mask }}>
      {children}
    </div>
  );
}

function WeekStrip({ action, onOpen, onCalendar, onAddReminder }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const items = action.filter((t) => daysUntil(t.due) === i);
    return { i, d, items };
  });
  const [active, setActive] = useState(() => days.find((x) => x.items.length)?.i ?? 0);
  const sel = days[active];
  return (
    <div className="glass glass-edge rounded-3xl p-3 sm:p-4">
      <div className="flex items-center gap-1 mb-2 px-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3 mr-auto">This week</span>
        <button onClick={onAddReminder} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold text-ink-2 hover:bg-raised hover:text-ink">
          <Plus size={14} /> Reminder
        </button>
        <button onClick={() => onCalendar(days[active].d)} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold text-ink-2 hover:bg-raised hover:text-ink">
          <CalendarDays size={14} /> Calendar
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {days.map(({ i, d, items }) => {
          const on = i === active;
          const busy = items.length > 0;
          return (
            <button key={i} onClick={() => setActive(i)}
              className={`relative flex flex-col items-center gap-1 py-2.5 sm:py-3 rounded-2xl transition-all
                ${on ? 'bg-ink text-canvas shadow-lift scale-[1.03]' : 'hover:bg-raised'}`}>
              <span className={`text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider ${on ? 'opacity-70' : 'text-ink-3'}`}>
                {i === 0 ? 'Today' : d.toLocaleDateString([], { weekday: 'short' })}
              </span>
              <span className={`font-display text-xl sm:text-2xl font-semibold leading-none ${on ? '' : busy ? 'text-ink' : 'text-ink-3'}`}>{d.getDate()}</span>
              <span className="flex gap-0.5 h-1.5">
                {items.slice(0, 3).map((t) => (
                  <span key={t.id} className={`w-1.5 h-1.5 rounded-full ${i <= 1 ? 'mark-urgent' : 'mark-soon'}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 min-h-[44px] px-1">
        <AnimatePresence mode="wait">
          <motion.div key={active} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
            {sel.items.length ? (
              <FadeScroll>
              <ul className="space-y-1">
                {sel.items.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => onOpen(t)} className="group w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-raised text-left">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${active <= 1 ? 'mark-urgent' : 'mark-soon'}`} />
                      <span className="flex-1 truncate text-sm font-medium text-ink">{t.actionTitle || t.subject}</span>
                      <ArrowUpRight size={15} className="text-ink-3 opacity-0 group-hover:opacity-100 transition" />
                    </button>
                  </li>
                ))}
              </ul>
              </FadeScroll>
            ) : (
              <p className="px-2 py-2.5 text-sm text-ink-3">Nothing due {active === 0 ? 'today' : `on ${sel.d.toLocaleDateString([], { weekday: 'long' })}`}.</p>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ older tasks
// Today keeps only the last 2-3 weeks. Older tasks are one click away, newest first, by month.
function OlderTasks({ onOpen }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null); // { items, total, nextOffset }
  const [busy, setBusy] = useState(false);
  const load = async (offset) => {
    setBusy(true);
    try {
      const r = await pastTasks(offset);
      setData((d) => ({ ...r, items: offset && d ? [...d.items, ...r.items] : r.items }));
    } catch { /* leave as is */ }
    setBusy(false);
  };
  const toggle = () => { if (!open && !data) load(0); setOpen((o) => !o); };
  const month = (when) => new Date(`${when}T00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const groups = [];
  for (const t of data?.items || []) {
    const m = month(t.when);
    if (groups.at(-1)?.m !== m) groups.push({ m, items: [] });
    groups.at(-1).items.push(t);
  }
  return (
    <section>
      <button onClick={toggle} className="flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink">
        <History size={15} className="text-ink-3" /> Older tasks
        {data && <span className="font-normal text-ink-3 tabular-nums">{data.total}</span>}
        <span className="text-xs font-normal text-ink-3">{open ? 'Hide' : 'Show (older than 2-3 weeks)'}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-4">
          {!data && <div className="h-14 rounded-2xl bg-sunken animate-pulse" />}
          {data?.total === 0 && <p className="text-sm text-ink-3">No older tasks.</p>}
          {groups.map((g) => (
            <div key={g.m}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-3">{g.m}</p>
              <ul className="rounded-2xl border border-line bg-surface divide-y divide-line overflow-hidden">
                {g.items.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => onOpen(t)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-raised">
                      {t.actionDone ? <Check size={15} className="text-brand shrink-0" /> : <span className="w-[15px] h-[15px] rounded-full border border-line-strong shrink-0" />}
                      <span className={`flex-1 min-w-0 truncate text-sm ${t.actionDone ? 'text-ink-3 line-through decoration-ink-3/50' : 'text-ink'}`}>{t.actionTitle || t.subject}</span>
                      <span className="text-xs text-ink-3 tabular-nums shrink-0">
                        {new Date(`${t.when}T00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {data?.nextOffset != null && (
            <button onClick={() => load(data.nextOffset)} disabled={busy}
              className="h-9 px-4 rounded-xl border border-line text-sm font-semibold text-ink-2 hover:text-ink disabled:opacity-50">
              {busy ? 'Loading…' : 'Show earlier'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ reminders
function UpcomingReminders({ reloadKey, onAdd }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    listReminders().then((r) => setList(r.reminders.filter((x) => !x.doneAt && !x.firedAt).slice(0, 5))).catch(() => {});
  }, [reloadKey]);
  if (!list.length) return null;
  const done = (r) => { setList((l) => l.filter((x) => x.id !== r.id)); updateReminder(r.id, { done: true }).catch(() => {}); };
  return (
    <section>
      <h2 className="mb-4 flex items-baseline gap-3">
        <span className="font-display text-2xl font-semibold tracking-tight text-ink">Reminders</span>
        <span className="text-sm text-ink-3 tabular-nums">{list.length}</span>
        <button onClick={onAdd} className="ml-auto text-sm font-semibold text-brand-ink hover:underline">+ New</button>
      </h2>
      <ul className="rounded-2xl border border-line bg-surface divide-y divide-line overflow-hidden">
        {list.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3">
            <span className="w-8 h-8 rounded-xl bg-brand text-on-brand flex items-center justify-center shrink-0"><Bell size={15} /></span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-ink truncate">{r.text}</p>
              <p className="text-xs text-ink-3">{new Date(r.at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{r.email ? ' · also by email' : ''}</p>
            </div>
            <button onClick={() => done(r)} title="Done" aria-label="Done" className="p-2 rounded-lg text-ink-3 hover:bg-raised hover:text-ink"><Check size={15} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ small lists
function Row({ icon: Icon, title, meta, onClick, action }) {
  return (
    <li className="group flex items-center gap-3 px-4 py-2.5">
      <Icon size={16} className="text-ink-3 shrink-0" />
      <button onClick={onClick} className="flex-1 min-w-0 text-left">
        <span className="block text-sm font-medium text-ink truncate group-hover:underline decoration-line-strong">{title}</span>
        <span className="block text-xs text-ink-3 truncate">{meta}</span>
      </button>
      {action}
    </li>
  );
}

// Mail you sent that nobody answered yet (checked from your Sent folder every few hours).
function WaitingOnOthers({ onOpen }) {
  const [items, setItems] = useState([]);
  useEffect(() => { getWaiting().then((r) => setItems(r.items || [])).catch(() => {}); }, []);
  if (!items.length) return null;
  const dismiss = (w) => { setItems((l) => l.filter((x) => x.id !== w.id)); dismissWaiting(w.id).catch(() => {}); };
  return (
    <section>
      <h2 className="mb-1 flex items-baseline gap-3">
        <span className="font-display text-2xl font-semibold tracking-tight text-ink">Waiting on others</span>
        <span className="text-sm text-ink-3 tabular-nums">{items.length}</span>
      </h2>
      <p className="mb-4 text-sm text-ink-3">You wrote, they haven&apos;t replied. Open one to send a nudge.</p>
      <ul className="rounded-2xl border border-line bg-surface divide-y divide-line overflow-hidden">
        {items.slice(0, 8).map((w) => (
          <Row key={w.id} icon={Hourglass} title={w.subject} meta={`to ${w.to.replace(/<[^>]*>/g, '').trim() || 'someone'} · sent ${ago(w.sentAt)}`}
            onClick={() => onOpen({ id: w.id })}
            action={(
              <span className="flex items-center gap-1 shrink-0">
                <button onClick={() => onOpen({ id: w.id })} className="h-8 px-3 rounded-lg text-xs font-semibold text-brand-ink hover:bg-brand-soft">Nudge</button>
                <button onClick={() => dismiss(w)} title="Not waiting on this" aria-label="Dismiss" className="p-2 rounded-lg text-ink-3 hover:bg-raised hover:text-ink"><X size={14} /></button>
              </span>
            )} />
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ Ask
function AskBox({ onAsk, sections }) {
  const [q, setQ] = useState('');
  const submit = (text) => { const t = text.trim(); if (t) onAsk(t); };
  return (
    <div className="ai-ring glass glass-edge rounded-3xl p-4 sm:p-5 overflow-hidden">
      <div className="ai-blob pointer-events-none absolute -top-28 -right-20 w-80 h-80 rounded-full ai-gradient opacity-[0.16] blur-3xl" />
      <form onSubmit={(e) => { e.preventDefault(); submit(q); }} className="relative flex items-center gap-3">
        <span className="w-10 h-10 rounded-2xl ai-gradient flex items-center justify-center shrink-0 glow">
          <Sparkles size={18} className="text-on-ai" />
        </span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask your inbox anything…"
          className="flex-1 min-w-0 bg-transparent text-[17px] text-ink focus:outline-none placeholder:text-ink-3" />
        <button disabled={!q.trim()} aria-label="Ask"
          className="w-10 h-10 rounded-2xl bg-ink text-canvas flex items-center justify-center disabled:opacity-20 transition hover:scale-105 active:scale-95">
          <ArrowUp size={18} />
        </button>
      </form>
      <div className="relative mt-3.5 flex flex-wrap gap-2 sm:pl-[52px]">
        {[...recent('ask').slice(0, 2).map((s) => ({ s, past: true })), ...suggestionsFor(sections).map((s) => ({ s }))]
          .filter((x, i, all) => all.findIndex((y) => y.s.toLowerCase() === x.s.toLowerCase()) === i).slice(0, 6).map(({ s, past }) => (
          <button key={s} onClick={() => submit(s)} title={past ? 'You asked this before' : undefined}
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full bg-raised hover:bg-brand-soft hover:text-brand-ink text-xs font-medium text-ink-2 transition max-w-[260px]">
            {past && <History size={12} className="shrink-0 text-ink-3" />}<span className="truncate">{s}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ action cards
function ActionCard({ t, meta, onOpen, onDone, i }) {
  const n = daysUntil(t.due);
  const tone = n !== null && n <= 1 ? 'mark-urgent' : n !== null && n <= 7 ? 'mark-soon' : 'bg-line-strong';
  return (
    <motion.div layout initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, y: -6, filter: 'blur(4px)', transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] } }}
      // Gliding into a freed spot uses a soft spring and no delay; only the first appearance is staggered.
      transition={{ layout: { type: 'spring', stiffness: 260, damping: 32, mass: 0.9 }, default: { duration: 0.4, delay: 0.03 * i, ease: [0.22, 1, 0.36, 1] } }}
      onMouseMove={spotlight}
     
      className="spotlight group glass glass-edge rounded-3xl hover:-translate-y-0.5 hover:shadow-lift transition-[transform,box-shadow]">
      <button onClick={() => onOpen(t)} className="w-full text-left p-5 pr-16">
        <span className={`block w-10 h-1.5 rounded-full ${tone} mb-4`} />
        <p className="font-display text-[19px] leading-snug font-semibold text-ink">{t.actionTitle || t.subject}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-3">
          <DueChip due={t.due} />
          <KindBadge kind={t.kind} label={t.facts?.label} />
          <SectionChip meta={meta} />
          <span className="flex items-center gap-1.5 min-w-0"><Avatar name={t.from?.name} email={t.from?.email} size={18} /><span className="truncate">{t.from?.name}</span></span>
        </div>
      </button>
      {hasSmartActions(t) && <div className="px-5 pb-4 -mt-1"><SmartActions t={t} /></div>}
      <button onClick={() => onDone(t)} title="Done: hide this card" aria-label="Mark done"
        className="absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center text-ink-3 border border-line-strong
          hover:border-brand hover:bg-brand-soft hover:text-brand-ink transition">
        <Check size={17} strokeWidth={2.6} />
      </button>
    </motion.div>
  );
}

// ------------------------------------------------------------------ important (things to KNOW)
// Not tasks: a result, an offer or rejection, money that moved, an account alert, a change to plans.
// Stays until "Got it" (or it ages out on the server). Same calm exit/glide as the task cards.
function ImportantSection({ items, sectionsById, onOpen, notify, onSeeAll }) {
  const [seen, setSeen] = useState(() => new Set());
  const list = items.filter((t) => !seen.has(t.id));
  const gotIt = (t) => {
    setSeen((s) => new Set(s).add(t.id));
    seenImportant(t.id).catch(() => setSeen((s) => { const n = new Set(s); n.delete(t.id); return n; }));
  };
  // "Not important": hide every card from this sender and teach EmailBot (undo restores them).
  const notImportant = (t) => {
    const email = t.from?.email;
    if (!email) return;
    const who = t.from?.name || email;
    const ids = items.filter((x) => x.from?.email === email).map((x) => x.id);
    setSeen((s) => new Set([...s, ...ids]));
    setImportanceRule(email, 'low').then(() => notify?.({
      message: `Mail from ${who} won’t be marked important`,
      undo: () => { removeImportanceRule(email).catch(() => {}); setSeen((s) => { const n = new Set(s); ids.forEach((id) => n.delete(id)); return n; }); },
    })).catch((err) => {
      setSeen((s) => { const n = new Set(s); ids.forEach((id) => n.delete(id)); return n; });
      notify?.({ message: err.message, error: true });
    });
  };
  const empty = !list.length;
  // Always visible: cards when there's fresh news; otherwise one calm line. Both link to everything important.
  const seeAll = onSeeAll && (
    <button onClick={onSeeAll} className="ml-auto text-sm font-semibold text-brand-ink hover:underline shrink-0">See all important mail →</button>
  );
  return (
    <motion.section layout initial={false}>
      <h2 className={`flex items-baseline gap-3 ${empty ? '' : 'mb-4'}`}>
        <span className="font-display text-2xl font-semibold tracking-tight text-ink">Important</span>
        {!empty && <Count n={list.length} className="text-sm text-ink-3" />}
        <span className="text-sm text-ink-3">{empty ? 'nothing new right now' : 'things you should know'}</span>
        {seeAll}
      </h2>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <AnimatePresence>
          {list.map((t, i) => {
            const meta = sectionsById[t.category];
            return (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, y: -6, filter: 'blur(4px)', transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] } }}
                transition={{ layout: { type: 'spring', stiffness: 260, damping: 32, mass: 0.9 }, default: { duration: 0.4, delay: 0.03 * i, ease: [0.22, 1, 0.36, 1] } }}
                onMouseMove={spotlight}
                className="spotlight group relative glass glass-edge rounded-3xl hover:-translate-y-0.5 hover:shadow-lift transition-[transform,box-shadow]">
                <button onClick={() => onOpen(t)} className="w-full text-left p-5 pr-16">
                  <span className="flex items-center gap-2 mb-3">
                    <span className="w-7 h-7 rounded-xl bg-brand-soft text-brand-ink flex items-center justify-center"><Star size={14} fill="currentColor" /></span>
                    {t.unread && <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-ink">New</span>}
                    {t.fromNoise && <span className="text-[11px] font-medium text-ink-3" title="It looked like a promotion, but EmailBot read it and it matters">· found in Noise</span>}
                  </span>
                  <p className="font-display text-[19px] leading-snug font-semibold text-ink">{t.gist || t.subject}</p>
                  {t.gist && <p className="mt-1 text-sm text-ink-3 line-clamp-1">{t.subject}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                    <SectionChip meta={meta} />
                    <span className="flex items-center gap-1.5 min-w-0"><Avatar name={t.from?.name} email={t.from?.email} size={18} /><span className="truncate">{t.from?.name}</span></span>
                    <span>· {formatReceived(t.date)}</span>
                  </div>
                </button>
                <button onClick={() => notImportant(t)}
                  className="absolute bottom-4 right-4 h-7 px-2.5 rounded-lg text-xs font-semibold text-ink-3 hover:text-ink hover:bg-raised
                    sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity">
                  Not important
                </button>
                <button onClick={() => gotIt(t)} title="Got it: hide this" aria-label="Got it"
                  className="absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center text-ink-3 border border-line-strong
                    hover:border-brand hover:bg-brand-soft hover:text-brand-ink transition">
                  <Check size={17} strokeWidth={2.6} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}

// ------------------------------------------------------------------ sections bento
function SectionCard({ meta, info, onClick, i, wide }) { // wide: spans two columns on large screens
  const latest = info?.latest || [];
  return (
    <motion.button {...rise(i)} onClick={onClick} onMouseMove={spotlight}
      className={`spotlight group glass glass-edge rounded-3xl p-5 text-left flex flex-col gap-4 hover:-translate-y-0.5 hover:shadow-lift transition-[transform,box-shadow] ${wide ? 'lg:col-span-2' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${meta.chip}`}><meta.Icon size={20} /></span>
        <ArrowUpRight size={18} className="text-ink-3 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition" />
      </div>
      <div>
        <p className="text-sm font-semibold text-ink">{meta.name}</p>
        <p className="mt-0.5 flex items-baseline gap-1.5">
          <span className="font-display text-[34px] leading-none font-semibold text-ink tabular-nums">{info?.unread || 0}</span>
          <span className="text-xs text-ink-3">unread · {info?.total || 0} total</span>
        </p>
      </div>
      {latest.length > 0 && (
        <div className="mt-auto flex items-center gap-2.5 min-w-0">
          <span className="flex -space-x-2 shrink-0">
            {latest.map((m) => <span key={m.id} className="ring-2 ring-surface rounded-full"><Avatar name={m.from?.name} email={m.from?.email} size={24} /></span>)}
          </span>
          <span className="truncate text-xs text-ink-3">{latest[0].subject}</span>
        </div>
      )}
    </motion.button>
  );
}

export default function TodayView({ user, overview, loading, sections = [], sectionsById, onOpen, onNavigate, onAsk, onDone, onAddReminder, remindersKey, onBrief, notify, onAllImportant }) {
  const firstName = (user.displayName || '').split(' ')[0];
  const action = overview?.action || NO_TASKS;
  const people = overview?.people || [];
  const focus = useFocus(action);
  const important = overview?.important || NO_TASKS;
  const head = overview ? headline(focus.now, people, important) : null;
  const done = overview?.done || [];
  const woke = overview?.woke || [];
  const dateLine = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  const bento = [...sections.map((s) => sectionsById[s.id]), sectionsById.other].filter(Boolean);
  const kept = overview?.sections?.noise?.total || 0;

  return (
    <div className="h-full overflow-y-auto custom-scrollbar">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-12 space-y-10">
        {/* hero */}
        <header className="grid lg:grid-cols-[1fr_auto] gap-6 items-end">
          <div>
            <motion.p {...rise(0)} className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3 flex items-center gap-2">
              {dateLine}
              {loading && overview && <span className="inline-flex items-center gap-1.5 normal-case tracking-normal font-medium"><span className="w-1.5 h-1.5 rounded-full bg-brand animate-pulse" /> syncing</span>}
            </motion.p>
            <motion.h1 {...rise(1)} className="mt-3 font-display text-[44px] sm:text-[64px] leading-[0.95] font-bold tracking-[-0.03em] text-ink">
              {greeting()},<br className="sm:hidden" /> <span className="ai-text">{firstName || 'there'}.</span>
            </motion.h1>
            {head && (
              <motion.p {...rise(2)} className="mt-4 max-w-2xl text-[17px] sm:text-[19px] leading-relaxed text-ink-2">
                {typeof head === 'string' ? head : (
                  <>
                    {head.lead}{head.ppl}.
                    {head.next && <> Next up: <span className="font-semibold text-ink">{head.next.title}</span>{head.next.when}.</>}
                  </>
                )}
              </motion.p>
            )}
            {overview && onBrief && (
              <motion.button {...rise(3)} onClick={onBrief}
                className="mt-5 group inline-flex items-center gap-2.5 h-11 pl-1.5 pr-5 rounded-full bg-ink text-canvas text-sm font-semibold hover:shadow-lift transition">
                <span className="w-8 h-8 rounded-full bg-brand text-on-brand flex items-center justify-center group-hover:scale-110 transition-transform"><Play size={14} fill="currentColor" /></span>
                Play your brief
              </motion.button>
            )}
          </div>
          {overview && (
            <motion.button {...rise(3)} onClick={() => onNavigate({ type: 'section', id: 'noise' })}
              className="glass glass-edge rounded-3xl px-5 py-4 flex items-center gap-4 text-left hover:shadow-lift transition w-fit">
              <span className="w-11 h-11 rounded-2xl bg-sunken flex items-center justify-center"><VolumeX size={20} className="text-ink-2" /></span>
              <span>
                <span className="block font-display text-[28px] leading-none font-semibold text-ink tabular-nums">{kept}</span>
                <span className="block mt-1 text-xs text-ink-3">promos &amp; alerts kept<br />out of your way</span>
              </span>
            </motion.button>
          )}
        </header>

        {!overview && (
          <div className="grid sm:grid-cols-2 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-36 rounded-3xl bg-sunken animate-pulse" />)}</div>
        )}

        {overview && (
          <>
            <div className="grid lg:grid-cols-[1.1fr_1fr] gap-4">
              <motion.div {...rise(3)}><WeekStrip action={action} onOpen={onOpen} onAddReminder={() => onAddReminder?.()}
                onCalendar={(d) => onNavigate({ type: 'calendar', date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })} /></motion.div>
              <motion.div {...rise(4)}><AskBox onAsk={onAsk} sections={sections} /></motion.div>
            </div>

            <ImportantSection items={important} sectionsById={sectionsById} onOpen={onOpen} notify={notify} onSeeAll={onAllImportant} />

            {action.length > 0 ? (
              <section>
                <h2 className="mb-4 flex items-baseline gap-3">
                  <span className="font-display text-2xl font-semibold tracking-tight text-ink">Needs you</span>
                  <Count n={focus.count} className="text-sm text-ink-3" />
                </h2>
                <LayoutGroup>
                  {focus.groups.map((g) => {
                    const empty = !g.items.length && !g.hidden;
                    // Groups stay mounted: the last card plays its exit first, then the empty group folds away.
                    return (
                      <motion.div key={g.key} layout initial={false}
                        animate={{ height: empty ? 0 : 'auto', opacity: empty ? 0 : 1, marginBottom: empty ? 0 : 24 }}
                        transition={{ duration: 0.4, delay: empty ? 0.32 : 0, ease: [0.4, 0, 0.2, 1], layout: { type: 'spring', stiffness: 260, damping: 32 } }}
                        className={empty ? 'overflow-hidden' : ''}>
                        <motion.p layout="position" className={`mb-3 text-xs font-semibold uppercase tracking-wider ${g.key === 'overdue' ? 'text-warn' : 'text-ink-3'}`}>
                          {g.label} <Count n={g.items.length + g.hidden} prefix="· " />
                        </motion.p>
                        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                          <AnimatePresence>
                            {g.items.map((t, i) => <ActionCard key={t.id} i={i} t={t} meta={sectionsById[t.category]} onOpen={onOpen} onDone={onDone} />)}
                          </AnimatePresence>
                        </div>
                        {g.hidden > 0 && (
                          <motion.button layout="position" onClick={() => focus.expand(g.key)}
                            className="mt-3 h-9 px-4 rounded-full border border-line text-sm font-semibold text-ink-2 hover:text-ink hover:bg-raised">
                            {g.key === 'later' ? `Show ${g.hidden} later` : `Show ${g.hidden} more`}
                          </motion.button>
                        )}
                      </motion.div>
                    );
                  })}
                </LayoutGroup>
              </section>
            ) : (
              <motion.div {...rise(5)} className="glass rounded-3xl flex items-center gap-4 p-6">
                <span className="w-12 h-12 rounded-2xl bg-brand-soft flex items-center justify-center"><PartyPopper size={22} className="text-brand" /></span>
                <div>
                  <p className="font-display text-lg font-semibold text-ink">All clear</p>
                  <p className="text-sm text-ink-3">No deadlines or tasks waiting. New ones will appear here.</p>
                </div>
              </motion.div>
            )}

            {/* after Needs you: what needs you now (snooze, people), then your plans, then history */}
            {woke.length > 0 && (
              <section>
                <h2 className="mb-4 font-display text-2xl font-semibold tracking-tight text-ink">Back from snooze</h2>
                <ul className="rounded-2xl border border-line bg-surface divide-y divide-line overflow-hidden">
                  {woke.map((t) => (
                    <Row key={t.id} icon={AlarmClock} title={t.subject} meta={`${t.from?.name || t.from?.email || ''} · back ${ago(t.wokeAt)}`} onClick={() => onOpen(t)} />
                  ))}
                </ul>
              </section>
            )}

            {people.length > 0 && (
              <section>
                <h2 className="mb-4 font-display text-2xl font-semibold tracking-tight text-ink">Waiting on you</h2>
                <div className="flex gap-3 overflow-x-auto custom-scrollbar pb-2 -mx-1 px-1">
                  {people.map((t, i) => (
                    <motion.button key={t.id} {...rise(i)} onClick={() => onOpen(t)} onMouseMove={spotlight}
                      className="spotlight glass glass-edge rounded-3xl p-4 w-64 shrink-0 text-left hover:shadow-lift transition">
                      <div className="flex items-center gap-3">
                        <Avatar name={t.from?.name} email={t.from?.email} size={40} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink truncate">{t.from?.name}</p>
                          <p className="text-xs text-ink-3">{formatReceived(t.date)}</p>
                        </div>
                      </div>
                      <p className="mt-3 text-sm font-medium text-ink truncate">{t.subject}</p>
                      <p className="mt-0.5 text-xs text-ink-3 line-clamp-2">{t.snippet}</p>
                    </motion.button>
                  ))}
                </div>
              </section>
            )}

            <UpcomingReminders reloadKey={remindersKey} onAdd={() => onAddReminder?.()} />

            <WaitingOnOthers onOpen={onOpen} />

            {done.length > 0 && <DoneList items={done} onOpen={onOpen} onUndo={(t) => onDone(t, false)} />}

            <OlderTasks onOpen={onOpen} />

            {bento.length > 0 && (
              <section>
                <h2 className="mb-4 font-display text-2xl font-semibold tracking-tight text-ink">Your sections</h2>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {bento.map((m, i) => (
                    <SectionCard key={m.id} i={i} meta={m} info={overview.sections?.[m.id]} wide={i < (4 - (bento.length % 4)) % 4}
                      onClick={() => onNavigate({ type: 'section', id: m.id })} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
