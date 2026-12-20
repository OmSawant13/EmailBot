import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Plus, Bell, Mail, Send, Check, Trash2, MapPin } from 'lucide-react';
import { getCalendar, updateReminder, deleteReminder } from '../../api';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const timeOf = (it) => it.time || (it.at ? new Date(it.at).toTimeString().slice(0, 5) : null);
const fmtTime = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

// Six weeks starting on the Monday on/before the 1st of the month.
function gridFor(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
}

function tone(it, today) {
  if (it.type === 'reminder') return it.done ? 'bg-sunken text-ink-3 line-through' : 'bg-brand text-on-brand';
  if (it.type === 'send') return 'bg-sunken text-ink-2';
  if (it.done) return 'bg-sunken text-ink-3 line-through';
  if (it.task && it.date < today) return 'tone-urgent';
  if (it.task) return 'bg-brand-soft text-brand-ink';
  return 'bg-sunken text-ink-2';
}

export default function CalendarView({ initialDate, onOpen, onAddReminder, notify, reloadKey, fetchItems = getCalendar }) {
  const today = ymd(new Date());
  const [selected, setSelected] = useState(initialDate || today);
  const [month, setMonth] = useState(() => { const [y, m] = (initialDate || today).split('-').map(Number); return new Date(y, m - 1, 1); });
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(null);
  const days = useMemo(() => gridFor(month), [month]);
  const reqRef = useRef(0);

  // A failed load must never look like an empty day: retry a few times, then say so with a Retry button.
  const load = useCallback(async () => {
    const req = ++reqRef.current;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const r = await fetchItems(ymd(days[0]), ymd(days[41]));
        if (req !== reqRef.current) return; // a newer month was asked for meanwhile
        setItems(r.items); setFailed(null); return;
      } catch (err) {
        if (req !== reqRef.current) return;
        if (attempt === 2) { setFailed(err.message || 'Could not load the calendar.'); setItems((x) => x || []); return; }
        await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
      }
    }
  }, [days, fetchItems]);
  useEffect(() => { load(); }, [load, reloadKey]);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  const byDay = useMemo(() => {
    const m = {};
    for (const it of items || []) (m[it.date] ||= []).push(it);
    for (const k of Object.keys(m)) m[k].sort((a, b) => (timeOf(a) || '99').localeCompare(timeOf(b) || '99'));
    return m;
  }, [items]);
  const dayItems = byDay[selected] || [];
  const selDate = new Date(`${selected}T00:00`);
  const shift = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const goToday = () => { setSelected(today); setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1)); };

  const toggleReminder = async (it) => {
    setItems((list) => list.map((x) => (x.type === 'reminder' && x.id === it.id ? { ...x, done: !x.done } : x)));
    await updateReminder(it.id, { done: !it.done }).catch(() => load());
  };
  const removeReminder = async (it) => {
    setItems((list) => list.filter((x) => !(x.type === 'reminder' && x.id === it.id)));
    await deleteReminder(it.id).catch(() => load());
    notify?.({ message: 'Reminder deleted' });
  };

  return (
    <div className="h-full overflow-y-auto custom-scrollbar">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-7 grid lg:grid-cols-[1fr_340px] gap-6">
        {/* month */}
        <section>
          <div className="flex items-center gap-2 mb-4">
            <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-ink mr-auto">
              {month.toLocaleDateString([], { month: 'long' })} <span className="text-ink-3 font-semibold">{month.getFullYear()}</span>
            </h1>
            <button onClick={goToday} className="h-9 px-3.5 rounded-xl border border-line text-sm font-semibold text-ink-2 hover:text-ink hover:bg-raised">Today</button>
            <button onClick={() => shift(-1)} aria-label="Previous month" className="w-9 h-9 rounded-xl border border-line flex items-center justify-center text-ink-2 hover:bg-raised"><ChevronLeft size={18} /></button>
            <button onClick={() => shift(1)} aria-label="Next month" className="w-9 h-9 rounded-xl border border-line flex items-center justify-center text-ink-2 hover:bg-raised"><ChevronRight size={18} /></button>
          </div>
          <div className="rounded-3xl border border-line bg-surface overflow-hidden">
            <div className="grid grid-cols-7 border-b border-line">
              {WEEK.map((w) => <div key={w} className="py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-ink-3">{w}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {days.map((d) => {
                const key = ymd(d);
                const list = byDay[key] || [];
                const inMonth = d.getMonth() === month.getMonth();
                const isSel = key === selected;
                const isToday = key === today;
                return (
                  <button key={key} onClick={() => setSelected(key)}
                    className={`relative min-h-[92px] sm:min-h-[104px] p-1.5 sm:p-2 text-left border-b border-r border-line [&:nth-child(7n)]:border-r-0 transition-colors
                      ${isSel ? 'bg-brand-soft/60' : 'hover:bg-raised'} ${inMonth ? '' : 'opacity-45'}`}>
                    <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-[13px] font-semibold
                      ${isToday ? 'bg-brand text-on-brand' : isSel ? 'text-ink' : 'text-ink-2'}`}>{d.getDate()}</span>
                    <div className="mt-1 space-y-0.5">
                      {list.slice(0, 3).map((it) => (
                        <div key={`${it.type}-${it.id}`} className={`hidden sm:block truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium ${tone(it, today)}`}>
                          {it.type === 'reminder' && '⏰ '}{it.title}
                        </div>
                      ))}
                      {list.length > 0 && <div className="sm:hidden flex gap-0.5">{list.slice(0, 4).map((it) => <span key={`${it.type}-${it.id}`} className={`w-1.5 h-1.5 rounded-full ${it.type === 'reminder' ? 'bg-brand' : it.done ? 'bg-line-strong' : 'mark-soon'}`} />)}</div>}
                      {list.length > 3 && <div className="hidden sm:block px-1.5 text-[11px] font-semibold text-ink-3">+{list.length - 3} more</div>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-ink-3">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-brand" /> Reminder</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-brand-soft border border-brand/30" /> Due / happening</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded tone-urgent" /> Past, not done</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-sunken" /> Done / info</span>
          </div>
        </section>

        {/* selected day */}
        <aside className="lg:sticky lg:top-0 self-start rounded-3xl border border-line bg-surface p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-3">{selected === today ? 'Today' : selDate.toLocaleDateString([], { weekday: 'long' })}</p>
          <h2 className="font-display text-2xl font-bold text-ink">{selDate.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}</h2>
          <button onClick={() => onAddReminder({ date: selected })}
            className="mt-4 w-full h-11 rounded-full bg-brand text-on-brand text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-brand-hover">
            <Plus size={17} /> Add a reminder
          </button>
          <div className="mt-5">
            {!items && <div className="h-16 rounded-2xl bg-sunken animate-pulse" />}
            {failed && (
              <div className="mb-3 rounded-2xl border border-line p-3 text-sm text-ink-2 flex items-center gap-3">
                <span className="flex-1">Couldn't load your calendar. {failed}</span>
                <button onClick={() => { setFailed(null); load(); }} className="h-8 px-3 rounded-lg bg-sunken font-semibold text-ink hover:bg-raised">Retry</button>
              </div>
            )}
            {items && !failed && dayItems.length === 0 && <p className="text-sm text-ink-3">Nothing on this day.</p>}
            <AnimatePresence initial={false}>
              <ul className="space-y-2">
                {dayItems.map((it) => (
                  <motion.li key={`${it.type}-${it.id}`} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                    className="group rounded-2xl border border-line p-3">
                    <div className="flex items-start gap-3">
                      <span className={`w-8 h-8 shrink-0 rounded-xl flex items-center justify-center ${it.type === 'reminder' ? 'bg-brand text-on-brand' : 'bg-sunken text-ink-2'}`}>
                        {it.type === 'reminder' ? <Bell size={15} /> : it.type === 'send' ? <Send size={15} /> : it.done ? <Check size={15} /> : <Mail size={15} />}
                      </span>
                      <button onClick={() => (it.type === 'mail' ? onOpen(it.id) : it.threadId ? onOpen(it.threadId) : null)} className="flex-1 min-w-0 text-left">
                        <p className={`text-sm font-semibold ${it.done ? 'text-ink-3 line-through' : 'text-ink'}`}>{it.title}</p>
                        <p className="mt-0.5 text-xs text-ink-3 truncate">
                          {[fmtTime(timeOf(it)), it.label, it.from, it.type === 'send' && it.to ? `to ${it.to}` : null, it.type === 'reminder' && it.subject ? `about ${it.subject}` : null].filter(Boolean).join(' · ')}
                        </p>
                        {it.place && <p className="mt-0.5 text-xs text-ink-3 flex items-center gap-1"><MapPin size={11} />{it.place}</p>}
                        {it.type === 'mail' && it.done && <p className="mt-0.5 text-[11px] font-semibold text-ink-3">Done</p>}
                      </button>
                      {it.type === 'reminder' && (
                        <span className="flex gap-0.5 opacity-60 group-hover:opacity-100">
                          <button onClick={() => toggleReminder(it)} title={it.done ? 'Not done' : 'Done'} className="p-1.5 rounded-lg hover:bg-raised text-ink-2"><Check size={15} /></button>
                          <button onClick={() => removeReminder(it)} title="Delete" className="p-1.5 rounded-lg hover:bg-raised text-ink-2"><Trash2 size={15} /></button>
                        </span>
                      )}
                    </div>
                  </motion.li>
                ))}
              </ul>
            </AnimatePresence>
          </div>
        </aside>
      </div>
    </div>
  );
}
