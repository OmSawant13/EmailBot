import { useEffect, useRef, useState } from 'react';
import {
  Sparkles, Mail, Plus, Trash2, ShieldCheck, Check, Loader2, AlertTriangle, Inbox, Layers, Wand2, VolumeX,
  ArrowRight, RotateCw, CalendarClock,
} from 'lucide-react';
import { connectGmail, startSetup, getProfile, saveSections, suggestSections, GmailNotConnectedError } from '../../api';
import { SECTION_ICONS } from '../../lib/sections';
import { Logo } from './TopBar';
import Background from '../Background';

// ------------------------------------------------------------------ layout pieces
const STEPS = ['Connect Gmail', 'Read your mail', 'Pick sections'];


function Stepper({ step }) {
  return (
    <ol className="flex items-center gap-2 text-xs">
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <li key={label} className="flex items-center gap-2">
            <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors ${
              active ? 'bg-brand text-on-brand' : done ? 'bg-brand-soft text-brand-ink' : 'bg-surface/70 text-ink-3'}`}>
              {done ? <Check size={12} strokeWidth={3} /> : <span className="font-semibold">{i + 1}</span>}
              <span className="hidden sm:inline font-medium">{label}</span>
            </span>
            {i < STEPS.length - 1 && <span className={`w-4 sm:w-6 h-px ${done ? 'bg-brand/40' : 'bg-line-strong'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

function Shell({ step, wide, children }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-canvas">
      <Background />
      <div className="relative z-10 min-h-screen flex flex-col">
        <header className="flex items-center justify-between gap-4 px-5 sm:px-8 py-5">
          <Logo />
          <Stepper step={step} />
        </header>
        <main className="flex-1 flex items-center justify-center px-4 pb-10">
          <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} glass glass-edge rounded-[32px] shadow-pop p-6 sm:p-10 animate-[rise_.35s_ease-out]`}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

function ErrorNote({ children }) {
  return (
    <div className="mt-5 flex gap-3 rounded-2xl note-warn px-4 py-3 text-sm">
      <AlertTriangle size={18} className="shrink-0 mt-0.5" />
      <p className="leading-relaxed">{children}</p>
    </div>
  );
}

const primaryBtn = 'w-full h-12 rounded-2xl bg-brand text-on-brand font-semibold flex items-center justify-center gap-2 shadow-sm hover:bg-brand-hover hover:shadow-md active:scale-[.99] transition disabled:opacity-60 disabled:cursor-not-allowed';

// ------------------------------------------------------------------ step 1: connect
const CONNECT_ERRORS = {
  denied: 'You cancelled the Google permission screen.',
  missing_scopes: 'Please tick all the Gmail permissions on the Google screen. EmailBot needs them to read and sort your mail.',
  error: 'Connecting Gmail failed. Please try again.',
};

const PERKS = [
  { Icon: Layers, title: 'Sections made from your mail', text: 'College, jobs, events: whatever you actually get.' },
  { Icon: CalendarClock, title: 'Today view', text: 'Exams, deadlines and interviews with their dates.' },
  { Icon: VolumeX, title: 'Noise out of the way', text: 'Promotions and OTPs tucked aside, not deleted.' },
];

export function ConnectGmail({ user, returnStatus, onSignOut }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(CONNECT_ERRORS[returnStatus] || null);

  const connect = async () => {
    setBusy(true);
    try {
      const { url } = await connectGmail();
      window.location.href = url;
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const first = (user.displayName || '').split(' ')[0];
  return (
    <Shell step={0}>
      <div className="w-14 h-14 rounded-2xl bg-brand-soft border border-line flex items-center justify-center mb-6">
        <Mail className="text-brand" size={26} />
      </div>
      <h1 className="font-display text-[34px] leading-[1.05] font-bold tracking-[-0.02em] text-ink">
        {first ? `Hi ${first}, let's connect Gmail` : "Let's connect Gmail"}
      </h1>
      <p className="mt-3 text-[15px] text-ink-2 leading-relaxed">
        EmailBot shows your Gmail with the clutter sorted out. Google will ask for permission on the next screen.
      </p>

      <ul className="mt-6 space-y-3">
        {PERKS.map(({ Icon, title, text }) => (
          <li key={title} className="flex gap-3">
            <span className="w-9 h-9 shrink-0 rounded-xl bg-brand-soft flex items-center justify-center"><Icon size={17} className="text-brand" /></span>
            <span>
              <span className="block text-sm font-medium text-ink">{title}</span>
              <span className="block text-sm text-ink-3">{text}</span>
            </span>
          </li>
        ))}
      </ul>

      {error && <ErrorNote>{error}</ErrorNote>}
      <button onClick={connect} disabled={busy} className={`mt-8 ${primaryBtn}`}>
        {busy ? <><Loader2 size={18} className="animate-spin" /> Opening Google…</> : <>Connect Gmail <ArrowRight size={18} /></>}
      </button>
      <p className="mt-4 flex items-start gap-2 text-xs text-ink-3 leading-relaxed">
        <ShieldCheck size={15} className="text-brand shrink-0 mt-px" />
        EmailBot keeps a copy of recent mail text in your account so it can sort and search it. Disconnect any time.
      </p>
      <button onClick={onSignOut} className="mt-5 text-xs text-ink-3 hover:text-ink hover:underline">Use a different account</button>
    </Shell>
  );
}

// ------------------------------------------------------------------ step 2: read mail + discover
function Stage({ state, title, detail }) {
  return (
    <li className="flex items-center gap-3">
      <span className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center transition-colors ${
        state === 'done' ? 'bg-brand text-on-brand' : state === 'active' ? 'bg-brand-soft text-brand' : 'bg-sunken text-line-strong'}`}>
        {state === 'done' ? <Check size={14} strokeWidth={3} /> : state === 'active' ? <Loader2 size={14} className="animate-spin" /> : <span className="w-1.5 h-1.5 rounded-full bg-current" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block text-sm ${state === 'todo' ? 'text-ink-3' : 'text-ink font-medium'}`}>{title}</span>
        {detail && <span className="block text-xs text-ink-3">{detail}</span>}
      </span>
    </li>
  );
}

