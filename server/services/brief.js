// Morning brief: your day in one look. Sent at the time the user picks (default 08:00, their zone)
// to push + Telegram, and shown in the app as tap-through cards.
const store = require('./store');
const { attention, LIST_FIELDS } = require('./overview');
const { localDate } = require('../config/time');

const DAY = 24 * 60 * 60 * 1000;
const zone = () => process.env.APP_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;
const hhmm = (ts) => new Intl.DateTimeFormat('en-GB', { timeZone: zone(), hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Pure: builds the brief from mirror docs + profile. Everything the cards and the messages need.
function composeBrief({ docs, profile, now, today, name = '' }) {
    const { action, important } = attention(docs, { now, today, sentTo: new Set(profile.sentTo || []) });
    const since = now - DAY;
    const dueToday = action.filter((t) => t.horizon === 'today' && t.kind !== 'attend');
    const overdue = action.filter((t) => t.horizon === 'overdue');
    // Today's plan: events with a time today + your own reminders for today, in time order.
    const schedule = [
        ...action.filter((t) => t.due === today && t.kind === 'attend')
            .map((t) => ({ id: t.id, type: 'event', time: t.facts?.time || null, title: t.actionTitle || t.subject, place: t.facts?.place || null })),
        ...(profile.reminders || []).filter((r) => !r.doneAt && localDate(r.at) === today)
            .map((r) => ({ id: r.id, type: 'reminder', time: hhmm(r.at), title: r.text, threadId: r.threadId || null })),
    ].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    const scams = docs.filter((d) => d.date >= since && (d.risk?.level === 'danger' || d.heldAction) && !d.riskDismissed);
    const noise = docs.filter((d) => d.date >= since && d.category === 'noise').length;
    const week = action.filter((t) => t.horizon === 'week').length;

    const bits = [
        important.length && plural(important.length, 'important update'),
        dueToday.length && `${dueToday.length} due today`,
        overdue.length && `${overdue.length} overdue`,
        schedule.length && plural(schedule.length, 'thing', 'things') + ' on your schedule',
        scams.length && plural(scams.length, 'scam') + ' blocked',
    ].filter(Boolean);
    const first = (name || '').split(' ')[0];
    return {
        date: today,
        greeting: `Good morning${first ? `, ${first}` : ''}`,
        summary: bits.length ? bits.join(' · ') : 'Nothing needs you today.',
        quiet: !bits.length,
        important: important.slice(0, 5).map((d) => ({ id: d.id, title: d.gist || d.subject, from: d.from?.name || d.from?.email || '' })),
        dueToday: dueToday.slice(0, 6).map((t) => ({ id: t.id, title: t.actionTitle || t.subject, time: t.facts?.time || null, from: t.from?.name || '' })),
        overdue: overdue.slice(0, 6).map((t) => ({ id: t.id, title: t.actionTitle || t.subject, due: t.due })),
        schedule,
        scams: scams.slice(0, 3).map((d) => ({ id: d.id, subject: d.subject, why: d.risk?.reasons?.[0] || d.scamWhy || null })),
        noise,
        week,
    };
}

// Plain text for Telegram / push (short and scannable).
function briefText(b) {
    const lines = [`☀️ ${b.greeting}`, b.summary];
    const list = (title, items, fmt) => { if (items.length) lines.push('', title, ...items.map(fmt)); };
    list('⭐ Important', b.important, (x) => `• ${x.title}`);
    list('📌 Due today', b.dueToday, (x) => `• ${x.title}${x.time ? ` (${x.time})` : ''}`);
    list('🗓 Schedule', b.schedule, (x) => `• ${x.time ? `${x.time} ` : ''}${x.title}`);
    list('⏰ Overdue', b.overdue, (x) => `• ${x.title}`);
    if (b.scams.length) lines.push('', `🛡 Blocked ${plural(b.scams.length, 'likely scam')}`);
    if (b.noise) lines.push(`🔇 Kept ${b.noise} promos & alerts out of your way`);
    return lines.join('\n');
}

async function getBrief(uid, { name = '' } = {}) {
    const [docs, profile] = await Promise.all([store.listMirror(uid, { fields: LIST_FIELDS }), store.getProfile(uid)]);
    const now = Date.now();
    return composeBrief({ docs, profile, now, today: localDate(now), name });
}

// Is it brief time for this user right now? (their chosen HH:MM in the app's zone, once a day)
// Only within 3 hours after that time: if the server was off at 8, no "morning" brief at 3 PM.
const WINDOW_MIN = 180;
const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
function briefDue(profile, now = Date.now()) {
    const prefs = profile.briefPrefs;
    if (!prefs.on || !/^\d{2}:\d{2}$/.test(prefs.time) || profile.briefSentOn === localDate(now)) return false;
    const late = minutes(hhmm(now)) - minutes(prefs.time);
    return late >= 0 && late <= WINDOW_MIN;
}

// Sends today's brief to push + Telegram (the scheduler calls this once a day per user).
async function sendBrief(uid, profile, deliver) {
    await store.updateProfile(uid, { briefSentOn: localDate() }); // once, even if a channel fails
    const b = await getBrief(uid, { name: profile.displayName || '' });
    return deliver(uid, { id: null, title: `☀️ ${b.greeting}`, body: b.summary, text: briefText(b), url: '/?brief=1', tag: `brief-${b.date}` }, profile);
}

module.exports = { composeBrief, briefText, getBrief, briefDue, sendBrief };
