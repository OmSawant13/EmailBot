import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Archive, Trash2, Mail, ShieldAlert, Reply, ReplyAll, Forward, Paperclip, Download, Star, Inbox, Check, Flag,
  ChevronDown, FileText, Image as ImageIcon, ChevronUp, ChevronDown as Down,
  ShieldCheck,
} from 'lucide-react';
import { getThread, downloadAttachment, GmailNotConnectedError } from '../../api';
import { stripTrackers } from '../../lib/privacy';
import { formatFull, formatReceived } from '../../lib/format';
import { DueChip, Avatar } from './ThreadList';
import SmartActions, { KindBadge } from './SmartActions';
import { hasSmartActions } from '../../lib/kinds';
import Composer from './Composer';

// HTML mail renders in a sandboxed iframe: no scripts, links open in a new tab.
// Mail is designed for white paper, so it stays on a white card even in dark mode.
function srcDoc(html) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'">
<base target="_blank">
<style>body{margin:0;padding:2px;font-family:Inter,Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1f2329;word-wrap:break-word}img{max-width:100%;height:auto}a{color:#4f46e5}</style>
</head><body>${html}</body></html>`;
}

function HtmlBody({ html, onBlocked }) {
  const ref = useRef(null);
  const observer = useRef(null);
  const [height, setHeight] = useState(160);
  // The mail keeps changing size after load (images, web fonts), so keep measuring
  // instead of measuring once; otherwise long mails get cut off.
  const measure = () => {
    const doc = ref.current?.contentDocument;
    if (!doc?.body) return;
    const h = Math.max(doc.body.scrollHeight, doc.body.offsetHeight, doc.documentElement.scrollHeight);
    setHeight((prev) => (Math.abs(prev - (h + 8)) > 2 ? h + 8 : prev));
  };
  const onLoad = () => {
    const doc = ref.current?.contentDocument;
    if (!doc?.body) return;
    measure();
    observer.current?.disconnect();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(doc.body);
    for (const img of doc.images) img.addEventListener('load', measure, { once: true });
  };
  useEffect(() => () => observer.current?.disconnect(), []);
  const clean = useMemo(() => stripTrackers(html), [html]);
  useEffect(() => { if (clean.blocked) onBlocked?.(clean.blocked); }, [clean.blocked, onBlocked]);
  return (
    <div className="rounded-xl bg-white dark:p-4 dark:ring-1 dark:ring-line">
      <iframe ref={ref} title="Message" srcDoc={srcDoc(clean.html)} style={{ height }} className="w-full border-0 block"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" onLoad={onLoad} />
    </div>
  );
}

function quoteOf(m) {
  const text = (m.text || '').trim() || m.snippet;
  return `On ${formatFull(m.date)}, ${m.from.name} <${m.from.email}> wrote:\n${text.split('\n').map((l) => `> ${l}`).join('\n')}`;
}

const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function Message({ m, expanded, last, onToggle, onDownload, onBlocked }) {
  if (!expanded) {
    return (
      <button onClick={onToggle} className="w-full flex items-center gap-3 px-4 sm:px-6 py-3 border-b border-line text-left hover:bg-raised transition">
        <Avatar name={m.from.name} email={m.from.email} size={30} />
        <span className="w-32 sm:w-44 shrink-0 truncate text-sm font-medium text-ink">{m.from.name}</span>
        <span className="flex-1 truncate text-sm text-ink-3">{m.snippet}</span>
        <span className="text-xs text-ink-3 shrink-0 tabular-nums">{formatReceived(m.date)}</span>
      </button>
    );
  }
  return (
    <article className={`px-4 sm:px-6 py-5 ${last ? '' : 'border-b border-line'}`}>
      <header className="flex items-start gap-3 mb-4 cursor-pointer" onClick={onToggle}>
        <Avatar name={m.from.name} email={m.from.email} size={40} />
        <div className="flex-1 min-w-0">
          <p className="truncate text-[15px]">
            <span className="font-semibold text-ink">{m.from.name}</span>{' '}
            <span className="text-xs text-ink-3">&lt;{m.from.email}&gt;</span>
          </p>
          <p className="text-xs text-ink-3 truncate mt-0.5">to {m.to}{m.cc ? `, cc ${m.cc}` : ''}</p>
        </div>
        <span className="text-xs text-ink-3 shrink-0 tabular-nums pt-1">{formatFull(m.date)}</span>
      </header>
      <div className="sm:pl-[52px]">
        {m.html ? <HtmlBody html={m.html} onBlocked={onBlocked} /> : <pre className="whitespace-pre-wrap font-sans text-[14px] leading-relaxed text-ink">{m.text || m.snippet}</pre>}
        {m.attachments?.length > 0 && (
          <div className="mt-5">
            <p className="text-xs font-medium text-ink-3 mb-2 flex items-center gap-1.5">
              <Paperclip size={13} /> {m.attachments.length} attachment{m.attachments.length > 1 ? 's' : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              {m.attachments.map((a) => {
                const Icon = a.mimeType?.startsWith('image/') ? ImageIcon : FileText;
                return (
                  <button key={a.id} onClick={() => onDownload(m.id, a)}
                    className="group flex items-center gap-3 w-[220px] p-2.5 pr-3 rounded-xl border border-line bg-surface hover:border-brand/40 hover:shadow-soft text-left transition">
                    <span className="w-9 h-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0"><Icon size={17} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{a.filename}</span>
                      <span className="block text-[11px] text-ink-3">{fmtSize(a.size || 0)}</span>
                    </span>
                    <Download size={15} className="text-ink-3 group-hover:text-brand shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function SectionPicker({ value, options, onPick, remember, setRemember }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const current = options.find((o) => o.id === value);
  if (!current) return null;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} title="Section"
        className={`flex items-center gap-1.5 h-8 pl-2 pr-2 rounded-lg text-xs font-medium transition ${current.chip} hover:brightness-95`}>
        <current.Icon size={14} /> {current.name} <ChevronDown size={13} className="opacity-70" />
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-30 w-64 p-1.5 rounded-xl bg-surface border border-line shadow-pop animate-[pop_.12s_ease-out]">
          <p className="px-2.5 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Move to section</p>
          {options.map((s) => (
            <button key={s.id} onClick={() => { setOpen(false); if (s.id !== value) onPick(s.id); }}
              className={`w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-sm ${s.id === value ? 'bg-select text-ink font-medium' : 'text-ink-2 hover:bg-raised'}`}>
              <s.Icon size={16} className={s.dot} /> <span className="flex-1 text-left">{s.name}</span>
              {s.id === value && <Check size={15} className="text-brand" />}
            </button>
          ))}
          <label className="mt-1.5 flex items-center gap-2 px-2.5 py-2 border-t border-line text-xs text-ink-2 cursor-pointer">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[var(--brand)]" />
            Also for future mail from this sender
          </label>
        </div>
      )}
    </div>
  );
}

export default function ThreadView({
  threadId, sectionsById, sections, gmailEmail, onBack, onAction, onMove, onDone, onNotConnected, notify, position, onPrev, onNext,
}) {
  const [thread, setThread] = useState(null);
  const [error, setError] = useState(null);
  const [expanded, setExpanded] = useState(new Set());
  const [reply, setReply] = useState(null);
  const [rememberSender, setRememberSender] = useState(true);
  const [trackers, setTrackers] = useState({}); // message id -> tracking images removed
  const reportBlocked = (id, n) => setTrackers((prev) => (prev[id] === n ? prev : { ...prev, [id]: n }));
  const blockedTotal = Object.values(trackers).reduce((a, b) => a + b, 0);

  useEffect(() => {
    let cancelled = false;
    getThread(threadId)
      .then((t) => {
        if (cancelled) return;
        setThread(t);
        const last = t.messages[t.messages.length - 1];
        setExpanded(new Set([...t.messages.filter((m) => m.unread).map((m) => m.id), last?.id]));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof GmailNotConnectedError) onNotConnected();
        else setError(err.message);
      });
    return () => { cancelled = true; };
  }, [threadId, onNotConnected]);

  const act = (action) => {
    onAction([threadId], action);
    if (['archive', 'trash', 'spam', 'unread'].includes(action)) onBack();
    if (action === 'star' || action === 'unstar') setThread((t) => ({ ...t, starred: action === 'star' }));
  };

  const download = (mid, a) => downloadAttachment(mid, a).catch((err) => notify({ message: err.message }));

  const startReply = (mode) => {
    const msgs = thread.messages;
    const target = [...msgs].reverse().find((m) => !m.labelIds.includes('SENT')) || msgs[msgs.length - 1];
    const me = (gmailEmail || '').toLowerCase();
    const subject = thread.subject;
    if (mode === 'forward') {
      const last = msgs[msgs.length - 1];
      setReply({
        mode, subject: /^fwd?:/i.test(subject) ? subject : `Fwd: ${subject}`, replyToMessageId: last.id,
        body: `\n\n---------- Forwarded message ---------\nFrom: ${last.from.name} <${last.from.email}>\nDate: ${formatFull(last.date)}\nSubject: ${last.subject}\nTo: ${last.to}\n\n${(last.text || last.snippet || '').trim()}`,
        includeOriginalAttachments: last.attachments?.length > 0, originalAttachments: last.attachments,
      });
    } else {
      const toAddr = target.replyTo || `${target.from.name} <${target.from.email}>`;
      let cc = '';
      if (mode === 'replyAll') {
        cc = [target.to, target.cc].filter(Boolean).join(', ').split(',').map((s) => s.trim())
          .filter((s) => s && !s.toLowerCase().includes(me) && !s.toLowerCase().includes(target.from.email)).join(', ');
      }
      setReply({
        mode, to: toAddr, cc, subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`,
        replyToMessageId: target.id, quote: quoteOf(target),
      });
    }
  };

  // Keyboard r / a / f (dispatched by App's shortcut handler).
  const replyRef = useRef(startReply);
  useEffect(() => { replyRef.current = startReply; });
  useEffect(() => {
    const onKey = (e) => { if (thread && !reply) replyRef.current(e.detail); };
    window.addEventListener('mail:reply', onKey);
    return () => window.removeEventListener('mail:reply', onKey);
  }, [thread, reply]);

  const inInbox = thread?.labelIds?.includes('INBOX');
  const sectionOptions = sections ? [...sections.map((s) => sectionsById[s.id]), sectionsById.other, sectionsById.noise] : [];
  const collapsedCount = thread ? thread.messages.filter((m) => !expanded.has(m.id)).length : 0;

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="h-12 shrink-0 flex items-center gap-0.5 px-2 sm:px-3 border-b border-line">
        <Btn icon={ArrowLeft} title="Back (u)" onClick={onBack} />
        {thread && (
          <>
            <span className="w-px h-5 bg-line mx-1.5" />
            {inInbox ? <Btn icon={Archive} title="Archive (e)" onClick={() => act('archive')} /> : <Btn icon={Inbox} title="Move to Inbox" onClick={() => act('inbox')} />}
            <Btn icon={ShieldAlert} title="Report spam (!)" onClick={() => act('spam')} />
            <Btn icon={Trash2} title="Delete (#)" onClick={() => act('trash')} />
            <Btn icon={Mail} title="Mark as unread" onClick={() => act('unread')} />
            <Btn icon={Star} title={thread.starred ? 'Unstar (s)' : 'Star (s)'} onClick={() => act(thread.starred ? 'unstar' : 'star')}
              className={thread.starred ? 'text-[oklch(74%_0.1_80)] [&>svg]:fill-current' : ''} />
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          {thread?.category && sections && (
            <SectionPicker value={thread.category} options={sectionOptions} remember={rememberSender} setRemember={setRememberSender}
              onPick={(id) => { onMove([threadId], id, rememberSender); setThread((t) => ({ ...t, category: id })); }} />
          )}
          {position && (
            <span className="hidden md:flex items-center ml-2 text-xs text-ink-3 tabular-nums">
              {position}
              <Btn icon={ChevronUp} title="Newer (k)" onClick={onPrev} />
              <Btn icon={Down} title="Older (j)" onClick={onNext} />
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {error && <p className="m-6 px-4 py-3 rounded-xl text-sm note-warn">{error}</p>}
        {!thread && !error && (
          <div className="max-w-3xl mx-auto p-6 space-y-4">
            <div className="h-7 w-2/3 rounded-lg bg-sunken animate-pulse" />
            <div className="flex gap-3"><div className="w-10 h-10 rounded-full bg-sunken animate-pulse" /><div className="flex-1 space-y-2 pt-1"><div className="h-3 w-40 rounded bg-sunken animate-pulse" /><div className="h-3 w-60 rounded bg-sunken animate-pulse" /></div></div>
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-3 rounded bg-sunken animate-pulse" style={{ width: `${95 - i * 12}%` }} />)}
          </div>
        )}
        {thread && (
          <div className="max-w-4xl mx-auto pb-10 animate-[fade_.2s_ease-out]">
            <div className="px-4 sm:px-6 pt-6 pb-3">
              <h1 className="font-display text-[26px] sm:text-[30px] leading-tight font-bold tracking-[-0.02em] text-ink">{thread.subject || '(no subject)'}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                <DueChip due={thread.due} />
                <KindBadge kind={thread.kind} label={thread.facts?.label} />
                {thread.facts?.topic && <span className="px-1.5 h-5 inline-flex items-center rounded-md bg-sunken text-ink-2 text-[11px] font-medium">{thread.facts.topic}</span>}
                <span>{thread.messages.length} message{thread.messages.length > 1 ? 's' : ''}</span>
                {blockedTotal > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 h-5 rounded-md bg-sunken text-ink-2 text-[11px] font-medium"
                    title="Hidden images that report when and where you open a mail were removed">
                    <ShieldCheck size={11} /> Blocked {blockedTotal} tracker{blockedTotal > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              {hasSmartActions(thread) && <div className="mt-3"><SmartActions t={{ ...thread, subject: thread.subject }} /></div>}
            </div>

            {thread.action && thread.actionTitle && (
              <div className={`mx-4 sm:mx-6 mb-3 flex items-center gap-3 rounded-2xl px-4 py-3 border transition
                ${thread.actionDone ? 'bg-brand-soft border-transparent' : 'bg-raised border-line'}`}>
                <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${thread.actionDone ? 'bg-brand text-on-brand' : 'tone-urgent'}`}>
                  {thread.actionDone ? <Check size={16} strokeWidth={2.6} /> : <Flag size={15} />}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">{thread.actionDone ? 'Done' : 'Needs your attention'}</p>
                  <p className="text-sm font-medium text-ink">{thread.actionTitle}</p>
                </div>
                <button onClick={() => { const done = !thread.actionDone; onDone({ id: threadId }, done); setThread((t) => ({ ...t, actionDone: done })); }}
                  className={`flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition
                    ${thread.actionDone ? 'text-brand-ink hover:bg-surface' : 'bg-surface text-ink-2 border border-line hover:border-brand hover:text-brand-ink'}`}>
                  {thread.actionDone ? 'Undo' : <><Check size={14} /> Mark done</>}
                </button>
              </div>
            )}

            <div className="mx-2 sm:mx-4 rounded-2xl border border-line bg-surface overflow-hidden">
              {collapsedCount > 2 && (
                <button onClick={() => setExpanded(new Set(thread.messages.map((m) => m.id)))}
                  className="w-full py-2 text-xs font-medium text-brand-ink bg-brand-soft/60 hover:bg-brand-soft border-b border-line">
                  Show {collapsedCount} earlier messages
                </button>
              )}
              {thread.messages.map((m, i) => (
                <Message key={m.id} m={m} onBlocked={(n) => reportBlocked(m.id, n)} last={i === thread.messages.length - 1} expanded={expanded.has(m.id)} onDownload={download}
                  onToggle={() => setExpanded((prev) => { const n = new Set(prev); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })} />
              ))}
            </div>

            <div className="px-2 sm:px-4 pt-5">
              {reply ? (
                <Composer key={reply.mode + reply.replyToMessageId} initial={reply} inline notify={notify}
                  onClose={({ sent }) => { setReply(null); if (sent) getThread(threadId).then(setThread).catch(() => {}); }} />
              ) : (
                <div className="flex flex-wrap gap-2 sm:pl-2">
                  <Pill icon={Reply} k="r" onClick={() => startReply('reply')}>Reply</Pill>
                  <Pill icon={ReplyAll} k="a" onClick={() => startReply('replyAll')}>Reply all</Pill>
                  <Pill icon={Forward} k="f" onClick={() => startReply('forward')}>Forward</Pill>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Btn({ icon: Icon, title, onClick, className = '' }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className={`p-2 rounded-lg hover:bg-raised text-ink-3 hover:text-ink transition ${className}`}>
      <Icon size={17} />
    </button>
  );
}

function Pill({ icon: Icon, children, k, onClick }) {
  return (
    <button onClick={onClick} className="group flex items-center gap-2 h-10 px-4 rounded-xl border border-line bg-surface text-sm font-medium text-ink-2 hover:text-ink hover:border-line-strong hover:shadow-soft transition">
      <Icon size={16} /> {children}
      <kbd className="text-[10px] font-sans text-ink-3 border border-line rounded px-1 ml-1 opacity-0 group-hover:opacity-100 transition">{k}</kbd>
    </button>
  );
}
