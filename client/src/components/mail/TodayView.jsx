import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Sparkles, ArrowUp, ArrowUpRight, VolumeX, PartyPopper } from 'lucide-react';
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

// One sentence that says what matters most right now.
function headline(action, people) {
  if (!action.length && !people.length) return "Nothing needs you right now. Enjoy it.";
  const next = action.find((t) => t.due) || action[0];
  const n = next ? daysUntil(next.due) : null;
  const when = n === null ? '' : n <= 0 ? ', due today' : n === 1 ? ', due tomorrow' : `, due in ${n} days`;
  const lead = action.length ? `${action.length} thing${action.length > 1 ? 's' : ''} need${action.length > 1 ? '' : 's'} you` : '';
  const ppl = people.length ? `${lead ? ', and ' : ''}${people.length} ${people.length > 1 ? 'people are' : 'person is'} waiting for a reply` : '';
  return { lead, ppl, next: next && { title: next.actionTitle || next.subject, when } };
}

// ------------------------------------------------------------------ 7-day strip
function WeekStrip({ action, onOpen }) {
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
            ) : (
              <p className="px-2 py-2.5 text-sm text-ink-3">Nothing due {active === 0 ? 'today' : `on ${sel.d.toLocaleDateString([], { weekday: 'long' })}`}.</p>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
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
        {suggestionsFor(sections).map((s) => (
          <button key={s} onClick={() => submit(s)}
            className="px-3 h-8 rounded-full bg-raised hover:bg-brand-soft hover:text-brand-ink text-xs font-medium text-ink-2 transition">
            {s}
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
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 60, scale: 0.95, transition: { duration: 0.25 } }}
      transition={{ duration: 0.4, delay: 0.03 * i, ease: [0.22, 1, 0.36, 1] }}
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

export default function TodayView({ user, overview, loading, sections = [], sectionsById, onOpen, onNavigate, onAsk, onDone }) {
  const firstName = (user.displayName || '').split(' ')[0];
  const action = overview?.action || [];
  const people = overview?.people || [];
  const head = overview ? headline(action, people) : null;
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
              <motion.div {...rise(3)}><WeekStrip action={action} onOpen={onOpen} /></motion.div>
              <motion.div {...rise(4)}><AskBox onAsk={onAsk} sections={sections} /></motion.div>
            </div>

            {action.length > 0 ? (
              <section>
                <h2 className="mb-4 flex items-baseline gap-3">
                  <span className="font-display text-2xl font-semibold tracking-tight text-ink">Needs you</span>
                  <span className="text-sm text-ink-3 tabular-nums">{action.length}</span>
                </h2>
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  <AnimatePresence mode="popLayout">
                    {action.map((t, i) => <ActionCard key={t.id} i={i} t={t} meta={sectionsById[t.category]} onOpen={onOpen} onDone={onDone} />)}
                  </AnimatePresence>
                </div>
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
