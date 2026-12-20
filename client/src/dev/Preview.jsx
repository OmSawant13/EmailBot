// Dev-only design preview with sample data: http://localhost:5173/#preview/today
// (also /list, /palette, /keys, /setup, /editor, /connect, /login). Not included in production builds.
import { useState } from 'react';
import TopBar from '../components/mail/TopBar';
import Sidebar from '../components/mail/Sidebar';
import ThreadList from '../components/mail/ThreadList';
import TodayView from '../components/mail/TodayView';
import CommandPalette from '../components/mail/CommandPalette';
import Toast from '../components/mail/Toast';
import { ShortcutsHelp } from '../components/mail/Shortcuts';
import { SetupWizard, SectionEditor, ConnectGmail } from '../components/mail/Setup';
import Landing from '../components/Landing';
import CalendarView from '../components/mail/CalendarView';
import ReminderDialog from '../components/mail/ReminderDialog';
import ReminderAlert from '../components/mail/ReminderAlert';
import BriefStory from '../components/mail/BriefStory';
import CodeCard from '../components/mail/CodeCard';
import Background from '../components/Background';
import { sectionMap } from '../lib/sections';
import { useTheme, usePalette, PALETTES } from '../lib/theme';
import { Sun, Inbox, Moon, PenLine, Sparkles, Check, CalendarClock } from 'lucide-react';

const SECTIONS = [
  { id: 'college', name: 'College', description: 'Academic mail from professors and the department: timetables, syllabus, results.', icon: 'GraduationCap' },
  { id: 'internships', name: 'Internships', description: 'Internshala, LinkedIn and company mail about internships and interviews.', icon: 'Briefcase' },
  { id: 'events', name: 'Campus Events', description: 'Invites from E-Cell, clubs and fests.', icon: 'CalendarDays' },
  { id: 'people', name: 'People', description: 'Mail written personally by friends and family.', icon: 'Users' },
];
const day = 86400000;
const now = Date.now();
const PREVIEW_NOW = Date.now();
const iso = (d) => new Date(now + d * day).toISOString().slice(0, 10);
const T = (id, name, email, subject, snippet, extra = {}) => ({ id, from: { name, email }, subject, snippet, date: now - (extra.ago ?? 0) * 3600000, labelIds: ['INBOX'], count: 1, ...extra });
const THREADS = [
  T('1', 'Prof. R. Mehta', 'mehta@college.ac.in', 'DBMS end-sem timetable released', 'Dear students, the end semester timetable for DBMS is attached…', { unread: true, category: 'college', due: iso(1), action: true, actionTitle: 'DBMS end-sem exam on Tuesday', ago: 2, kind: 'exam', sub: 'exams', facts: { time: '10:00', place: 'Room 204', topic: 'DBMS' } }),
  T('2', 'Internshala', 'noreply@internshala.com', '6 new internships for Data Science', 'Based on your profile, here are internships you may like…', { category: 'internships', ago: 5, kind: 'job' }),
  T('3', 'Acme Corp Hiring', 'careers@acme.io', 'Interview: Round 2 scheduled', 'Hi! Your second round is on Friday at 11:00 AM on Google Meet…', { unread: true, category: 'internships', due: iso(4), action: true, actionTitle: 'Round 2 interview with Acme, Fri 11 AM', ago: 9, starred: true, kind: 'meeting', facts: { time: '11:00', place: 'Google Meet', topic: 'Acme Corp' }, links: { meet: 'https://meet.google.com/abc-defg-hij' } }),
  T('4', 'E-Cell', 'ecell@college.ac.in', 'Hackathon 2026: registrations open', 'Form teams of up to 4. Prizes worth ₹1,00,000…', { category: 'events', due: iso(11), action: true, actionTitle: 'Register for Hackathon by 18 Dec', ago: 26, kind: 'event', links: { register: 'https://unstop.com/hackathons/x' } }),
  T('5', 'Riya Shah', 'riya.shah@gmail.com', 'notes for tomorrow?', 'hey can you send me the OS notes from today, I missed class 🙏', { unread: true, category: 'people', ago: 3 }),
  T('6', 'Exam Cell', 'exams@college.ac.in', 'Fee payment reminder', 'Last date to pay the semester fee without fine is 10 December…', { category: 'college', due: iso(3), action: true, actionTitle: 'Pay semester fee by 10 Dec', ago: 30, kind: 'payment', sub: 'notices', links: { form: 'https://forms.gle/x' } }),
  T('7', 'LinkedIn', 'jobs-noreply@linkedin.com', 'Aarav, 12 new jobs match your preferences', 'Software Engineer Intern at Stripe, Data Analyst at…', { category: 'internships', ago: 50 }),
  T('8', 'Arjun', 'arjun.k@gmail.com', 'Trip plan 🏔️', 'So are we doing Lonavala on the weekend or not??', { category: 'people', ago: 72, count: 4, senders: ['Arjun', 'me', 'Neha'] }),
];
const OVERDUE = T('9', 'Exam Cell', 'exams@college.ac.in', 'Library fine reminder', 'Pay the pending library fine of Rs 150.',
  { category: 'college', due: iso(-3), action: true, actionTitle: 'Pay library fine (Rs 150)', ago: 90, kind: 'pay', overdue: true });
