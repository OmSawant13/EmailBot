import { motion } from 'framer-motion';
import { ShieldCheck, ArrowRight, CalendarClock, Sparkles, Layers, VolumeX } from 'lucide-react';
import { Logo } from './mail/TopBar';

// A tiny, static preview of the product for the welcome screen.
function Preview() {
  const rows = [
    { tone: 'mark-urgent', title: 'DBMS end-sem timetable released', meta: 'College', chip: 'Tomorrow', chipTone: 'tone-urgent' },
    { tone: 'mark-soon', title: 'Interview: Round 2 with Acme', meta: 'Placements', chip: 'Fri', chipTone: 'tone-soon' },
    { tone: 'bg-line-strong', title: 'Hackathon registrations open', meta: 'Events', chip: '18 Dec', chipTone: 'bg-sunken text-ink-2' },
  ];
  return (
    <div className="relative w-full max-w-md">
      <div className="absolute -inset-8 ai-gradient opacity-20 blur-3xl rounded-full" />
      <div className="relative rounded-3xl border border-line bg-surface/90 backdrop-blur shadow-pop p-5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-ink">Today</p>
          <span className="flex items-center gap-1.5 text-[11px] text-ink-3"><VolumeX size={12} /> 23 promos hidden</span>
        </div>
        {rows.map((r, i) => (
          <motion.div key={r.title} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.12 }}
            className="relative flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 pl-4">
            <span className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${r.tone}`} />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-ink truncate">{r.title}</p>
              <p className="text-[11px] text-ink-3">{r.meta}</p>
            </div>
            <span className={`shrink-0 inline-flex items-center gap-1 px-1.5 h-5 rounded-md text-[10px] font-semibold ${r.chipTone}`}><CalendarClock size={10} /> {r.chip}</span>
          </motion.div>
        ))}
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}
          className="flex items-start gap-2.5 rounded-2xl bg-brand-soft/70 p-3">
          <span className="w-6 h-6 rounded-lg ai-gradient flex items-center justify-center shrink-0"><Sparkles size={12} className="text-on-ai" /></span>
          <p className="text-[12.5px] leading-relaxed text-ink-2"><span className="font-medium text-ink">“Mera DBMS exam kab hai?”</span><br />Tuesday, 16 Dec at 10 AM, Room 204 <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-brand-soft text-brand-ink text-[9px] font-bold align-middle">1</span></p>
        </motion.div>
      </div>
    </div>
  );
}

const POINTS = [
  { Icon: Layers, text: 'Sections made from your own mail' },
  { Icon: CalendarClock, text: 'Exams, deadlines and interviews on one screen' },
  { Icon: Sparkles, text: 'Ask your inbox in English or Hinglish' },
];

// Pre-login welcome screen.
export default function LoginScreen({ onLogin, loading }) {
  return (
    <div className="relative z-10 w-full max-w-6xl grid lg:grid-cols-2 gap-12 lg:gap-16 items-center px-2">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="space-y-8 max-w-md mx-auto lg:mx-0">
        <Logo />
        <div className="space-y-4">
          <h1 className="font-display text-[46px] sm:text-[60px] leading-[0.98] font-bold tracking-[-0.03em] text-ink">
            Your inbox,<br /><span className="ai-text">already sorted.</span>
          </h1>
          <p className="text-[16px] leading-relaxed text-ink-2">
            EmailBot works like Gmail, then finds what matters: deadlines first, people next, promotions out of the way.
          </p>
        </div>
        <ul className="space-y-3">
          {POINTS.map(({ Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-[15px] text-ink-2">
              <span className="w-8 h-8 rounded-lg bg-brand-soft text-brand flex items-center justify-center"><Icon size={16} /></span>
              {text}
            </li>
          ))}
        </ul>
        <div className="space-y-3">
          <button
            onClick={onLogin}
            disabled={loading}
            className="group w-full sm:w-auto inline-flex items-center justify-center gap-3 h-12 px-6 rounded-2xl bg-ink text-surface font-semibold text-[15px]
              shadow-lift hover:opacity-90 active:scale-[0.98] transition disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? (
              <><span className="w-4 h-4 border-2 border-surface/40 border-t-surface rounded-full animate-spin" /> Signing in…</>
            ) : (
              <>
                <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center">
                  <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" className="w-4 h-4" />
                </span>
                Continue with Google
                <ArrowRight className="w-4 h-4 opacity-60 group-hover:translate-x-0.5 group-hover:opacity-100 transition" />
              </>
            )}
          </button>
          <p className="flex items-start gap-2 text-xs text-ink-3 max-w-sm">
            <ShieldCheck className="w-4 h-4 text-brand shrink-0" />
            Recent mail text is stored in your account only so it can be sorted and searched. Disconnect any time.
          </p>
        </div>
      </motion.div>
      <div className="hidden lg:flex justify-center"><Preview /></div>
    </div>
  );
}
