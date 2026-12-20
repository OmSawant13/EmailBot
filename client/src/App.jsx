import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import * as api from './api';
import { GmailNotConnectedError } from './api';
import { sectionMap } from './lib/sections';

import Background from './components/Background';
import Landing from './components/Landing';
import Toast from './components/mail/Toast';
import { showMailNotification, showReminderNotification, chime } from './lib/notify';
import { pushOnHere, registerWorker } from './lib/push';
import { remember } from './lib/recent';
import { useShortcuts } from './lib/shortcuts';
import { useTheme, usePalette, PALETTES } from './lib/theme';
import { Sun, Inbox, Star, Send, File as FileIcon, Mails, ShieldAlert, Trash2, PenLine, ListChecks, Keyboard, Moon, Monitor, RotateCw, Palette, Settings, Clock, CalendarClock, CalendarDays, Bell } from 'lucide-react';

// ---------------------------------------------------------------- code splitting
// A visitor who isn't signed in only downloads the landing page. Every signed-in screen is its
// own chunk, and all of them are fetched in the background the moment we know someone is signed
// in (while the account loads), so opening a screen never waits.
const loaders = [];
function lazyScreen(load, name = 'default') {
  const loader = () => load().then((m) => ({ default: m[name] }));
  loaders.push(loader);
  return lazy(loader);
}
let prefetched = false;
const prefetchScreens = () => { if (!prefetched) { prefetched = true; loaders.forEach((l) => l().catch(() => {})); } };
const TopBar = lazyScreen(() => import('./components/mail/TopBar'));
const Sidebar = lazyScreen(() => import('./components/mail/Sidebar'));
const ThreadList = lazyScreen(() => import('./components/mail/ThreadList'));
const ThreadView = lazyScreen(() => import('./components/mail/ThreadView'));
const TodayView = lazyScreen(() => import('./components/mail/TodayView'));
const AskView = lazyScreen(() => import('./components/mail/AskView'));
const Composer = lazyScreen(() => import('./components/mail/Composer'));
const NoiseBanner = lazyScreen(() => import('./components/mail/NoiseBanner'));
const ScheduledView = lazyScreen(() => import('./components/mail/ScheduledView'));
const CalendarView = lazyScreen(() => import('./components/mail/CalendarView'));
const BriefStory = lazyScreen(() => import('./components/mail/BriefStory'));
const CodeCard = lazyScreen(() => import('./components/mail/CodeCard'));
const ReminderDialog = lazyScreen(() => import('./components/mail/ReminderDialog'));
const ReminderAlert = lazyScreen(() => import('./components/mail/ReminderAlert'));
const SettingsView = lazyScreen(() => import('./components/mail/SettingsView'));
const CommandPalette = lazyScreen(() => import('./components/mail/CommandPalette'));
const ConnectGmail = lazyScreen(() => import('./components/mail/Setup'), 'ConnectGmail');
const SetupWizard = lazyScreen(() => import('./components/mail/Setup'), 'SetupWizard');
const SectionEditor = lazyScreen(() => import('./components/mail/Setup'), 'SectionEditor');
const ShortcutsHelp = lazyScreen(() => import('./components/mail/Shortcuts'), 'ShortcutsHelp');
// Signed in on this device before? If not, show the landing at once instead of waiting for the sign-in check.
const SIGNED_IN_HINT = 'emailbot-signed-in';
const signedInBefore = () => { try { return localStorage.getItem(SIGNED_IN_HINT) === '1'; } catch { return true; } };
const Spinner = () => (
  <div className="h-screen flex items-center justify-center bg-canvas"><div className="w-6 h-6 border-2 border-line-strong border-t-brand rounded-full animate-spin" /></div>
);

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

