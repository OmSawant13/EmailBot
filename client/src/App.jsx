import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import * as api from './api';
import { GmailNotConnectedError } from './api';
import { sectionMap } from './lib/sections';

import Background from './components/Background';
import LoginScreen from './components/LoginScreen';
import TopBar from './components/mail/TopBar';
import Sidebar from './components/mail/Sidebar';
import ThreadList from './components/mail/ThreadList';
import ThreadView from './components/mail/ThreadView';
import TodayView from './components/mail/TodayView';
import AskView from './components/mail/AskView';
import Composer from './components/mail/Composer';
import Toast from './components/mail/Toast';
import { ConnectGmail, SetupWizard, SectionEditor } from './components/mail/Setup';
import { ShortcutsHelp } from './components/mail/Shortcuts';
import { useShortcuts } from './lib/shortcuts';
import { useTheme, usePalette, PALETTES } from './lib/theme';
import CommandPalette from './components/mail/CommandPalette';
import { Sun, Inbox, Star, Send, File as FileIcon, Mails, ShieldAlert, Trash2, PenLine, ListChecks, Keyboard, Moon, Monitor, RotateCw, Palette } from 'lucide-react';

const PAGE = 50;
const SYNC_EVERY_MS = 2 * 60 * 1000;
const FOLDER_NAMES = { inbox: 'Inbox', starred: 'Starred', sent: 'Sent', drafts: 'Drafts', all: 'All Mail', spam: 'Spam', trash: 'Trash' };
const UNDO = { archive: 'inbox', trash: 'untrash', spam: 'notspam' };
const DONE_MESSAGE = {
  archive: 'Conversation archived', trash: 'Conversation moved to Trash', spam: 'Conversation marked as spam',
  inbox: 'Conversation moved to Inbox', untrash: 'Conversation restored', notspam: 'Conversation moved to Inbox',
  read: 'Marked as read', unread: 'Marked as unread',
};
// Actions that take the thread out of the current list.
const REMOVES = { archive: ['inbox', 'section'], trash: ['*'], spam: ['*'], notspam: ['spam'], untrash: ['trash'], inbox: ['all-not-inbox'] };

const viewKey = (v) => JSON.stringify(v);

function useGmailReturnStatus() {
  const [status] = useState(() => new URLSearchParams(window.location.search).get('gmail'));
  useEffect(() => {
    if (status) window.history.replaceState({}, '', window.location.pathname);
  }, [status]);
  return status;
}

export default function App() {
  const returnStatus = useGmailReturnStatus();
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [gmail, setGmail] = useState(null); // { connected, email }
  const [profile, setProfile] = useState(null);
  const [fatal, setFatal] = useState(null);

  // ---------------------------------------------------------------- auth + connection
  useEffect(() => onAuthStateChanged(auth, (u) => {
    setUser(u);
    setAuthReady(true);
    if (!u) { setGmail(null); setProfile(null); }
  }), []);

  useEffect(() => {
    getRedirectResult(auth).catch((e) => console.error('Redirect sign-in error:', e));
  }, []);

  const handleLogin = async () => {
    if (loggingIn) return;
    setLoggingIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (err.code === 'auth/popup-blocked') await signInWithRedirect(auth, googleProvider).catch(() => {});
      else if (err.code !== 'auth/cancelled-popup-request' && err.code !== 'auth/popup-closed-by-user') alert('Sign-in failed. Check the console.');
    } finally {
      setLoggingIn(false);
    }
  };

  const loadAccount = useCallback(async () => {
    setFatal(null);
    try {
      const status = await api.getGmailStatus();
      setGmail(status);
      if (status.connected) setProfile(await api.getProfile());
    } catch (err) {
      setFatal(err.message);
    }
  }, []);

  useEffect(() => { if (user) loadAccount(); }, [user, loadAccount]);

  const notConnected = useCallback(() => { setGmail((g) => ({ ...g, connected: false })); }, []);

  // ---------------------------------------------------------------- screens before the app
  if (!authReady || (user && !gmail && !fatal)) {
    return <div className="h-screen flex items-center justify-center bg-canvas"><div className="w-6 h-6 border-2 border-line-strong border-t-brand rounded-full animate-spin" /></div>;
  }
  if (!user) {
    return (
      <div className="min-h-screen w-full bg-canvas flex items-center justify-center p-4 overflow-hidden">
        <Background />
        <LoginScreen onLogin={handleLogin} loading={loggingIn} />
      </div>
    );
  }
  if (fatal) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-canvas p-6 text-center">
        <p className="text-base font-semibold text-ink">Couldn&apos;t reach EmailBot</p>
        <p className="text-sm text-ink-3 max-w-sm">{fatal}</p>
        <button onClick={loadAccount} className="px-5 h-10 rounded-xl bg-brand hover:bg-brand-hover text-on-brand text-sm font-semibold">Try again</button>
      </div>
    );
  }
  if (!gmail.connected) return <ConnectGmail user={user} returnStatus={returnStatus} onSignOut={() => signOut(auth)} />;
  if (!profile) return <div className="h-screen bg-canvas" />;
  if (!profile.sections) {
    return <SetupWizard profile={profile} onNotConnected={notConnected}
      onDone={(sections) => setProfile((p) => ({ ...p, sections, setup: { state: 'sorting' } }))} />;
  }

  return <Mailbox user={user} gmail={gmail} profile={profile} setProfile={setProfile} setGmail={setGmail} onNotConnected={notConnected} />;
}

