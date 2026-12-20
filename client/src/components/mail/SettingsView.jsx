import { useEffect, useState } from 'react';
import { Trash2, Bell, Palette, User, Shield, Database, Sun, Moon, Monitor } from 'lucide-react';
import { getRules, deleteRule, deleteMyData } from '../../api';
import { PALETTES } from '../../lib/theme';
import { notificationsOn, setNotifications } from '../../lib/notify';
import AlertsCard from './AlertsCard';

function Card({ icon: Icon, title, desc, children }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-start gap-3 mb-4">
        <span className="w-9 h-9 rounded-xl bg-sunken flex items-center justify-center shrink-0"><Icon size={17} className="text-ink-2" /></span>
        <div>
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          {desc && <p className="text-sm text-ink-3">{desc}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

const THEMES = [{ id: 'system', icon: Monitor, label: 'Auto' }, { id: 'light', icon: Sun, label: 'Light' }, { id: 'dark', icon: Moon, label: 'Dark' }];

export default function SettingsView({ gmailEmail, status, theme, onTheme, colors, onColors, onDisconnect, onDeleted, notify }) {
  const [rules, setRules] = useState(null);
  const [notifyOn, setNotifyOn] = useState(notificationsOn());
  useEffect(() => { getRules().then((r) => setRules(r.rules)).catch(() => setRules([])); }, []);

  const removeRule = async (r) => {
    setRules((list) => list.filter((x) => !(x.email === r.email && x.kind === r.kind)));
    await deleteRule(r.email, r.kind).catch((err) => notify({ message: err.message, error: true }));
    notify({ message: `Removed the rule for ${r.email}. New mail from them is sorted normally.` });
  };
  const toggleNotify = async () => setNotifyOn(await setNotifications(!notifyOn));
  const deleteAll = async () => {
    if (!window.confirm('Delete everything EmailBot stored for you (mail copy, sections, rules) and disconnect Gmail? Your Gmail itself is not touched.')) return;
    try {
      await deleteMyData();
      onDeleted();
    } catch (err) {
      notify({ message: err.message, error: true });
    }
  };

  return (
    <div className="h-full overflow-y-auto custom-scrollbar">
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-8 space-y-4">
        <h1 className="font-display text-[26px] font-bold tracking-[-0.02em] text-ink">Settings</h1>

        <Card icon={User} title="Account" desc="The Gmail account EmailBot reads and sends from.">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-ink">{gmailEmail || 'Not connected'}</span>
            <button onClick={onDisconnect} className="ml-auto h-8 px-3 rounded-lg border border-line text-xs font-semibold text-ink-2 hover:text-ink">Disconnect Gmail</button>
          </div>
        </Card>

        <Card icon={Palette} title="Appearance">
          <div className="flex flex-wrap items-center gap-3">
            <div className="p-1 grid grid-cols-3 gap-1 rounded-xl bg-sunken">
              {THEMES.map(({ id, icon: Icon, label }) => (
                <button key={id} onClick={() => onTheme(id)}
                  className={`flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium ${theme === id ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink-2'}`}>
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {PALETTES.map((p) => (
                <button key={p.id} onClick={() => onColors(p.id)} title={p.name} aria-label={`${p.name} colors`}
                  className={`w-8 h-8 rounded-full ${colors === p.id ? 'ring-2 ring-offset-2 ring-ink ring-offset-surface' : ''}`}
                  style={{ background: p.swatch[0] }} />
              ))}
            </div>
          </div>
        </Card>

        <AlertsCard notify={notify} />

        <Card icon={Bell} title="Pop-ups while EmailBot is open" desc="Reminders, and new mail when push alerts aren’t on for this browser.">
          <button onClick={toggleNotify} className={`h-9 px-4 rounded-xl text-sm font-semibold ${notifyOn ? 'bg-brand text-on-brand' : 'border border-line text-ink-2 hover:text-ink'}`}>
            {notifyOn ? 'On' : 'Turn on'}
          </button>
        </Card>

        <Card icon={Shield} title="Your rules" desc="Senders you told EmailBot how to handle. Remove a rule to let the AI decide again.">
          {!rules && <div className="h-10 rounded-xl bg-sunken animate-pulse" />}
          {rules?.length === 0 && <p className="text-sm text-ink-3">No rules yet. They’re created when you pick “always for this sender”, “Always show” or Unsubscribe.</p>}
          {rules?.length > 0 && (
            <ul className="divide-y divide-line">
              {rules.map((r) => (
                <li key={r.email} className="flex items-center gap-3 py-2.5">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-ink truncate">{r.email}</p>
                    <p className="text-xs text-ink-3">{r.label}</p>
                  </div>
                  <button onClick={() => removeRule(r)} className="h-8 px-3 rounded-lg text-xs font-semibold text-ink-2 hover:bg-raised hover:text-ink">Remove</button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card icon={Database} title="Your data" desc="EmailBot keeps a copy of your recent mail on this server so sorting, search and Ask are instant.">
          <p className="text-sm text-ink-2">{status?.mails ? `${status.mails.toLocaleString()} recent conversations stored.` : 'Nothing stored yet.'} Your Gmail itself is never changed by deleting this.</p>
          <button onClick={deleteAll} className="mt-3 inline-flex items-center gap-2 h-9 px-4 rounded-xl border border-line text-sm font-semibold text-warn hover:bg-raised">
            <Trash2 size={15} /> Delete my data and disconnect
          </button>
        </Card>
      </div>
    </div>
  );
}
