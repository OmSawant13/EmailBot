import { useRef, useState } from 'react';
import { X, Minus, Maximize2, Paperclip, Trash2, Send, Loader2 } from 'lucide-react';
import { sendMail, saveDraft, deleteDraft } from '../../api';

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
export default function Composer({ initial, inline = false, onClose, notify }) {
  const [to, setTo] = useState(initial.to || '');
  const [cc, setCc] = useState(initial.cc || '');
  const [bcc, setBcc] = useState(initial.bcc || '');
  const [showCc, setShowCc] = useState(Boolean(initial.cc || initial.bcc));
  const [subject, setSubject] = useState(initial.subject || '');
  const [body, setBody] = useState(initial.body || '');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [minimized, setMinimized] = useState(false);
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

  const send = async () => {
    if (!to.trim() && !cc.trim() && !bcc.trim()) return notify({ message: 'Please specify at least one recipient.' });
    setBusy(true);
    try {
      await sendMail(await payload());
      notify({ message: 'Message sent' });
      onClose({ sent: true });
    } catch (err) {
      notify({ message: err.message });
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

  const bodyAndFooter = (
    <>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        autoFocus={Boolean(initial.to) || inline}
        placeholder="Write your message…"
        className={`w-full px-4 py-3 text-[14px] leading-relaxed text-ink bg-transparent focus:outline-none resize-none placeholder:text-ink-3 ${inline ? 'min-h-[160px]' : 'flex-1 min-h-[220px]'}`}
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

  if (inline) {
    return (
      <div className="rounded-2xl border border-line shadow-lift overflow-hidden bg-surface animate-[pop_.15s_ease-out]" onKeyDown={sendShortcut}>
        <div className="flex items-center px-4 pt-2.5 text-xs font-medium text-ink-3">
          {title}
          <button onClick={close} className="ml-auto p-1 rounded-md hover:bg-raised" aria-label="Close"><X size={16} /></button>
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
          <button onClick={() => setMinimized((m) => !m)} className="p-1.5 rounded-md hover:bg-white/15 dark:hover:bg-black/10" aria-label="Minimize">
            {minimized ? <Maximize2 size={14} /> : <Minus size={16} />}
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