const DONE = [T('10', 'Prof. R. Mehta', 'mehta@college.ac.in', 'Submit DBMS assignment', '', { actionTitle: 'Submit DBMS assignment', action: true, actionDone: true })];
const IMPORTANT = [
  T('i1', 'Exam Cell', 'exams@college.ac.in', 'Result Declaration – Semester 5 (2026)', 'The results of Semester 5 have been declared…', { unread: true, category: 'college', ago: 1, importance: 'high', gist: 'Your Semester 5 results are out' }),
  T('i2', 'Acme Careers', 'careers@acme.io', 'Update on your application', 'Unfortunately we will not be moving forward…', { category: 'internships', ago: 20, importance: 'high', gist: 'Acme did not move forward with your application' }),
];
const OVERVIEW = {
  important: IMPORTANT,
  done: DONE,
  action: [OVERDUE, ...THREADS.filter((t) => t.action)].map((t, k) => {
    const n = t.due ? Math.round((new Date(`${t.due}T12:00`) - new Date(`${iso(0)}T12:00`)) / 86400000) : null;
    return { ...t, horizon: n === null ? 'week' : n < 0 ? 'overdue' : n === 0 ? 'today' : n <= 7 ? 'week' : 'later', score: 1 - k * 0.05 };
  }), people: THREADS.filter((t) => t.category === 'people' && t.unread),
  noiseToday: 23, counts: { college: 1, internships: 1, people: 1, noise: 87 }, synced: 300,
  sections: Object.fromEntries(['college', 'internships', 'events', 'people', 'other', 'noise'].map((id, k) => {
    const mine = THREADS.filter((t) => t.category === id);
    return [id, { total: [36, 157, 15, 6, 16, 87][k], unread: [16, 138, 11, 2, 13, 71][k], latest: mine.slice(0, 3) }];
  })),
};
const USER = { displayName: 'Aarav Mehta', photoURL: null };