// Shows how long we've been going, so a slow first chunk doesn't look frozen.
function useElapsed(active) {
  const [secs, setSecs] = useState(0);
  const start = useRef(0);
  useEffect(() => {
    if (!active) return undefined;
    start.current = Date.now();
    const t = setInterval(() => setSecs(Math.floor((Date.now() - start.current) / 1000)), 1000);
    return () => { clearInterval(t); setSecs(0); };
  }, [active]);
  return secs;
}

export function SetupWizard({ profile, onDone, onNotConnected }) {
  const [setup, setSetup] = useState(profile.setup || { state: 'none' });
  const [error, setError] = useState(null);

  const running = ['syncing', 'discovering'].includes(setup.state);
  const elapsed = useElapsed(running);

  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => {
      getProfile().then((p) => setSetup(p.setup || { state: 'none' })).catch(() => {});
    }, 1500);
    return () => clearInterval(t);
  }, [running]);

  const begin = async () => {
    setError(null);
    try {
      await startSetup();
      setSetup({ state: 'syncing', done: 0, total: 0 });
    } catch (err) {
      if (err instanceof GmailNotConnectedError) onNotConnected();
      else setError(err.message);
    }
  };

  if (setup.state === 'proposed') {
    return (
      <Shell step={2} wide>
        <SectionEditor
          title="Your sections are ready"
          subtitle={setup.source === 'ai'
            ? `Made from your recent mail${setup.persona ? ` (looks like: ${setup.persona})` : ''}. Rename, remove or add any.`
            : "AI wasn't available, so here's a starter set. Edit it to fit your mail."}
          initial={setup.proposal}
          persona={setup.persona}
          saveLabel="Looks good, sort my inbox"
          onSaved={onDone}
        />
      </Shell>
    );
  }

  const { done = 0, total = 0 } = setup;
  const discovering = setup.state === 'discovering';
  const pct = discovering ? 100 : total ? Math.round((done / total) * 100) : 0;
  const readState = discovering ? 'done' : running ? 'active' : 'todo';
  const slow = running && !discovering && done === 0 && elapsed > 8;

  return (
    <Shell step={1}>
      <div className="w-14 h-14 rounded-2xl bg-brand-soft border border-line flex items-center justify-center mb-6">
        <Wand2 className="text-brand" size={26} />
      </div>
      <h1 className="font-display text-[34px] leading-[1.05] font-bold tracking-[-0.02em] text-ink">Let's organize your inbox</h1>
      <p className="mt-3 text-[15px] text-ink-2 leading-relaxed">
        EmailBot reads your recent mail, spots the kinds of mail you get, and suggests sections that fit you.
      </p>

      {setup.state === 'error' && <ErrorNote>{setup.error || 'Something went wrong.'}</ErrorNote>}
      {error && <ErrorNote>{error}</ErrorNote>}

      {running ? (
        <div className="mt-8">
          <div className="flex items-end justify-between mb-2">
            <span className="text-3xl font-semibold tabular-nums text-ink">{pct}<span className="text-lg text-ink-3">%</span></span>
            <span className="text-xs text-ink-3 tabular-nums">{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</span>
          </div>
          <div className="h-2.5 rounded-full bg-sunken overflow-hidden">
            <div className="relative h-full rounded-full ai-gradient overflow-hidden transition-[width] duration-700 ease-out"
              style={{ width: `${Math.max(3, pct)}%` }}>
              <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,.45),transparent)] animate-[shimmer_1.6s_infinite]" />
            </div>
          </div>

          <ul className="mt-7 space-y-4">
            <Stage state={readState} title="Reading your mail"
              detail={total ? `${done} of ${total} conversations` : 'Looking up your inbox…'} />
            <Stage state={discovering ? 'active' : 'todo'} title="Finding what kinds of mail you get" />
            <Stage state="todo" title="Suggesting your sections" />
          </ul>

          <p className="mt-7 text-xs text-ink-3 leading-relaxed">
            {slow ? 'Getting the AI ready. The very first run takes a little longer.' : 'Usually 1–2 minutes. You can leave this tab open.'}
          </p>
        </div>
      ) : (
        <>
          {setup.state !== 'error' && (
            <div className="mt-6 grid grid-cols-3 gap-3 text-center">
              {[{ Icon: Inbox, t: 'Reads ~300 mails' }, { Icon: Layers, t: '4–7 sections' }, { Icon: ShieldCheck, t: 'Nothing deleted' }].map(({ Icon, t }) => (
                <div key={t} className="rounded-2xl bg-canvas px-2 py-4">
                  <Icon size={18} className="mx-auto text-brand" />
                  <p className="mt-2 text-xs font-medium text-ink-2">{t}</p>
                </div>
              ))}
            </div>
          )}
          <button onClick={begin} className={`mt-8 ${primaryBtn}`}>
            {setup.state === 'error' ? <><RotateCw size={17} /> Try again</> : <>Start <ArrowRight size={18} /></>}
          </button>
        </>
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------ step 3 / settings: edit sections
const ICON_NAMES = Object.keys(SECTION_ICONS);
// Same order as the app's section colors (lib/sections.js), so a section keeps its color.
const TINTS = Array.from({ length: 7 }, (_, i) => `tint-${i}`); // same order as lib/sections.js

function IconPicker({ value, tint, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const Icon = SECTION_ICONS[value] || SECTION_ICONS.Tag;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} title="Change icon"
        className={`w-11 h-11 rounded-xl flex items-center justify-center ring-offset-2 hover:ring-2 hover:ring-line transition ${tint}`}>
        <Icon size={19} />
      </button>
      {open && (
        <div className="absolute z-20 top-12 left-0 w-56 p-2 grid grid-cols-6 gap-1 bg-surface rounded-2xl border border-line shadow-xl">
          {ICON_NAMES.map((n) => {
            const I = SECTION_ICONS[n];
            return (
              <button key={n} type="button" title={n} onClick={() => { onChange(n); setOpen(false); }}
                className={`w-8 h-8 rounded-lg flex items-center justify-center hover:bg-raised ${n === value ? 'bg-brand-soft text-brand' : 'text-ink-2'}`}>
                <I size={16} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SectionEditor({ title, subtitle, initial, persona, saveLabel = 'Save', onSaved, onCancel, canSuggest = false }) {
  const [items, setItems] = useState(() => (initial || []).map((s) => ({ ...s })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggested, setSuggested] = useState(false);
  const [personaNow, setPersonaNow] = useState(persona);

  // Ask the AI to propose sections again from the mail already synced (replaces the list; Save to apply).
  const suggest = async () => {
    setSuggesting(true);
    setError(null);
    try {
      const res = await suggestSections();
      setItems(res.sections.map((s) => ({ ...s })));
      if (res.persona) setPersonaNow(res.persona);
      setSuggested(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSuggesting(false);
    }
  };

  const update = (i, patch) => setItems((prev) => prev.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { sections } = await saveSections(items.filter((s) => s.name.trim()), personaNow);
      onSaved(sections);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div>
      <h1 className="font-display text-[32px] leading-[1.05] font-bold tracking-[-0.02em] text-ink">{title}</h1>
      {subtitle && <p className="mt-2 text-[15px] text-ink-2 leading-relaxed">{subtitle}</p>}
      {canSuggest && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3">
          <Sparkles size={16} className="text-brand-ink shrink-0" />
          <p className="flex-1 min-w-[200px] text-sm text-ink-2">
            {suggested ? 'New suggestion from your mail. Edit it, then save to re-sort.' : 'Not happy with these? Let the AI look at your mail again and suggest sharper sections.'}
          </p>
          <button onClick={suggest} disabled={suggesting}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-surface border border-line text-sm font-semibold text-ink hover:border-line-strong disabled:opacity-60">
            {suggesting ? <><Loader2 size={15} className="animate-spin" /> Thinking…</> : <><RotateCw size={15} /> Suggest again</>}
          </button>
        </div>
      )}

      <ul className="mt-6 space-y-2.5">
        {items.map((s, i) => (
          <li key={i} className="group flex gap-3 p-3 rounded-2xl border border-line bg-surface hover:border-line-strong focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10 transition">
            <IconPicker value={s.icon} tint={TINTS[i % TINTS.length]} onChange={(icon) => update(i, { icon })} />
            <div className="flex-1 min-w-0">
              <input value={s.name} onChange={(e) => update(i, { name: e.target.value })} placeholder="Section name" maxLength={24}
                className="w-full text-[15px] font-medium text-ink placeholder:text-ink-3 bg-transparent focus:outline-none" />
              <textarea value={s.description} onChange={(e) => update(i, { description: e.target.value })} rows={2} maxLength={240}
                placeholder="Which mails belong here? The AI reads this when sorting."
                className="mt-0.5 w-full text-[13px] leading-snug text-ink-3 placeholder:text-ink-3 bg-transparent focus:outline-none resize-none" />
            </div>
            <button onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))} aria-label="Remove section"
              className="self-start p-2 rounded-full text-ink-3 opacity-60 group-hover:opacity-100 hover:bg-raised hover:text-warn transition">
              <Trash2 size={16} />
            </button>
          </li>
        ))}
        {items.length < 12 && (
          <li>
            <button onClick={() => setItems((p) => [...p, { name: '', description: '', icon: 'Tag' }])}
              className="w-full flex items-center justify-center gap-2 h-12 rounded-2xl border-2 border-dashed border-line text-sm font-medium text-ink-3 hover:border-brand hover:text-brand hover:bg-canvas transition">
              <Plus size={16} /> Add section
            </button>
          </li>
        )}
      </ul>

      <div className="mt-5 flex flex-wrap gap-2 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1"><Inbox size={12} /> Other</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1"><VolumeX size={12} /> Noise</span>
        <span className="py-1">are always there. Mails that need action also show on Today.</span>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="mt-7 flex gap-3">
        <button onClick={save} disabled={busy || !items.some((s) => s.name.trim())} className={`flex-1 ${primaryBtn}`}>
          {busy ? <><Loader2 size={18} className="animate-spin" /> Saving…</> : <>{saveLabel} <ArrowRight size={18} /></>}
        </button>
        {onCancel && <button onClick={onCancel} className="h-12 px-6 rounded-2xl border border-line-strong text-sm font-medium text-ink-2 hover:bg-raised">Cancel</button>}
      </div>
    </div>
  );
}
