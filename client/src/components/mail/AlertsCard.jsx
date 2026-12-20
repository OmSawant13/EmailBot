import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Send, Smartphone, Check, Sunrise } from 'lucide-react';
import { getAlerts, setAlertPrefs, linkTelegram, unlinkTelegram, testAlert, setBriefPrefs, sendBriefNow } from '../../api';
import { pushSupported, currentSubscription, enablePush, disablePush } from '../../lib/push';
import { setNotifications } from '../../lib/notify';

const KINDS = [
  { id: 'important', label: 'Important news', hint: 'results, offers, money, account alerts' },
  { id: 'due', label: 'Due today or tomorrow', hint: 'tasks with a deadline' },
  { id: 'scam', label: 'Likely scams', hint: 'before you click anything' },
];

// Settings → Alerts: how important mail reaches you when EmailBot is closed.
export default function AlertsCard({ notify }) {
  const [info, setInfo] = useState(null);
  const [here, setHere] = useState(null); // this browser's push endpoint, if subscribed
  const [busy, setBusy] = useState('');
  const linking = useRef(null);

  const load = useCallback(() => getAlerts().then(setInfo).catch((err) => notify({ message: err.message, error: true })), [notify]);
  useEffect(() => {
    load();
    currentSubscription().then((s) => setHere(s?.endpoint || null)).catch(() => {});
    return () => clearInterval(linking.current);
  }, [load]);

  const onHere = Boolean(here && info?.devices.some((d) => d.endpoint === here));
  const blocked = pushSupported() && Notification.permission === 'denied';

  const togglePush = async () => {
    setBusy('push');
    try {
      if (onHere) { await disablePush(); setHere(null); notify({ message: 'Alerts off on this browser' }); }
      else { setHere(await enablePush(info.vapidPublicKey)); await setNotifications(true); notify({ message: 'Alerts on. You’ll get them even with EmailBot closed.' }); }
      await load();
    } catch (err) {
      notify({ message: err.message, error: true });
    } finally {
      setBusy('');
    }
  };

  const connectTelegram = async () => {
    setBusy('tg');
    try {
      const { url } = await linkTelegram();
      window.open(url, '_blank', 'noopener');
      // Wait for the bot to confirm (the user taps Start in Telegram), for up to 3 minutes.
      let tries = 0;
      clearInterval(linking.current);
      linking.current = setInterval(async () => {
        tries += 1;
        const next = await getAlerts().catch(() => null);
        if (next?.telegram.connected || tries > 60) {
          clearInterval(linking.current);
          setBusy('');
          if (next) setInfo(next);
          if (next?.telegram.connected) notify({ message: `Telegram connected as ${next.telegram.name}` });
        }
      }, 3000);
    } catch (err) {
      setBusy('');
      notify({ message: err.message, error: true });
    }
  };
  const disconnectTelegram = async () => {
    await unlinkTelegram().catch(() => {});
    await load();
    notify({ message: 'Telegram disconnected' });
  };

  const toggleKind = async (id) => {
    const prefs = { ...info.prefs, [id]: !info.prefs[id] };
    setInfo((x) => ({ ...x, prefs }));
    await setAlertPrefs(prefs).catch(() => load());
  };

  const test = async () => {
    setBusy('test');
    try {
      const { sent } = await testAlert();
      const where = [sent.push ? `${sent.push} device${sent.push > 1 ? 's' : ''}` : '', sent.telegram ? 'Telegram' : ''].filter(Boolean).join(' and ');
      notify(where ? { message: `Test alert sent to ${where}` } : { message: 'Turn on at least one place to get alerts first.', error: true });
    } catch (err) {
      notify({ message: err.message, error: true });
    } finally {
      setBusy('');
    }
  };

  const saveBrief = async (patch) => {
    const brief = { ...info.brief, ...patch };
    setInfo((x) => ({ ...x, brief }));
    await setBriefPrefs(patch).catch((err) => { notify({ message: err.message, error: true }); load(); });
  };
  const briefNow = async () => {
    setBusy('brief');
    try {
      const { sent } = await sendBriefNow();
      notify(sent.push || sent.telegram ? { message: 'Today’s brief sent' } : { message: 'Turn on this browser or Telegram first.', error: true });
    } catch (err) {
      notify({ message: err.message, error: true });
    } finally {
      setBusy('');
    }
  };

  if (!info) return <div className="h-40 rounded-2xl bg-sunken animate-pulse" />;
  const others = info.devices.filter((d) => d.endpoint !== here);

  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-start gap-3 mb-4">
        <span className="w-9 h-9 rounded-xl bg-brand-soft flex items-center justify-center shrink-0"><BellRing size={17} className="text-brand-ink" /></span>
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Alerts</h2>
          <p className="text-sm text-ink-3">When something important arrives, EmailBot tells you, even when it’s closed.</p>
        </div>
      </div>

      <div className="divide-y divide-line rounded-xl border border-line">
        <div className="flex items-center gap-3 p-3.5">
          <Smartphone size={18} className="text-ink-2 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-ink">This browser</p>
            <p className="text-xs text-ink-3">
              {!pushSupported() ? 'This browser can’t receive push alerts.'
                : blocked ? 'Notifications are blocked for this site. Allow them in the browser’s site settings.'
                  : onHere ? 'On. Alerts arrive even with this tab closed.' : 'Works on computers and Android phones.'}
              {others.length > 0 && ` Also on: ${others.map((d) => d.label).join(', ')}.`}
            </p>
          </div>
          {pushSupported() && !blocked && (
            <button onClick={togglePush} disabled={busy === 'push'}
              className={`h-9 px-4 rounded-xl text-sm font-semibold shrink-0 ${onHere ? 'border border-line text-ink-2 hover:text-ink' : 'bg-brand text-on-brand hover:bg-brand-hover'}`}>
              {busy === 'push' ? '…' : onHere ? 'Turn off' : 'Turn on'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 p-3.5">
          <Send size={18} className="text-ink-2 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-ink">Telegram</p>
            <p className="text-xs text-ink-3">
              {!info.telegram.available ? 'Not set up on this server yet.'
                : info.telegram.connected ? `Connected as ${info.telegram.name}.`
                  : busy === 'tg' ? 'Tap Start in Telegram to finish…' : 'Get a message on your phone the moment it matters.'}
            </p>
          </div>
          {info.telegram.available && (info.telegram.connected
            ? <button onClick={disconnectTelegram} className="h-9 px-4 rounded-xl border border-line text-sm font-semibold text-ink-2 hover:text-ink shrink-0">Disconnect</button>
            : <button onClick={connectTelegram} disabled={busy === 'tg'} className="h-9 px-4 rounded-xl bg-brand text-on-brand text-sm font-semibold hover:bg-brand-hover shrink-0">{busy === 'tg' ? 'Waiting…' : 'Connect'}</button>)}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-line p-3.5">
        <Sunrise size={18} className="text-ink-2 shrink-0" />
        <div className="flex-1 min-w-[180px]">
          <p className="text-sm font-semibold text-ink">Morning brief</p>
          <p className="text-xs text-ink-3">Your day in one message: what’s important, due, on your schedule, and what was blocked.</p>
        </div>
        <input type="time" value={info.brief.time} disabled={!info.brief.on} aria-label="Brief time"
          onChange={(e) => e.target.value && saveBrief({ time: e.target.value })}
          className="h-9 px-2.5 rounded-xl border border-line bg-surface text-sm text-ink disabled:opacity-40" />
        <button onClick={() => saveBrief({ on: !info.brief.on })} aria-pressed={info.brief.on}
          className={`h-9 px-4 rounded-xl text-sm font-semibold ${info.brief.on ? 'bg-brand-soft text-brand-ink border border-brand/40' : 'border border-line text-ink-3'}`}>
          {info.brief.on ? 'On' : 'Off'}
        </button>
        <button onClick={briefNow} disabled={busy === 'brief'} className="h-9 px-3 rounded-xl text-sm font-semibold text-ink-2 hover:text-ink hover:bg-raised">
          {busy === 'brief' ? 'Sending…' : 'Send now'}
        </button>
      </div>

      <p className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wider text-ink-3">Alert me about</p>
      <div className="flex flex-wrap gap-2">
        {KINDS.map((k) => {
          const on = info.prefs[k.id];
          return (
            <button key={k.id} onClick={() => toggleKind(k.id)} title={k.hint} aria-pressed={on}
              className={`h-9 pl-2.5 pr-3.5 rounded-full text-sm font-medium inline-flex items-center gap-1.5 border transition
                ${on ? 'bg-brand-soft border-brand/40 text-brand-ink' : 'border-line text-ink-3 hover:text-ink'}`}>
              <span className={`w-4 h-4 rounded-full flex items-center justify-center ${on ? 'bg-brand text-on-brand' : 'border border-line-strong'}`}>{on && <Check size={11} strokeWidth={3} />}</span>
              {k.label}
            </button>
          );
        })}
      </div>

      <button onClick={test} disabled={busy === 'test'} className="mt-5 h-9 px-4 rounded-xl border border-line text-sm font-semibold text-ink-2 hover:text-ink hover:bg-raised">
        {busy === 'test' ? 'Sending…' : 'Send a test alert'}
      </button>
    </section>
  );
}