// Side-by-side palette comparison: #preview/compare
function MiniApp({ id, dark }) {
  return (
    <div data-palette={id} className={`${dark ? 'dark' : ''} relative overflow-hidden p-5 bg-canvas text-ink`}>
      <div className="absolute -top-16 -left-10 w-56 h-56 rounded-full bg-brand opacity-[0.16] blur-3xl" />
      <div className="relative flex items-center justify-between">
        <span className="flex items-center gap-2 h-9 px-3 rounded-xl ai-gradient text-on-ai text-xs font-semibold glow"><PenLine size={14} /> Compose</span>
        <span className="text-[11px] font-semibold text-brand-ink bg-brand-soft rounded-full px-2 py-0.5">4 today</span>
      </div>
      <p className="relative mt-4 font-display text-[26px] leading-none font-bold tracking-[-0.03em]">Hello, <span className="ai-text">Aarav.</span></p>
      <div className="relative mt-4 glass glass-edge rounded-2xl p-3 flex items-center gap-2">
        <span className="w-7 h-7 rounded-lg ai-gradient flex items-center justify-center"><Sparkles size={13} className="text-on-ai" /></span>
        <span className="text-xs text-ink-3 flex-1">Ask your inbox…</span>
        <span className="text-[10px] px-2 py-1 rounded-full bg-raised text-ink-2">Kya koi exam hai?</span>
      </div>
      <div className="relative mt-3 glass glass-edge rounded-2xl p-3">
        <span className="block w-8 h-1 rounded-full mark-urgent mb-2" />
        <p className="text-[13px] font-semibold">DBMS exam on Tuesday</p>
        <div className="mt-2 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 px-1.5 h-5 rounded-md text-[10px] font-semibold tone-urgent"><CalendarClock size={10} /> Tomorrow</span>
          <span className="px-1.5 h-5 inline-flex items-center rounded-md text-[10px] tint-0">College</span>
          <span className="ml-auto w-6 h-6 rounded-full border border-line-strong flex items-center justify-center text-ink-3"><Check size={12} /></span>
        </div>
      </div>
      <div className="relative mt-3 flex items-center gap-2 text-xs">
        <span className="flex-1 h-8 rounded-lg bg-select flex items-center px-2.5 font-semibold">Internships <span className="ml-auto text-brand-ink">138</span></span>
        <span className="h-8 px-3 rounded-lg bg-brand text-on-brand flex items-center font-semibold">Reply</span>
      </div>
    </div>
  );
}

