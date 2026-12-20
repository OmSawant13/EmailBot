import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Minus, Maximize2, Minimize2, ChevronUp, Paperclip, Trash2, Send, Loader2, Clock, Sparkles } from 'lucide-react';
import AiWriter from './AiWriter';

const AI_START = { instruction: '', options: null, applied: false, history: [] };
import { saveDraft, deleteDraft, scheduleSend } from '../../api';
import { queueSend, UNDO_MS } from '../../lib/outbox';
import { sendLaterPresets, formatWhen } from '../../lib/time';
import TimePicker from './TimePicker';

const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// One composer for new mail, reply, reply all, forward and drafts.
// initial: { mode, to, cc, bcc, subject, body, quote, replyToMessageId, draftId, includeOriginalAttachments, originalAttachments }
// inline = shown under a conversation; otherwise a floating Gmail-style window.
export default function Composer({ initial, inline = false, onClose, notify, onReopen }) {
  const [laterOpen, setLaterOpen] = useState(false);
  const [to, setTo] = useState(initial.to || '');
  const [cc, setCc] = useState(initial.cc || '');
  const [bcc, setBcc] = useState(initial.bcc || '');
  const [showCc, setShowCc] = useState(Boolean(initial.cc || initial.bcc));
  const [subject, setSubject] = useState(initial.subject || '');
  const [body, setBody] = useState(initial.body || '');
  const [files, setFiles] = useState(() => initial.files || []);
  const [busy, setBusy] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [full, setFull] = useState(false); // full-screen writing
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMemory, setAiMemory] = useState(AI_START);
  const aiMode = initial.mode === 'reply' || initial.mode === 'replyAll' ? 'reply' : initial.mode === 'forward' ? 'forward' : 'new';
  // Esc leaves full screen (it never closes the mail).
  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setFull(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [full]);
  const fileRef = useRef(null);
  const draftId = useRef(initial.draftId || null);

  const title = { reply: 'Reply', replyAll: 'Reply all', forward: 'Forward' }[initial.mode] || (subject || 'New Message');
  const hasContent = Boolean(to.trim() || subject.trim() !== (initial.subject || '').trim() || body.trim() || files.length);

  const payload = async () => ({
    mode: initial.mode || 'new',
    to, cc, bcc, subject,
    body: initial.quote ? `${body}\n\n${initial.quote}` : body,
    replyToMessageId: initial.replyToMessageId,
    includeOriginalAttachments: initial.includeOriginalAttachments,
    draftId: draftId.current || undefined,
    attachments: await Promise.all(files.map(async (f) => ({ filename: f.name, mimeType: f.type, data: await readAsBase64(f) }))),
  });

  // Everything needed to reopen this composer exactly as it was (undo send).
  const snapshot = () => ({
    ...initial, to, cc, bcc, subject, body, files, draftId: draftId.current || initial.draftId,
  });

  // Undo send: the mail waits a few seconds in the outbox before it really leaves.
  const send = async () => {
    if (!to.trim() && !cc.trim() && !bcc.trim()) return notify({ message: 'Please specify at least one recipient.' });
    // Blanks left by the AI writer ("[reason]") must not go out by accident.
    const blanks = [...new Set(`${subject}\n${body}`.match(/\[[^\]\n]{2,40}\]/g) || [])];
    if (blanks.length && !window.confirm(`This email still has blanks to fill in: ${blanks.slice(0, 3).join(', ')}${blanks.length > 3 ? '…' : ''}\n\nSend it anyway?`)) return;
    setBusy(true);
    try {
      const pl = await payload();
      const restore = snapshot();
      const cancel = queueSend(pl, {
        onSent: () => notify({ message: 'Message sent' }),
        onError: (err) => { notify({ message: `Not sent: ${err.message}`, error: true }); onReopen?.(restore); },
      });
      notify({ message: 'Sending…', undo: () => { cancel(); onReopen?.(restore); }, duration: UNDO_MS });
      onClose({ queued: true });
    } catch (err) {
      notify({ message: err.message, error: true });
      setBusy(false);
    }
  };

  // Send later: saved as a Gmail draft now, sent by EmailBot at the chosen time.
  const sendLater = async (time) => {
    setLaterOpen(false);
    if (!to.trim() && !cc.trim() && !bcc.trim()) return notify({ message: 'Please specify at least one recipient.' });
    setBusy(true);
    try {
      await scheduleSend(await payload(), time);
      notify({ message: `Scheduled for ${formatWhen(time)}` });
      onClose({ scheduled: true });
    } catch (err) {
      notify({ message: err.message, error: true });
      setBusy(false);
    }
  };

  // Closing with content saves a draft, like Gmail.
  const close = async () => {
    if (!hasContent) return onClose({});
    setBusy(true);
    try {
      const res = await saveDraft(await payload());
      draftId.current = res.draftId;
      notify({ message: 'Draft saved' });
    } catch (err) {
      notify({ message: `Draft not saved: ${err.message}` });
    }
    onClose({ draftSaved: true });
  };

  const discard = async () => {
    if (draftId.current) await deleteDraft(draftId.current).catch(() => {});
    notify({ message: 'Draft discarded' });
    onClose({ discarded: true });
  };

  // ⌘/Ctrl + Enter sends, like Gmail.
  const sendShortcut = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !busy) { e.preventDefault(); send(); } };

  const addFiles = (list) => setFiles((prev) => [...prev, ...Array.from(list)]);
  const totalSize = files.reduce((s, f) => s + f.size, 0);

  const field = 'w-full h-10 text-sm text-ink focus:outline-none bg-transparent placeholder:text-ink-3';
  const fields = (
    <>
      <div className="flex items-center border-b border-line px-4">
        <span className="text-sm text-ink-3 w-9">To</span>
        <input value={to} onChange={(e) => setTo(e.target.value)} className={field} autoFocus={!initial.to} />
        {!showCc && <button onClick={() => setShowCc(true)} className="text-xs font-medium text-ink-3 hover:text-ink px-1.5 py-1 rounded hover:bg-raised">Cc Bcc</button>}
      </div>
      {showCc && (
        <>
          <div className="flex items-center border-b border-line px-4">
            <span className="text-sm text-ink-3 w-9">Cc</span>
            <input value={cc} onChange={(e) => setCc(e.target.value)} className={field} />
          </div>
          <div className="flex items-center border-b border-line px-4">
            <span className="text-sm text-ink-3 w-9">Bcc</span>
            <input value={bcc} onChange={(e) => setBcc(e.target.value)} className={field} />
          </div>
        </>
      )}
      {!inline && (
        <div className="flex items-center border-b border-line px-4">
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className={field} />
        </div>
      )}
    </>
  );

  const aiPanel = aiOpen && (
    <AiWriter mode={aiMode} to={to} subject={subject} body={body} context={(initial.quote || '').slice(0, 4000)} wide={full}
      onApply={(r) => { if (r.subject && aiMode === 'new') setSubject(r.subject); setBody(r.body); }}
      onClose={() => setAiOpen(false)} memory={aiMemory} setMemory={setAiMemory} />
  );

  const bodyAndFooter = (
    <>
      {aiPanel}
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        autoFocus={Boolean(initial.to) || inline}
        placeholder="Write your message…"
        className={`w-full px-4 py-3 text-[14px] leading-relaxed text-ink bg-transparent focus:outline-none resize-none placeholder:text-ink-3 ${full ? 'flex-1 min-h-[300px] text-[15px] px-6' : inline ? 'min-h-[160px]' : 'flex-1 min-h-[220px]'}`}
      />
      {(files.length > 0 || initial.originalAttachments?.length > 0) && (
        <div className="px-4 pb-2 flex flex-wrap gap-2">
          {initial.includeOriginalAttachments && initial.originalAttachments?.map((a) => (
            <span key={a.id} className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-sunken text-xs text-ink-2"><Paperclip size={12} /> {a.filename}</span>
          ))}
          {files.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg bg-sunken text-xs text-ink-2">
              <Paperclip size={12} /> {f.name} <span className="text-ink-3">({fmtSize(f.size)})</span>
              <button onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="hover:text-warn" aria-label="Remove"><X size={12} /></button>
            </span>
          ))}
          {totalSize > 24 * 1048576 && <span className="text-xs text-warn">Over Gmail's 25 MB limit</span>}
        </div>
      )}
      <div className="flex items-center gap-2 px-4 py-3">
        <button onClick={send} disabled={busy} title="Send (⌘Enter)"
          className="flex items-center gap-2 h-10 pl-5 pr-4 rounded-xl bg-brand hover:bg-brand-hover text-on-brand text-sm font-semibold glow disabled:opacity-60 transition active:scale-[.98]">
          {busy ? <><Loader2 size={15} className="animate-spin" /> Sending</> : <>Send <Send size={14} /></>}
        </button>
        <span className="relative">
          <button onClick={() => setLaterOpen((o) => !o)} disabled={busy} title="Send later"
            className="h-10 px-2.5 rounded-xl border border-line text-ink-3 hover:text-ink hover:border-line-strong disabled:opacity-60">
            <Clock size={16} />
          </button>
          {laterOpen && (
            <TimePicker title="Send later" presets={sendLaterPresets()} align="left" place="bottom-12" onPick={sendLater} onClose={() => setLaterOpen(false)} />
          )}
        </span>
        <button onClick={() => setAiOpen((o) => !o)} title="Write with AI"
          className={`h-10 px-3 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition ${aiOpen ? 'bg-brand-soft text-brand-ink' : 'text-ink-2 hover:text-ink hover:bg-raised'}`}>
          <Sparkles size={16} /> <span className={full ? '' : 'hidden sm:inline'}>{aiMode === 'reply' ? 'Reply with AI' : 'Write with AI'}</span>
        </button>
        <button onClick={() => fileRef.current?.click()} className="p-2 rounded-lg hover:bg-raised text-ink-3 hover:text-ink" title="Attach files">
          <Paperclip size={18} />
        </button>
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <button onClick={discard} disabled={busy} className="ml-auto p-2 rounded-lg hover:bg-raised text-ink-3 hover:text-ink" title="Discard draft">
          <Trash2 size={18} />
        </button>
      </div>
    </>
  );

  // Full screen: a large writing sheet over the app (for long mails and the AI drafts side by side).
  if (full) {
    return createPortal(
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-6 bg-black/35 backdrop-blur-sm animate-[pop_.15s_ease-out]" onKeyDown={sendShortcut}>
        <div className="w-full h-full sm:h-[min(900px,94vh)] sm:max-w-4xl bg-surface sm:rounded-2xl border border-line shadow-pop flex flex-col overflow-hidden"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
          <div className="h-12 shrink-0 flex items-center px-5 border-b border-line">
            <span className="font-semibold text-ink truncate">{title}</span>
            <div className="ml-auto flex items-center gap-0.5">
              <button onClick={() => setFull(false)} className="p-1.5 rounded-md text-ink-3 hover:text-ink hover:bg-raised" title="Exit full screen (Esc)" aria-label="Exit full screen"><Minimize2 size={16} /></button>
              <button onClick={close} disabled={busy} className="p-1.5 rounded-md text-ink-3 hover:text-ink hover:bg-raised" title="Save and close" aria-label="Save and close"><X size={17} /></button>
            </div>
          </div>
          {fields}
          {bodyAndFooter}
        </div>
      </div>,
      document.body,
    );
  }

  if (inline) {
    return (
      <div className="rounded-2xl border border-line shadow-lift overflow-hidden bg-surface animate-[pop_.15s_ease-out]" onKeyDown={sendShortcut}>
        <div className="flex items-center px-4 pt-2.5 text-xs font-medium text-ink-3">
          {title}
          <button onClick={() => setFull(true)} className="ml-auto p-1 rounded-md hover:bg-raised" title="Full screen" aria-label="Full screen"><Maximize2 size={14} /></button>
          <button onClick={close} className="p-1 rounded-md hover:bg-raised" aria-label="Close"><X size={16} /></button>
        </div>
        {fields}
        {bodyAndFooter}
      </div>
    );
  }

  return (
    <div onKeyDown={sendShortcut} className={`fixed z-40 bottom-0 right-0 sm:right-6 w-full sm:w-[560px] bg-surface border border-line rounded-t-2xl shadow-pop flex flex-col animate-[pop_.18s_ease-out]
      ${minimized ? 'h-11' : 'h-[85vh] sm:h-[580px]'}`}>
      <div className="h-11 shrink-0 flex items-center px-4 rounded-t-2xl bg-ink text-sm font-medium text-surface cursor-pointer"
        onClick={() => setMinimized((m) => !m)}>
        <span className="truncate">{title}</span>
        <div className="ml-auto flex items-center" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => setMinimized((m) => !m)} className="p-1.5 rounded-md hover:bg-white/15 dark:hover:bg-black/10" aria-label={minimized ? 'Open' : 'Minimize'}>
            {minimized ? <ChevronUp size={16} /> : <Minus size={16} />}
          </button>
          <button onClick={() => { setMinimized(false); setFull(true); }} className="p-1.5 rounded-md hover:bg-white/15 dark:hover:bg-black/10" title="Full screen" aria-label="Full screen">
            <Maximize2 size={14} />
          </button>
          <button onClick={close} disabled={busy} className="p-1.5 rounded-md hover:bg-white/15 dark:hover:bg-black/10" aria-label="Save and close"><X size={16} /></button>
        </div>
      </div>
      {!minimized && (
        <div className="flex-1 min-h-0 flex flex-col"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
          {fields}
          {bodyAndFooter}
        </div>
      )}
    </div>
  );
}
