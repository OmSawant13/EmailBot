import { Video, FileText, ExternalLink, CalendarPlus, Clock, MapPin } from 'lucide-react';
import { calendarLink, ACTS, hasSmartActions } from '../../lib/kinds';

// Time / place facts and one-tap actions pulled from a mail: Join, Open form, Register, Add to calendar.
// t: mirror fields { kind, due, facts: { time, place, topic }, links: { meet, form, register }, actionTitle, subject }
const btn = 'inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition';

export default function SmartActions({ t, compact = false }) {
  if (!hasSmartActions(t)) return null;
  const { time, place } = t.facts || {};
  const links = t.links || {};
  const cal = calendarLink({ title: t.actionTitle || t.subject, due: t.due, time, place, link: links.meet || links.register || links.form });
  const stop = (e) => e.stopPropagation();
  const isCall = Boolean(links.meet) || t.kind === 'attend';
  return (
    <div className="flex flex-wrap items-center gap-2" onClick={stop}>
      {(time || place) && !compact && (
        <span className="inline-flex items-center gap-3 text-xs text-ink-2 mr-1">
          {time && <span className="inline-flex items-center gap-1"><Clock size={13} className="text-ink-3" /> {time}</span>}
          {place && <span className="inline-flex items-center gap-1 max-w-[220px] truncate"><MapPin size={13} className="text-ink-3" /> {place}</span>}
        </span>
      )}
      {links.meet && (
        <a href={links.meet} target="_blank" rel="noreferrer" className={`${btn} bg-brand text-on-brand hover:bg-brand-hover`}>
          <Video size={14} /> {isCall ? 'Join' : 'Open link'}
        </a>
      )}
      {links.form && (
        <a href={links.form} target="_blank" rel="noreferrer" className={`${btn} bg-raised text-ink-2 hover:text-ink border border-line`}>
          <FileText size={14} /> Open form
        </a>
      )}
      {links.register && !links.form && (
        <a href={links.register} target="_blank" rel="noreferrer" className={`${btn} bg-raised text-ink-2 hover:text-ink border border-line`}>
          <ExternalLink size={14} /> {t.kind === 'attend' ? 'Register' : 'Open page'}
        </a>
      )}
      {cal && (
        <a href={cal} target="_blank" rel="noreferrer" title="Add to Google Calendar" className={`${btn} bg-raised text-ink-2 hover:text-ink border border-line`}>
          <CalendarPlus size={14} /> {compact ? '' : 'Add to calendar'}
        </a>
      )}
    </div>
  );
}

// Badge: the mail's own label from the AI (e.g. "Exam", "Invoice"), icon from what it asks for.
export function KindBadge({ kind, label }) {
  const k = ACTS[kind];
  if (!k && !label) return null;
  const Icon = k?.Icon;
  return (
    <span className="shrink-0 inline-flex items-center gap-1 px-1.5 h-5 rounded-md text-[11px] font-medium bg-sunken text-ink-2" title={k?.label}>
      {Icon && <Icon size={11} />} {label || k.label}
    </span>
  );
}