function Compare() {
  return (
    <div className="min-h-screen bg-[#e9e7e3] p-6">
      <h1 className="font-display text-3xl font-bold tracking-tight text-[#1d1c1a] mb-1">Pick your colors</h1>
      <p className="text-sm text-[#5c5953] mb-5">Each column: light theme on top, dark theme below. Same app, only the accent changes.</p>
      <div className="grid grid-cols-4 gap-4">
        {PALETTES.map((p) => (
          <div key={p.id} className="rounded-2xl overflow-hidden shadow-lg ring-1 ring-black/5">
            <div className="px-4 py-2.5 bg-white flex items-center gap-2 text-sm font-semibold text-[#1d1c1a]">
              <span className="w-4 h-4 rounded-full" style={{ background: p.swatch[0] }} /> {p.name}
            </div>
            <MiniApp id={p.id} />
            <MiniApp id={p.id} dark />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Preview() {
  const [, screenName = 'today', forced, forcedColors] = window.location.hash.split('/');
  // The comparison page sets light/dark per tile, so the page itself must be light.
  const [theme, setTheme] = useTheme(screenName === 'compare' ? 'light' : forced);
  const [colors, setColors] = usePalette(forcedColors);
  const screen = screenName;
  const byId = sectionMap(SECTIONS);
  const [selection, setSelection] = useState(new Set(screen === 'select' ? ['2', '7'] : []));
  const [ov, setOv] = useState(OVERVIEW); // ticking a card in the preview really removes it
  const done = (t) => setOv((o) => ({ ...o, action: o.action.filter((x) => x.id !== t.id) }));

  if (screen === 'compare') return <Compare />;
  if (screen === 'login') return <Landing onLogin={() => {}} />;
  if (screen === 'connect') return <ConnectGmail user={USER} onSignOut={() => {}} />;
  if (screen === 'setup') return <SetupWizard profile={{ setup: { state: 'syncing', done: 120, total: 300 } }} onDone={() => {}} onNotConnected={() => {}} />;
  if (screen === 'proposed') return <SetupWizard profile={{ setup: { state: 'proposed', source: 'ai', persona: 'engineering student in India', proposal: SECTIONS } }} onDone={() => {}} onNotConnected={() => {}} />;

  const CAL = [
    { type: 'mail', id: 'a', date: '2026-12-15', time: '11:00', title: 'AnchorStone interview', label: 'Interview', from: 'Placements', task: true, done: true, place: 'Turbhe, Navi Mumbai' },
    { type: 'mail', id: 'b', date: '2026-12-14', title: 'Resume submission deadline', task: true, done: false },
    { type: 'mail', id: 'c', date: '2026-12-19', title: 'Apply for Software Dev Intern', task: true, done: false },
    { type: 'reminder', id: 'r1', date: '2026-12-19', at: Date.parse('2026-12-19T18:00'), title: 'Call mom about fee', done: false },
    { type: 'mail', id: 'd', date: '2026-12-22', time: '10:00', title: 'End-sem exam: DBMS', task: true, done: false },
    { type: 'reminder', id: 'r2', date: '2026-12-22', at: Date.parse('2026-12-22T08:00'), title: 'Carry ID card', done: false },
    { type: 'send', id: 's', date: '2026-12-21', at: Date.parse('2026-12-21T09:00'), title: 'Send: Weekly report', to: 'team@acme.com' },
  ];
  if (screen === 'codes') {
    const t = Date.parse('2026-12-20T12:00:00');
    return (
      <div className="h-screen bg-canvas">
        <CodeCard codes={[
          { id: 'c1', code: '525277', service: 'Air Suvidha', expiresAt: PREVIEW_NOW + 17 * 60000, date: t },
          { id: 'c2', code: 'G-482913', service: 'Google', expiresAt: PREVIEW_NOW + 4 * 60000, date: t },
        ]} />
      </div>
    );
  }
  if (screen === 'brief' || screen === 'brief-quiet') {
    const today = new Date().toISOString().slice(0, 10);
    const full = {
      date: today, greeting: 'Good morning, Om', quiet: false, week: 4, noise: 37,
      summary: '2 important updates · 1 due today · 1 overdue · 2 things on your schedule · 1 scam blocked',
      important: [{ id: 'i1', title: 'Your Semester 5 results are out', from: 'Exam Cell' }, { id: 'i2', title: 'Refund of ₹1,240 issued', from: 'Amazon' }],
      dueToday: [{ id: 'd1', title: 'Submit DBMS assignment', time: '23:59', from: 'Prof. R. Mehta' }],
      overdue: [{ id: 'o1', title: 'Pay library fine (Rs 150)', due: today }],
      schedule: [{ id: 's1', type: 'reminder', time: '11:30', title: 'Call the bank' }, { id: 's2', type: 'event', time: '15:00', title: 'Round 2 interview with Acme', place: 'Google Meet' }],
      scams: [{ id: 'x1', subject: 'Complete your onboarding', why: 'Asks ₹399 to start an internship' }],
    };
    const quiet = { ...full, quiet: true, summary: 'Nothing needs you today.', important: [], dueToday: [], overdue: [], schedule: [], scams: [], week: 0, noise: 12 };
    const data = screen === 'brief' ? full : quiet;
    return <BriefStory fetchBrief={() => Promise.resolve(data)} onClose={() => {}} onOpen={() => {}} />;
  }
  if (screen === 'reminder') return (
    <div className="h-screen bg-canvas"><ReminderDialog initial={{ text: 'Pay hostel fee', subject: 'Fee reminder: Semester VI' }} onClose={() => {}} />
      <ReminderAlert items={[{ id: 'x', text: 'Carry ID card to the exam hall', at: Date.parse('2026-12-22T08:00'), subject: 'End-sem timetable released', threadId: 't' }]} onDone={() => {}} onSnooze={() => {}} onOpen={() => {}} /></div>
  );
  const main = screen === 'calendar'
    ? <CalendarView initialDate="2026-12-15" fetchItems={() => Promise.resolve({ items: CAL })} onOpen={() => {}} onAddReminder={() => {}} />
    : screen === 'list' || screen === 'select'
    ? <ThreadList title="Internships" subtitle={SECTIONS[1].description} threads={THREADS}
      subsections={[{ id: 'interviews', name: 'Interviews' }, { id: 'offers', name: 'Offers & Onboarding' }, { id: 'alerts', name: 'Job Alerts' }]}
      activeSub={null} subCounts={{ interviews: { total: 31 }, offers: { total: 4 }, alerts: { total: 20 } }} onPickSub={() => {}} sections={SECTIONS} sectionsById={byId} showSection
      selection={selection} setSelection={setSelection} focusId="3" pageInfo={{ label: '1–8 of 157', hasPrev: false, hasNext: true }}
      onPrev={() => {}} onNext={() => {}} onRefresh={() => {}} onOpen={() => {}} onAction={() => {}} onMove={() => {}} emptyText="" />
    : <TodayView onBrief={() => {}} user={USER} overview={ov} sections={SECTIONS} sectionsById={byId} onOpen={() => {}} onNavigate={() => {}} onAsk={() => {}} onDone={done} />;

  return (
    <div className="relative h-screen flex flex-col bg-canvas text-ink">
      <Background />
      <TopBar className="relative z-10" user={USER} gmailEmail="aarav@example.com" theme={theme} onTheme={setTheme} colors={colors} onColors={setColors} onSearch={() => {}} onAsk={() => {}} onToggleSidebar={() => {}}
        onEditSections={() => {}} onShortcuts={() => {}} onPalette={() => {}} onDisconnect={() => {}} onLogout={() => {}} />
      <div className="relative z-10 flex-1 flex min-h-0">
        <Sidebar open={false} view={screen === 'today' ? { type: 'today' } : screen === 'calendar' ? { type: 'calendar' } : { type: 'section', id: 'internships' }} sections={SECTIONS} sectionsById={byId}
          counts={OVERVIEW.counts} inboxUnread={3} todayCount={4}
          subsections={{ internships: [{ id: 'interviews', name: 'Interviews' }, { id: 'offers', name: 'Offers & Onboarding' }, { id: 'alerts', name: 'Job Alerts' }] }}
          sectionStats={{ internships: { subs: { interviews: { unread: 2 }, alerts: { unread: 5 } } } }} onNavigate={() => {}} onCompose={() => {}} onEditSections={() => {}} />
        <main className={`flex-1 min-w-0 lg:mr-3 lg:mb-3 lg:rounded-[28px] overflow-hidden ${screen === 'today' || screen === 'palette' || screen === 'keys' || screen === 'calendar' ? '' : 'glass glass-edge'}`}>{main}</main>
      </div>
      {screen === 'palette' && <CommandPalette onClose={() => {}} onSearch={() => {}} onAsk={() => {}}
        commands={[{ id: 't', group: 'Go to', label: 'Today', icon: Sun, iconClass: 'text-amber-500', hint: 'g h', run: () => {} },
          { id: 'i', group: 'Go to', label: 'Inbox', icon: Inbox, hint: 'g i', run: () => {} },
          ...SECTIONS.map((s) => ({ id: s.id, group: 'Sections', label: s.name, icon: byId[s.id].Icon, iconClass: byId[s.id].dot, run: () => {} })),
          { id: 'd', group: 'Theme', label: 'Dark theme', icon: Moon, run: () => {} }]} />}
      {screen === 'keys' && <ShortcutsHelp onClose={() => {}} />}
      {screen === 'editor' && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-surface border border-line rounded-3xl shadow-pop p-8">
            <SectionEditor title="Your sections" subtitle="Changes re-sort your mail in the background." initial={SECTIONS} onSaved={() => {}} onCancel={() => {}} />
          </div>
        </div>
      )}
      {screen === 'today' && <Toast toast={{ message: 'Marked done', undo: () => {} }} onClose={() => {}} />}
    </div>
  );
}