function AppInner() {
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
    try { if (u) localStorage.setItem(SIGNED_IN_HINT, '1'); else localStorage.removeItem(SIGNED_IN_HINT); } catch { /* private mode */ }
    if (!u) { setGmail(null); setProfile(null); }
  }), []);
  useEffect(() => { if (user) prefetchScreens(); }, [user]);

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
  // Never signed in here: the landing right away (if it turns out someone is, the app takes over).
  if (!authReady && !signedInBefore()) return <Landing onLogin={handleLogin} loading={loggingIn} />;
  if (!authReady || (user && !gmail && !fatal)) return <Spinner />;
  if (!user) {
    return <Landing onLogin={handleLogin} loading={loggingIn} />;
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
  const [openId, setOpenId] = useState(() => new URLSearchParams(window.location.search).get('open'));
  const [briefOpen, setBriefOpen] = useState(() => new URLSearchParams(window.location.search).has('brief'));
  // Alerts open a mail: "?open=<id>" when a notification starts the app, or a message from the
  // service worker when a tab is already open.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has('open') || q.has('brief')) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    if (pushOnHere()) registerWorker().catch(() => {});
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (e) => {
      if (e.data?.type === 'open-thread' && /^[\w-]{1,64}$/.test(e.data.id)) setOpenId(e.data.id);
      if (e.data?.type === 'open-brief') setBriefOpen(true);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);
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

  // Reminders: the "remind me" dialog, alerts on screen, and a tick to refresh the calendar.
  const [reminderDraft, setReminderDraft] = useState(null); // { text, date, threadId, subject } while the dialog is open
  const [alerts, setAlerts] = useState([]); // fired reminders waiting for Done / snooze
  const [calTick, setCalTick] = useState(0);
  const fireAlerts = useCallback((items) => {
    if (!items?.length) return;
    setAlerts((cur) => [...cur.filter((a) => !items.some((i) => i.id === a.id)), ...items]);
    chime();
    for (const r of items) showReminderNotification(`⏰ ${r.text}`, r.subject ? `About: ${r.subject}` : 'EmailBot reminder', () => {});
  }, []);
  // Missed while EmailBot was closed: show them now.
  useEffect(() => {
    api.listReminders().then(({ reminders }) => {
      const now = Date.now();
      fireAlerts(reminders.filter((r) => r.firedAt && !r.doneAt).map((r) => ({ ...r, missed: now - r.at > 10 * 60 * 1000 })));
    }).catch(() => {});
  }, [fireAlerts]);
  const reminderDone = async (r) => {
    setAlerts((cur) => cur.filter((a) => a.id !== r.id));
    await api.updateReminder(r.id, { done: true }).catch(() => {});
    setCalTick((x) => x + 1);
  };
  const reminderSnooze = async (r, at) => {
    setAlerts((cur) => cur.filter((a) => a.id !== r.id));
    await api.updateReminder(r.id, { at }).catch(() => {});
    setToast({ message: `I’ll remind you again ${new Date(at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` });
    setCalTick((x) => x + 1);
  };

  // Sync status (sidebar footer) + counts for Snoozed / Scheduled.
  const [status, setStatus] = useState(null);
  const [snoozedCount, setSnoozedCount] = useState(0);
  const [scheduledCount, setScheduledCount] = useState(0);
  const loadCounts = useCallback(() => {
    api.listSnoozed().then((r) => setSnoozedCount(r.total || 0)).catch(() => {});
    api.listScheduled().then((r) => setScheduledCount(r.items?.length || 0)).catch(() => {});
  }, []);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') api.getStatus().then(setStatus).catch(() => {}); };
    tick();
    loadCounts();
    const t = setInterval(tick, 15000);
    return () => clearInterval(t);
  }, [loadCounts]);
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
          // Desktop alert only for mail that matters (not Noise), when this tab isn't in view.
          const real = data.fresh.filter((f) => f.category !== 'noise');
          if (real.length && !pushOnHere()) showMailNotification(real.length > 1 ? `${real.length} new mails` : (real[0].from?.name || real[0].from?.email || 'New mail'), real[0].subject, () => setOpenId(real[0].id));
        }
      });
      // Something that matters arrived (push/Telegram got it too): say it in-app as well.
      es.addEventListener('alert', (e) => {
        const d = JSON.parse(e.data || '{}');
        const a = d.items?.[0];
        if (a) setToast({ message: d.items.length > 1 ? `${a.title} (+${d.items.length - 1} more)` : a.title });
        loadOverview();
      });
      es.addEventListener('brief', () => {
        setToast({ message: '☀️ Your morning brief is ready', action: { label: 'Play', run: () => setBriefOpen(true) }, duration: 12000 });
      });
      es.addEventListener('snooze-woke', (e) => {
        const d = JSON.parse(e.data || '{}');
        const n = d.items?.length || 1;
        setToast({ message: n > 1 ? `${n} conversations are back from snooze` : `Back from snooze: ${d.items?.[0]?.subject || 'a conversation'}` });
        loadOverview(); loadCounts(); setReloadTick((x) => x + 1);
      });
      es.addEventListener('reminder', (e) => {
        const d = JSON.parse(e.data || '{}');
        fireAlerts(d.items || []);
        setCalTick((x) => x + 1);
      });
      es.addEventListener('scheduled-sent', (e) => {
        const d = JSON.parse(e.data || '{}');
        setToast({ message: d.count > 1 ? `${d.count} scheduled mails sent` : 'Scheduled mail sent' });
        loadCounts();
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
  }, [loadOverview, onNotConnected, loadCounts, fireAlerts]);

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
    if (['today', 'ask', 'scheduled', 'settings', 'calendar'].includes(view.type)) return undefined;
    let cancelled = false;
    setList((l) => ({ ...l, loading: true, error: null }));
    (async () => {
      try {
        let res;
        if (view.type === 'folder') {
          const r = await api.listThreads({ folder: view.folder, pageToken: page.tokens[page.index] });
          res = { threads: r.threads, total: r.total, next: r.nextPageToken, local: r.source === 'local' };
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
        } else if (view.type === 'snoozed') {
          const r = await api.listSnoozed();
          res = { threads: r.threads, total: r.total, next: null };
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
    if (v.type === 'search') remember('search', v.q);
    if (v.type === 'ask') remember('ask', v.q);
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

  const doMove = async (ids, sectionId, rememberSender = false, { silent = false } = {}) => {
    const from = Object.fromEntries(list.threads.filter((t) => ids.includes(t.id)).map((t) => [t.id, t.category]));
    try {
      for (const id of ids) await api.moveToSection(id, sectionId, rememberSender);
      if (view.type === 'section' && view.id !== sectionId) setList((l) => ({ ...l, threads: l.threads.filter((t) => !ids.includes(t.id)) }));
      else setList((l) => ({ ...l, threads: l.threads.map((t) => (ids.includes(t.id) ? { ...t, category: sectionId } : t)) }));
      setSelection(new Set());
      const undo = async () => {
        for (const id of ids) if (from[id] && from[id] !== sectionId) await api.moveToSection(id, from[id], false).catch(() => {});
        setReloadTick((x) => x + 1); loadOverview();
      };
      if (!silent) setToast({ message: `Moved to ${sectionsById[sectionId]?.name}${rememberSender ? '. Future mails from this sender will go there too.' : ''}`, undo: Object.keys(from).length ? undo : undefined });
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
      loadOverview(); // moves it into "Done recently" (or back)
    } catch (err) {
      loadOverview();
      handleError(err);
    }
  };

  // "Mark all read" / "Archive all" for the open section (or sub-section).
  const bulk = async (action) => {
    if (action === 'archive' && !window.confirm(`Archive every conversation in ${sectionsById[view.id]?.name || 'this section'}? They stay in All Mail.`)) return;
    try {
      const { count } = await api.bulkSection(view.id, action, view.sub);
      setToast({ message: count ? `${action === 'read' ? 'Marked as read' : 'Archived'}: ${count} conversation${count === 1 ? '' : 's'}` : 'Nothing to do here' });
      setReloadTick((x) => x + 1); loadOverview();
    } catch (err) { handleError(err); }
  };

  // ---------------------------------------------------------------- keyboard shortcuts
  const listView = !openId && ['folder', 'search', 'section', 'snoozed'].includes(view.type);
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
    if (composer || editing || reminderDraft) return false;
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
      case 'b': if (openId) { window.dispatchEvent(new CustomEvent('mail:snooze')); return true; } return false;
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
    { id: 'settings', group: 'Go to', label: 'Settings', icon: Settings, keywords: 'rules data notifications account', run: () => navigate({ type: 'settings' }) },
    { id: 'calendar', group: 'Go to', label: 'Calendar', icon: CalendarDays, keywords: 'month dates schedule', run: () => navigate({ type: 'calendar' }) },
    { id: 'remind', group: 'Actions', label: 'New reminder', icon: Bell, keywords: 'remind alarm alert', run: () => setReminderDraft({}) },
    { id: 'snoozed', group: 'Go to', label: 'Snoozed', icon: Clock, run: () => navigate({ type: 'snoozed' }) },
    { id: 'scheduled', group: 'Go to', label: 'Scheduled', icon: CalendarClock, run: () => navigate({ type: 'scheduled' }) },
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
      onBack={(r) => {
        setOpenId(null);
        if (r?.removed) { setList((l) => ({ ...l, threads: l.threads.filter((t) => t.id !== r.removed) })); loadCounts(); loadOverview(); }
      }} onAction={doAction} onMove={doMove} onDone={markDone} onNotConnected={onNotConnected} notify={notify}
      onOpenThread={(id) => setOpenId(id)}
      onRemind={(t) => setReminderDraft({ text: t.subject, subject: t.subject, threadId: t.id })}
      position={openPos > -1 ? `${openPos + 1 + page.index * PAGE} of ${list.total || list.threads.length}` : null}
      onPrev={() => openNeighbour(-1)} onNext={() => openNeighbour(1)} />;
  } else if (view.type === 'today') {
    main = <TodayView user={user} overview={overview} loading={syncing} sections={sections} sectionsById={sectionsById}
      onOpen={(t) => setOpenId(t.id)} onNavigate={navigate} onAsk={(q) => navigate({ type: 'ask', q })} onDone={markDone}
      onAddReminder={() => setReminderDraft({})} remindersKey={calTick} onBrief={() => setBriefOpen(true)} notify={notify}
      onAllImportant={() => navigate({ type: 'section', id: 'important' })} />;
  } else if (view.type === 'calendar') {
    main = <CalendarView initialDate={view.date} reloadKey={calTick} notify={notify} onOpen={(id) => setOpenId(id)}
      onAddReminder={(d) => setReminderDraft(d)} />;
  } else if (view.type === 'scheduled') {
    main = <ScheduledView notify={notify} onChanged={loadCounts} />;
  } else if (view.type === 'settings') {
    main = <SettingsView gmailEmail={gmail.email} status={status} theme={theme} onTheme={setTheme} colors={colors} onColors={setColors}
      onDisconnect={disconnect} notify={notify} onDeleted={() => { setGmail({ connected: false }); setProfile(null); }} />;
  } else if (view.type === 'ask') {
    main = <AskView key={view.q} question={view.q} onOpen={(s) => setOpenId(s.id)} onBack={() => navigate({ type: 'today' })}
      onAsk={(q) => navigate({ type: 'ask', q })} />;
  } else {
    const isSection = view.type === 'section';
    const isSnoozed = view.type === 'snoozed';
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
    // "important" is a virtual section (every important mail, kept for good), not one of the user's sections.
    const sectionMeta = !isSection ? null : view.id === 'important'
      ? { name: 'Important', description: 'Everything that mattered to you: results, offers, money, account alerts. Kept here for good.' }
      : sectionsById[view.id];
    // End of the mail kept on this device: say so, and point to the rest in Gmail.
    const atEnd = !list.loading && list.threads.length > 0 && !list.next
      && (isSection || (view.type === 'folder' && view.folder === 'inbox' && list.local));
    const footer = atEnd ? (
      <div className="px-5 py-6 text-center text-sm text-ink-3">
        {isSection ? 'That’s everything in this section from your recent mail.' : 'That’s all your recent mail kept here.'}{' '}
        <button onClick={() => navigate({ type: 'folder', folder: 'all' })} className="font-semibold text-brand-ink hover:underline">
          Older mail is in Gmail → open All Mail
        </button>
      </div>
    ) : null;
    const noiseBanner = isSection && view.id === 'noise'
      ? <NoiseBanner notify={notify} onChanged={() => { setReloadTick((x) => x + 1); loadOverview(); }} />
      : null;
    main = (
      <ThreadList
        subsections={isSection ? (profile.subsections?.[view.id] || []) : null}
        activeSub={isSection ? view.sub || null : null}
        subCounts={isSection ? overview?.sections?.[view.id]?.subs : null}
        onPickSub={(sub) => navigate({ type: 'section', id: view.id, ...(sub ? { sub } : {}) })}
        title={isSection ? sectionMeta?.name : isSnoozed ? 'Snoozed' : view.type === 'search' ? `“${view.q}”` : FOLDER_NAMES[view.folder]}
        subtitle={isSection ? sectionMeta?.description : isSnoozed ? 'Hidden until the time you picked, then back at the top of your inbox.' : view.type === 'search' ? (smart ? 'Gmail search across all your mail (slower)' : 'Instant, from your recent mail: words and meaning') : null}
        threads={list.threads} loading={list.loading} error={list.error} banner={banner || noiseBanner} footer={footer}
        folder={view.type === 'folder' ? view.folder : null}
        showSection={(isSection && view.id === 'important') || (!isSection && (view.type === 'search' || ['inbox', 'all', 'starred'].includes(view.folder)))}
        sections={sections} sectionsById={sectionsById}
        selection={selection} setSelection={setSelection}
        pageInfo={pageInfo} onPrev={prevPage} onNext={nextPage} onRefresh={reload}
        onOpen={openThread} onAction={doAction} onMove={doMove} focusId={focusId}
        onBulk={isSection ? bulk : undefined}
        emptyText={isSection
          ? (sorting ? `Sorting your mail… ${sectionMeta?.name || 'This section'} will fill in shortly.`
            : sectionMeta?.id === 'noise' ? 'No noise. Nice.' : `Nothing in ${sectionMeta?.name || 'this section'} yet.`)
          : isSnoozed ? 'Nothing snoozed. Open a mail and press b (or the clock) to hide it until later.'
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
        status={status} snoozedCount={snoozedCount} scheduledCount={scheduledCount}
        counts={overview?.counts || {}} inboxUnread={inboxUnread} todayCount={(overview?.action || []).filter((t) => t.horizon !== 'later').length}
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
        onHome={() => navigate({ type: 'today' })}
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

      {composer && <Composer key={composer.draftId || composer.reopenedAt || 'new'} initial={composer} notify={notify}
        onReopen={(r) => setComposer({ ...r, reopenedAt: Date.now() })}
        onClose={({ sent, queued, scheduled }) => {
          setComposer(null);
          if (scheduled) { loadCounts(); setToast({ message: 'Scheduled. See it under Scheduled.' }); }
          if (sent || queued || view.folder === 'drafts' || view.folder === 'sent') setTimeout(() => setReloadTick((x) => x + 1), queued ? 9000 : 0);
        }} />}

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
      {reminderDraft && <ReminderDialog initial={reminderDraft} notify={notify} onClose={() => setReminderDraft(null)}
        onSaved={() => { setReminderDraft(null); setCalTick((x) => x + 1); }} />}
      <ReminderAlert items={alerts} onDone={reminderDone} onSnooze={reminderSnooze}
        onOpen={(r) => { setOpenId(r.threadId); reminderDone(r); }} />
      <AnimatePresence>{briefOpen && <BriefStory onClose={() => setBriefOpen(false)} onOpen={(id) => setOpenId(id)} />}</AnimatePresence>
      <CodeCard codes={overview?.codes} />
      <Toast toast={toast} onClose={closeToast} />
    </div>
  );
}

export default function App() {
  return <Suspense fallback={<Spinner />}><AppInner /></Suspense>;
}