// ==================================================================== the mail app
function Mailbox({ user, gmail, profile, setProfile, setGmail, onNotConnected }) {
  const sections = profile.sections;
  const sectionsById = useMemo(() => sectionMap(sections), [sections]);

  const [view, setView] = useState({ type: 'today' });
  const [openId, setOpenId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [composer, setComposer] = useState(null);
  const [editing, setEditing] = useState(false);

  const [overview, setOverview] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const [list, setList] = useState({ threads: [], loading: false, error: null, total: 0, next: null });
  const [page, setPage] = useState({ index: 0, tokens: [undefined] });
  const [selection, setSelection] = useState(new Set());
  const [reloadTick, setReloadTick] = useState(0);
  const [smart, setSmart] = useState(false);
  const [focusId, setFocusId] = useState(null); // keyboard cursor in the list (j/k)
  const [help, setHelp] = useState(false);
  const [palette, setPalette] = useState(false);
  const [theme, setTheme] = useTheme();
  const [colors, setColors] = usePalette();

  const notify = useCallback((t) => setToast(t), []);
  const closeToast = useCallback(() => setToast(null), []);

  const handleError = useCallback((err) => {
    if (err instanceof GmailNotConnectedError) onNotConnected();
    else setToast({ message: err.message, error: true });
  }, [onNotConnected]);

  // ---------------------------------------------------------------- overview + background sync
  const loadOverview = useCallback(() => api.getOverview().then(setOverview).catch(() => {}), []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      const { processed } = await api.syncInbox();
      await loadOverview();
      // The inbox and sections are served from the local copy; refresh them if new mail came in.
      if (processed > 0) setReloadTick((x) => x + 1);
    } catch (err) {
      if (err instanceof GmailNotConnectedError) onNotConnected();
    } finally {
      setSyncing(false);
    }
  }, [loadOverview, onNotConnected]);

  useEffect(() => {
    loadOverview();
    sync();
    const t = setInterval(() => { if (document.visibilityState === 'visible') sync(); }, SYNC_EVERY_MS);
    return () => clearInterval(t);
  }, [loadOverview, sync]);

  // Live new mail: the server watches Gmail while this tab is open and pushes an event the
  // moment something arrives (no waiting for the 2-minute refresh).
  const sectionsRef = useRef(sectionsById);
  useEffect(() => { sectionsRef.current = sectionsById; }, [sectionsById]);
  useEffect(() => {
    let es = null;
    let retry = null;
    let stopped = false;
    const open = async () => {
      const token = await auth.currentUser?.getIdToken().catch(() => null);
      if (!token || stopped) return;
      es = new EventSource(api.liveUrl(token));
      es.addEventListener('mail', (e) => {
        const data = JSON.parse(e.data || '{}');
        loadOverview();
        if (data.processed > 0) setReloadTick((x) => x + 1);
        const first = data.fresh?.[0];
        if (first) {
          const where = sectionsRef.current[first.category]?.name;
          const more = data.fresh.length > 1 ? ` (+${data.fresh.length - 1} more)` : '';
          setToast({ message: `New${where ? ` in ${where}` : ''}: ${first.subject}${more}` });
        }
      });
      // Gmail access was revoked or expired (e.g. a 7-day "Testing" token): show Reconnect.
      es.addEventListener('gmail-disconnected', () => { stopped = true; es.close(); onNotConnected(); });
      // Token expired or server restarted: reconnect with a fresh token.
      es.onerror = () => {
        es.close();
        if (!stopped) retry = setTimeout(open, 10000);
      };
    };
    open();
    return () => { stopped = true; clearTimeout(retry); es?.close(); };
  }, [loadOverview, onNotConnected]);

  // After saving sections the server re-sorts in the background; refresh when it finishes.
  // While sorting, sections fill in bit by bit, so refresh what's on screen as it goes.
  const sortingRef = useRef(profile.setup?.state === 'sorting');
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    if (!sortingRef.current) return undefined;
    const t = setInterval(async () => {
      const p = await api.getProfile().catch(() => null);
      if (p && p.setup?.state === 'sorting') {
        setProfile((old) => ({ ...old, setup: p.setup }));
        loadOverview();
        if (viewRef.current.type === 'section') setReloadTick((x) => x + 1);
        return;
      }
      if (p && p.setup?.state !== 'sorting') {
        sortingRef.current = false;
        clearInterval(t);
        setProfile(p);
        loadOverview();
        setReloadTick((x) => x + 1);
      }
    }, 4000);
    return () => clearInterval(t);
  }, [profile.sectionsVersion, profile.setup?.state, setProfile, loadOverview]);

  // ---------------------------------------------------------------- list loading
  const key = viewKey(view);
  useEffect(() => {
    if (view.type === 'today' || view.type === 'ask') return undefined;
    let cancelled = false;
    setList((l) => ({ ...l, loading: true, error: null }));
    (async () => {
      try {
        let res;
        if (view.type === 'folder') {
          const r = await api.listThreads({ folder: view.folder, pageToken: page.tokens[page.index] });
          res = { threads: r.threads, total: r.total, next: r.nextPageToken };
        } else if (view.type === 'search') {
          // "Best matches": instant, from the local copy (words + meaning). "All Gmail" (smart=true
          // here means Gmail mode) searches everything on Gmail; operators like from: always do.
          const local = !smart ? await api.searchLocal(view.q) : null;
          if (local && !local.gmailOnly) {
            res = { threads: local.threads, total: local.threads.length, next: null };
          } else {
            const r = await api.listThreads({ folder: 'all', q: view.q, pageToken: page.tokens[page.index] });
            res = { threads: r.threads, total: r.total, next: r.nextPageToken };
          }
        } else {
          const r = await api.listSection(view.id, page.index * PAGE, view.sub);
          res = { threads: r.threads, total: r.total, next: r.nextOffset };
        }
        if (!cancelled) setList({ ...res, loading: false, error: null });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof GmailNotConnectedError) onNotConnected();
        else setList((l) => ({ ...l, loading: false, error: err.message }));
      }
    })();
    return () => { cancelled = true; };
  }, [key, page, reloadTick, smart]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigate = (v) => {
    setView(v);
    setOpenId(null);
    setSelection(new Set());
    setFocusId(null);
    setPage({ index: 0, tokens: [undefined] });
    setList({ threads: [], loading: true, error: null, total: 0, next: null });
    setSidebarOpen(false);
    if (v.type === 'today') loadOverview();
    if (v.type !== 'search') setSmart(false);
  };

  const reload = () => {
    setReloadTick((x) => x + 1);
    sync();
  };

  // ---------------------------------------------------------------- actions
  const listContext = view.type === 'folder' ? view.folder : view.type;

  const doAction = async (ids, action, { silent = false } = {}) => {
    const removes = REMOVES[action] || [];
    const removeHere = removes.includes('*') || removes.includes(listContext)
      || (view.type === 'section' && removes.includes('section'));
    const before = list.threads;
    setList((l) => ({
      ...l,
      threads: removeHere
        ? l.threads.filter((t) => !ids.includes(t.id))
        : l.threads.map((t) => (ids.includes(t.id) ? {
          ...t,
          ...(action === 'star' && { starred: true }), ...(action === 'unstar' && { starred: false }),
          ...(action === 'read' && { unread: false }), ...(action === 'unread' && { unread: true }),
        } : t)),
    }));
    setSelection(new Set());
    try {
      await api.threadAction(ids, action);
      if (!silent && DONE_MESSAGE[action]) {
        const n = ids.length;
        const msg = n > 1 ? DONE_MESSAGE[action].replace('Conversation', `${n} conversations`) : DONE_MESSAGE[action];
        setToast({ message: msg, undo: UNDO[action] ? () => doAction(ids, UNDO[action], { silent: true }).then(() => setReloadTick((x) => x + 1)) : undefined });
      }
      loadOverview();
    } catch (err) {
      setList((l) => ({ ...l, threads: before }));
      handleError(err);
    }
  };

  const doMove = async (ids, sectionId, rememberSender = false) => {
    try {
      for (const id of ids) await api.moveToSection(id, sectionId, rememberSender);
      if (view.type === 'section' && view.id !== sectionId) setList((l) => ({ ...l, threads: l.threads.filter((t) => !ids.includes(t.id)) }));
      else setList((l) => ({ ...l, threads: l.threads.map((t) => (ids.includes(t.id) ? { ...t, category: sectionId } : t)) }));
      setSelection(new Set());
      setToast({ message: `Moved to ${sectionsById[sectionId]?.name}${rememberSender ? '. Future mails from this sender will go there too.' : ''}` });
      loadOverview();
    } catch (err) {
      handleError(err);
    }
  };

  const openThread = async (t) => {
    if (view.type === 'folder' && view.folder === 'drafts' && t.lastMessageId) {
      try {
        const d = await api.draftForMessage(t.lastMessageId);
        setComposer({ mode: 'new', ...d });
      } catch (err) { handleError(err); }
      return;
    }
    setOpenId(t.id);
    setList((l) => ({ ...l, threads: l.threads.map((x) => (x.id === t.id ? { ...x, unread: false } : x)) }));
  };

  const markDone = async (t, done = true) => {
    setOverview((o) => o && ({ ...o, action: done ? o.action.filter((x) => x.id !== t.id) : o.action }));
    try {
      await api.markDone(t.id, done);
      if (done) setToast({ message: 'Marked done', undo: () => markDone(t, false) });
      else loadOverview();
    } catch (err) {
      loadOverview();
      handleError(err);
    }
  };

  // ---------------------------------------------------------------- keyboard shortcuts
  const listView = !openId && ['folder', 'search', 'section'].includes(view.type);
  const moveFocus = (delta) => {
    const ts = list.threads;
    if (!ts.length) return;
    const i = ts.findIndex((t) => t.id === focusId);
    const next = ts[Math.min(ts.length - 1, Math.max(0, i === -1 ? 0 : i + delta))];
    setFocusId(next.id);
  };
  // In a conversation, j/k open the older/newer one, like Gmail.
  const openNeighbour = (delta) => {
    const ts = list.threads;
    const i = ts.findIndex((t) => t.id === openId);
    const next = i === -1 ? null : ts[i + delta];
    if (next) { setFocusId(next.id); openThread(next); }
  };
  const targetIds = () => (openId ? [openId] : selection.size ? [...selection] : focusId ? [focusId] : []);
  const focused = () => list.threads.find((t) => t.id === (openId || focusId));

  useShortcuts((key) => {
    if (key === 'palette') { setPalette((p) => !p); return true; }
    if (palette) return false; // the palette handles its own keys
    if (help) { if (key === 'Escape' || key === '?') setHelp(false); return true; }
    if (composer || editing) return false;
    const go = { 'g h': { type: 'today' }, 'g i': { type: 'folder', folder: 'inbox' }, 'g s': { type: 'folder', folder: 'starred' },
      'g t': { type: 'folder', folder: 'sent' }, 'g d': { type: 'folder', folder: 'drafts' }, 'g a': { type: 'folder', folder: 'all' } };
    if (go[key]) { navigate(go[key]); return true; }
    switch (key) {
      case '?': setHelp(true); return true;
      case 'c': setComposer({ mode: 'new' }); return true;
      case '/': document.getElementById('search-input')?.focus(); return true;
      case 'Escape': case 'u': if (openId) { setOpenId(null); return true; } return false;
      case 'j': if (openId) openNeighbour(1); else if (listView) moveFocus(1); return true;
      case 'k': if (openId) openNeighbour(-1); else if (listView) moveFocus(-1); return true;
      case 'o': case 'Enter': { const t = !openId && focused(); if (t) { openThread(t); return true; } return false; }
      case 'x': if (listView && focusId) { setSelection((prev) => { const n = new Set(prev); if (n.has(focusId)) n.delete(focusId); else n.add(focusId); return n; }); return true; } return false;
      case 'r': case 'a': case 'f':
        if (openId) { window.dispatchEvent(new CustomEvent('mail:reply', { detail: { r: 'reply', a: 'replyAll', f: 'forward' }[key] })); return true; }
        return false;
      default: break;
    }
    const ids = targetIds();
    if (!ids.length) return false;
    const leave = () => { if (openId) { const ts = list.threads; const i = ts.findIndex((t) => t.id === openId); const next = ts[i + 1] || ts[i - 1]; setOpenId(null); if (next) setFocusId(next.id); } };
    const actions = { e: 'archive', '#': 'trash', '!': 'spam', I: 'read', U: 'unread' };
    if (actions[key]) {
      if (['archive', 'trash', 'spam', 'unread'].includes(actions[key])) leave();
      doAction(ids, actions[key]);
      return true;
    }
    if (key === 's') {
      const t = list.threads.find((x) => x.id === ids[0]);
      doAction(ids, t?.starred ? 'unstar' : 'star', { silent: true });
      return true;
    }
    return false;
  });

  const disconnect = async () => {
    if (!window.confirm('Disconnect Gmail? EmailBot will stop syncing your mail.')) return;
    try {
      await api.disconnectGmail();
      setGmail({ connected: false });
    } catch (err) { handleError(err); }
  };

  // ---------------------------------------------------------------- command palette
  const commands = [
    { id: 'go-today', group: 'Go to', label: 'Today', icon: Sun, iconClass: 'dot-3', hint: 'g h', run: () => navigate({ type: 'today' }) },
    ...[['inbox', Inbox, 'g i'], ['starred', Star, 'g s'], ['sent', Send, 'g t'], ['drafts', FileIcon, 'g d'], ['all', Mails, 'g a'], ['spam', ShieldAlert], ['trash', Trash2]]
      .map(([f, icon, hint]) => ({ id: `go-${f}`, group: 'Go to', label: FOLDER_NAMES[f], icon, hint, run: () => navigate({ type: 'folder', folder: f }) })),
    ...[...sections.map((s) => sectionsById[s.id]), sectionsById.other, sectionsById.noise]
      .map((m) => ({ id: `sec-${m.id}`, group: 'Sections', label: m.name, icon: m.Icon, iconClass: m.dot, keywords: m.description, run: () => navigate({ type: 'section', id: m.id }) })),
    { id: 'compose', group: 'Actions', label: 'Compose new mail', icon: PenLine, hint: 'c', run: () => setComposer({ mode: 'new' }) },
    { id: 'sync', group: 'Actions', label: 'Check for new mail', icon: RotateCw, run: () => reload() },
    { id: 'sections', group: 'Actions', label: 'Edit sections', icon: ListChecks, run: () => setEditing(true) },
    { id: 'keys', group: 'Actions', label: 'Keyboard shortcuts', icon: Keyboard, hint: '?', run: () => setHelp(true) },
    { id: 'theme-dark', group: 'Theme', label: 'Dark theme', icon: Moon, keywords: 'appearance night', run: () => setTheme('dark') },
    { id: 'theme-light', group: 'Theme', label: 'Light theme', icon: Sun, keywords: 'appearance day', run: () => setTheme('light') },
    { id: 'theme-system', group: 'Theme', label: 'Match system theme', icon: Monitor, keywords: 'appearance auto', run: () => setTheme('system') },
    ...PALETTES.map((p) => ({ id: `colors-${p.id}`, group: 'Colors', label: `${p.name} colors`, icon: Palette, keywords: 'palette color accent', run: () => setColors(p.id) })),
  ];

  // ---------------------------------------------------------------- render
  const pageInfo = (() => {
    if (!['folder', 'search', 'section'].includes(view.type) || !list.total) return null;
    const start = page.index * PAGE + 1;
    const end = page.index * PAGE + list.threads.length;
    const total = list.total >= 1000 && view.type !== 'section' ? `many` : list.total.toLocaleString();
    return { label: `${start}–${end} of ${total}`, hasPrev: page.index > 0, hasNext: list.next !== null && list.next !== undefined };
  })();
  const nextPage = () => setPage((p) => {
    const tokens = [...p.tokens];
    tokens[p.index + 1] = view.type === 'section' ? undefined : list.next;
    return { index: p.index + 1, tokens };
  });
  const prevPage = () => setPage((p) => ({ ...p, index: Math.max(0, p.index - 1) }));

  const inboxUnread = Object.entries(overview?.counts || {}).filter(([k]) => k !== 'noise').reduce((s, [, n]) => s + n, 0);

  const sorting = profile.setup?.state === 'sorting';
  const openPos = openId ? list.threads.findIndex((t) => t.id === openId) : -1;
  let main;
  if (openId) {
    main = <ThreadView key={openId} threadId={openId} sections={sections} sectionsById={sectionsById} gmailEmail={gmail.email}
      onBack={() => setOpenId(null)} onAction={doAction} onMove={doMove} onDone={markDone} onNotConnected={onNotConnected} notify={notify}
      position={openPos > -1 ? `${openPos + 1 + page.index * PAGE} of ${list.total || list.threads.length}` : null}
      onPrev={() => openNeighbour(-1)} onNext={() => openNeighbour(1)} />;
  } else if (view.type === 'today') {
    main = <TodayView user={user} overview={overview} loading={syncing} sections={sections} sectionsById={sectionsById}
      onOpen={(t) => setOpenId(t.id)} onNavigate={navigate} onAsk={(q) => navigate({ type: 'ask', q })} onDone={markDone} />;
  } else if (view.type === 'ask') {
    main = <AskView key={view.q} question={view.q} onOpen={(s) => setOpenId(s.id)} onBack={() => navigate({ type: 'today' })}
      onAsk={(q) => navigate({ type: 'ask', q })} />;
  } else {
    const isSection = view.type === 'section';
    const banner = view.type === 'search' && (
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-xs border-b border-line">
        <div className="flex p-0.5 rounded-lg bg-sunken">
          <button onClick={() => { setSmart(false); setPage({ index: 0, tokens: [undefined] }); }}
            className={`px-3 h-7 rounded-md font-medium transition ${!smart ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink-2'}`}>⚡ Best matches</button>
          <button onClick={() => { setSmart(true); setPage({ index: 0, tokens: [undefined] }); }}
            className={`px-3 h-7 rounded-md font-medium transition ${smart ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink-2'}`}>All Gmail</button>
        </div>
        <button onClick={() => navigate({ type: 'ask', q: view.q })} className="ml-auto inline-flex items-center gap-1.5 h-7 px-3 rounded-lg font-semibold text-brand-ink hover:bg-brand-soft">
          Ask AI instead →
        </button>
      </div>
    );
    const sectionMeta = isSection ? sectionsById[view.id] : null;
    main = (
      <ThreadList
        subsections={isSection ? (profile.subsections?.[view.id] || []) : null}
        activeSub={isSection ? view.sub || null : null}
        subCounts={isSection ? overview?.sections?.[view.id]?.subs : null}
        onPickSub={(sub) => navigate({ type: 'section', id: view.id, ...(sub ? { sub } : {}) })}
        title={isSection ? sectionMeta?.name : view.type === 'search' ? `“${view.q}”` : FOLDER_NAMES[view.folder]}
        subtitle={isSection ? sectionMeta?.description : view.type === 'search' ? (smart ? 'Gmail search across all your mail (slower)' : 'Instant, from your recent mail: words and meaning') : null}
        threads={list.threads} loading={list.loading} error={list.error} banner={banner}
        folder={view.type === 'folder' ? view.folder : null}
        showSection={!isSection && (view.type === 'search' || ['inbox', 'all', 'starred'].includes(view.folder))}
        sections={sections} sectionsById={sectionsById}
        selection={selection} setSelection={setSelection}
        pageInfo={pageInfo} onPrev={prevPage} onNext={nextPage} onRefresh={reload}
        onOpen={openThread} onAction={doAction} onMove={doMove} focusId={focusId}
        emptyText={isSection
          ? (sorting ? `Sorting your mail… ${sectionMeta?.name || 'This section'} will fill in shortly.`
            : sectionMeta?.id === 'noise' ? 'No noise. Nice.' : `Nothing in ${sectionMeta?.name || 'this section'} yet.`)
          : view.type === 'search' ? (smart ? 'No messages matched your search.' : 'Nothing in your recent mail. Try “All Gmail”.') : `No conversations in ${FOLDER_NAMES[view.folder] || 'this folder'}.`}
      />
    );
  }

  if (sorting && !openId) {
    const { done, total } = profile.setup;
    main = (
      <div className="h-full flex flex-col">
        <div className="shrink-0 flex items-center gap-3 px-5 h-11 bg-brand-soft text-sm text-brand-ink border-b border-line">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
          <span className="font-semibold">Sorting your mail into sections</span>
          {total ? <span className="text-ink-3 tabular-nums">{done} of {total}</span> : null}
          {total ? (
            <span className="hidden sm:block ml-auto w-44 h-1.5 rounded-full bg-surface overflow-hidden">
              <span className="block h-full ai-gradient transition-[width] duration-700" style={{ width: `${Math.round((done / total) * 100)}%` }} />
            </span>
          ) : null}
        </div>
        <div className="flex-1 min-h-0">{main}</div>
      </div>
    );
  }

  return (
    <div className="relative h-screen flex bg-canvas text-ink">
      <Background />
      {sidebarOpen && <div className="lg:hidden fixed inset-0 z-30 bg-black/30 backdrop-blur-[1px] animate-[fade_.15s_ease-out]" onClick={() => setSidebarOpen(false)} />}
      <Sidebar open={sidebarOpen} view={view} sections={sections} sectionsById={sectionsById}
        counts={overview?.counts || {}} inboxUnread={inboxUnread} todayCount={overview?.action?.length || 0}
        subsections={profile.subsections || {}} sectionStats={overview?.sections || {}}
        onNavigate={navigate} onCompose={() => setComposer({ mode: 'new' })} onEditSections={() => setEditing(true)} />
      <div className="relative flex-1 min-w-0 flex flex-col">
      <TopBar
        className="relative z-30"
        key={view.type === 'search' || view.type === 'ask' ? view.q : 'bar'}
        user={user} gmailEmail={gmail.email} initialQuery={view.q}
        onSearch={(q) => navigate({ type: 'search', q })}
        onAsk={(q) => navigate({ type: 'ask', q })}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onEditSections={() => setEditing(true)}
        onShortcuts={() => setHelp(true)}
        onPalette={() => setPalette(true)}
        theme={theme} onTheme={setTheme} colors={colors} onColors={setColors}
        onDisconnect={disconnect}
        onLogout={() => signOut(auth)}
      />
      <div className="relative z-10 flex-1 flex min-h-0">
        <main className={`flex-1 min-w-0 lg:mx-3 lg:mb-3 lg:rounded-[28px] overflow-hidden
          ${view.type === 'today' && !openId ? '' : 'glass glass-edge'}`}>{main}</main>
      </div>
      </div>

      {composer && <Composer key={composer.draftId || 'new'} initial={composer} notify={notify}
        onClose={({ sent }) => { setComposer(null); if (sent || view.folder === 'drafts' || view.folder === 'sent') setReloadTick((x) => x + 1); }} />}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-[fade_.15s_ease-out]" onClick={() => setEditing(false)}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto custom-scrollbar bg-surface border border-line rounded-3xl shadow-pop p-6 sm:p-8 animate-[pop_.2s_ease-out]" onClick={(e) => e.stopPropagation()}>
            <SectionEditor title="Your sections" subtitle="Changes re-sort your mail in the background."
              initial={sections} persona={profile.persona} canSuggest
              onCancel={() => setEditing(false)}
              onSaved={(s) => {
                setEditing(false);
                sortingRef.current = true;
                setProfile((p) => ({ ...p, sections: s, sectionsVersion: (p.sectionsVersion || 0) + 1, setup: { state: 'sorting' } }));
                setToast({ message: 'Sections saved. Re-sorting your mail…' });
              }} />
          </div>
        </div>
      )}

      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}
      {palette && (
        <CommandPalette commands={commands} onClose={() => setPalette(false)}
          onSearch={(q) => navigate({ type: 'search', q })} onAsk={(q) => navigate({ type: 'ask', q })} />
      )}
      <Toast toast={toast} onClose={closeToast} />
    </div>
  );
}
