// "Today" view + unread counts, computed from the mirror. Shared by the web API and the MCP server.
const store = require('./store');
const { localDate } = require('../config/time');
const { regDomain, PUBLIC_MAIL } = require('./scam');
const { CODE_TTL } = require('./otp');

const DAY = 24 * 60 * 60 * 1000;
const OVERDUE_DAYS = 14;
// Only tasks can be overdue. Something to attend that already happened is simply over.
const CAN_BE_OVERDUE = new Set(['do', 'pay', 'reply']);
const LIST_FIELDS = ['subject', 'snippet', 'date', 'from', 'senders', 'count', 'unread', 'starred', 'labelIds',
    'category', 'action', 'actionTitle', 'actionDone', 'due', 'isPerson', 'inInbox', 'lastMessageId',
    'kind', 'facts', 'links', 'sub', 'actionDoneAt', 'sortedBy', 'wokeAt', 'files', 'risk', 'autoDone', 'recipients', 'bulk', 'heldAction', 'lastFromMe', 'importance', 'gist', 'importantAck', 'otp'];

// ---------------------------------------------------------------- what "Needs you" shows
// Universal signals only (no field-specific words): how soon, what kind of ask, how personal,
// whether you have a relationship with the sender, and how sure we are it is a task at all.
// Modelled on how priority inboxes rank (sender interaction + content + urgency), kept explainable.
const KIND_WEIGHT = { pay: 1, do: 0.9, reply: 0.85, attend: 0.8, track: 0.5, read: 0.4 };
const BIG_LIST = 5;
const SYSTEM_OVERDUE_DAYS = 3;
const guessedSort = (d) => d.sortedBy === 'keywords' || d.sortedBy === 'neighbours';
const dayDiff = (a, b) => Math.round((new Date(`${a}T12:00`) - new Date(`${b}T12:00`)) / DAY);

function eligible(d, today, overdueFrom, now) {
    if (!d.action || d.actionDone || d.heldAction || d.risk?.level === 'danger') return false;
    if (d.category === 'noise' || d.kind === 'offer') return false;
    // A keyword guess (AI busy) only counts when a person wrote to you directly.
    if (guessedSort(d) && !(d.isPerson && !(d.recipients >= BIG_LIST))) return false;
    if (d.due) {
        if (d.due >= today) return d.kind === 'read' || d.kind === 'track' ? dayDiff(d.due, today) <= 2 : true;
        // A person's request can still be done late (2 weeks). A deadline set by a system or platform
        // (application closes, form shuts) is gone soon after it passes: 3 days of overdue, then history.
        if (!CAN_BE_OVERDUE.has(d.kind) || guessedSort(d)) return false;
        return d.isPerson ? d.due >= overdueFrom : dayDiff(today, d.due) <= SYSTEM_OVERDUE_DAYS;
    }
    const fresh = d.kind === 'read' || d.kind === 'track' ? 3 : 7;
    return now - d.date < fresh * DAY;
}

function score(d, today, now, sentTo) {
    const n = d.due ? dayDiff(d.due, today) : null;
    const urgency = n === null ? 0.45 * Math.max(0.2, 1 - (now - d.date) / (7 * DAY))
        : n <= 0 ? 1 : n === 1 ? 0.85 : n <= 3 ? 0.7 : n <= 7 ? 0.5 : 0.25;
    const email = (d.from?.email || '').toLowerCase();
    const domain = email.split('@')[1] || '';
    let personal = 1;
    if (d.isPerson) personal += 0.25;
    if (d.recipients > 0 && d.recipients <= 3) personal += 0.15;
    if (d.recipients >= BIG_LIST * 4 || d.bulk) personal -= 0.2;
    if (sentTo.has(email) || sentTo.has(domain)) personal += 0.2; // you have written to them
    if (d.starred) personal += 0.15;
    const sure = guessedSort(d) ? 0.6 : 1;
    return Math.round(urgency * (KIND_WEIGHT[d.kind] ?? 0.6) * personal * sure * 1000) / 1000;
}

// Same ask sent more than once (reminders, re-sends, "updated invitation"): keep the newest mail.
const words = (s) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9\u00c0-\uffff ]/g, ' ').split(/\s+/).filter((w) => w.length > 2));
function similar(a, b) {
    const A = words(a); const B = words(b);
    if (!A.size || !B.size) return false;
    let both = 0; for (const w of A) if (B.has(w)) both++;
    return both / Math.min(A.size, B.size) >= 0.6;
}
function dedupe(items, text = (d) => d.actionTitle || d.subject) {
    const kept = [];
    for (const d of [...items].sort((a, b) => b.date - a.date)) {
        // Same organisation (updates.x.com = x.com); on gmail.com etc. only the exact same person.
        const org = (e) => { const a = (e || '').toLowerCase(); const dom = a.split('@')[1] || ''; return PUBLIC_MAIL.test(dom) ? a : regDomain(dom) || a; };
        const sender = org(d.from?.email);
        const twin = kept.find((k) => org(k.from?.email) === sender && similar(text(k), text(d)));
        if (twin) { twin.repeats = (twin.repeats || 1) + 1; continue; }
        kept.push(d);
    }
    return kept;
}

// horizon: overdue | today | week (next 7 days, or no date but fresh) | later
const horizonOf = (d, today) => (!d.due ? 'week' : d.due < today ? 'overdue' : d.due === today ? 'today' : dayDiff(d.due, today) <= 7 ? 'week' : 'later');


// ---------------------------------------------------------------- the attention policy
// One pure function decides everything Today shows, so it can be tested without a database.
// docs: mirror docs; now: ms timestamp; today: 'YYYY-MM-DD' in the user's zone; sentTo: Set of
// addresses/domains the user has written to.
function attention(docs, { now, today, sentTo = new Set() }) {
    // Overdue tasks stay a while instead of vanishing the moment the date passes (see eligible()).
    const overdueFrom = (() => { const d = new Date(`${today}T12:00`); d.setDate(d.getDate() - OVERDUE_DAYS); return localDate(d.getTime()); })();
    // Everything that genuinely needs you, each with a score and a horizon. The client decides how many
    // to show per horizon; nothing here is cut to a fixed count, so a ticked card is never "replaced".
    const action = dedupe(docs.filter((d) => eligible(d, today, overdueFrom, now)))
        .map((d) => ({ ...d, overdue: Boolean(d.due && d.due < today), horizon: horizonOf(d, today), score: score(d, today, now, sentTo) }))
        .sort((a, b) => (a.due && b.due ? a.due.localeCompare(b.due) || b.score - a.score : a.due ? -1 : b.due ? 1 : b.score - a.score));
    // Important: things you should KNOW (a result, an offer or rejection, money that moved, an account
    // alert, a change to your plans), task or not. Stays until you mark it seen ("Got it"), for up to
    // 7 days while unread, 3 days once opened. A mail already shown as a Needs-you card isn't repeated.
    const asTask = new Set(action.map((d) => d.id));
    const important = dedupe(docs
        // Noise included: a high one there was misfiled (it is shown with fromNoise so the user can see why).
        .filter((d) => d.importance === 'high' && !d.importantAck && !asTask.has(d.id) && !d.otp
            && d.risk?.level !== 'danger' && !d.heldAction && now - d.date < (d.unread ? 7 : 3) * DAY), (d) => d.gist || d.subject)
        .sort((a, b) => b.date - a.date)
        .slice(0, 12)
        .map((d) => (d.category === 'noise' ? { ...d, fromNoise: true } : d));
    // Recently completed, so a ticked card can be found (and undone) again.
    const done = docs
        .filter((d) => d.action && d.actionDone && now - (d.actionDoneAt || d.date) < 14 * DAY)
        .sort((a, b) => (b.actionDoneAt || b.date) - (a.actionDoneAt || a.date))
        .slice(0, 12);
    // "Waiting on you": a person wrote to YOU (not a list), recently, and you haven't answered.
    // Invites, notices and updates are not someone waiting for your reply.
    const people = docs.filter((d) => d.isPerson && d.unread && d.category !== 'noise' && now - d.date < 14 * DAY
        && !(d.recipients >= BIG_LIST) && !d.bulk && !d.lastFromMe && d.risk?.level !== 'danger'
        && !['attend', 'read', 'offer', 'track'].includes(d.kind))
        .sort((a, b) => b.date - a.date).slice(0, 6);
    // One-time codes from the last 20 minutes (shown in-app with Copy; after that they're just Noise).
    const codes = docs.filter((d) => d.otp?.code && now - d.date < CODE_TTL && d.date <= now + 60e3)
        .sort((a, b) => b.date - a.date).slice(0, 3)
        .map((d) => ({ id: d.id, code: d.otp.code, service: d.otp.service, subject: d.subject, date: d.date, expiresAt: d.date + CODE_TTL }));
    return { action, important, done, people, codes };
}

async function getOverview(uid) {
    const [docs, profile] = await Promise.all([store.listMirror(uid, { fields: LIST_FIELDS }), store.getProfile(uid)]);
    const sentTo = new Set((profile.sentTo || []).map((x) => String(x).toLowerCase()));
    const now = Date.now();
    const { action, important, done, people, codes } = attention(docs, { now, today: localDate(now), sentTo });
    const noiseToday = docs.filter((d) => d.category === 'noise' && now - d.date < DAY).length;

    const counts = { noise: 0, important: 0 };
    for (const d of docs) {
        if (d.unread && isImportant(d)) counts.important++; // unread important mail (sidebar badge)
        if (d.category === 'noise') counts.noise++;
        else if (d.unread && d.category) counts[d.category] = (counts[d.category] || 0) + 1;
    }
    // Per section: total, unread and the latest few mails (for the Today section cards).
    const validSubs = new Map(Object.entries(profile.subsections || {}).map(([sec, list]) => [sec, new Set(list.map((x) => x.id))]));
    const sections = {};
    for (const d of docs) {
        if (!d.category) continue;
        const sec = sections[d.category] || (sections[d.category] = { total: 0, unread: 0, latest: [], subs: {} });
        sec.total++;
        if (d.unread) sec.unread++;
        if (d.sub && validSubs.get(d.category)?.has(d.sub)) { // only sub-sections that belong to this section
            const sub = sec.subs[d.sub] || (sec.subs[d.sub] = { total: 0, unread: 0 });
            sub.total++;
            if (d.unread) sub.unread++;
        }
        if (sec.latest.length < 3) sec.latest.push({ id: d.id, from: d.from, subject: d.subject, date: d.date, unread: d.unread });
    }
    // Snoozed mail that came back in the last day, shown on top of Today.
    const woke = docs.filter((d) => d.wokeAt && now - d.wokeAt < DAY).sort((a, b) => b.wokeAt - a.wokeAt).slice(0, 6);
    return { action, important, codes, done, woke, people, noiseToday, counts, sections, synced: docs.length };
}

// "important" is a virtual section: every mail rated important, kept for good (archived mail too),
// shown with its one-line gist. Codes and likely scams are never in it.
const isImportant = (d) => d.importance === 'high' && !d.otp && d.risk?.level !== 'danger' && !d.heldAction;
async function listSectionThreads(uid, sectionId, offset = 0, limit = 50, sub = null) {
    if (sectionId === 'important') {
        const docs = (await store.listMirror(uid, { fields: LIST_FIELDS, inboxOnly: false }))
            .filter(isImportant)
            .map((d) => (d.gist ? { ...d, snippet: `⭐ ${d.gist}` } : d));
        return { threads: docs.slice(offset, offset + limit), total: docs.length, nextOffset: offset + limit < docs.length ? offset + limit : null };
    }
    const docs = (await store.listMirror(uid, { fields: LIST_FIELDS }))
        .filter((d) => d.category === sectionId && (!sub || d.sub === sub));
    return { threads: docs.slice(offset, offset + limit), total: docs.length, nextOffset: offset + limit < docs.length ? offset + limit : null };
}

// Tasks that dropped off Today because they're old (the default 2-3 week window), newest first.
// The user can page back through them by date if they want to; nothing is hidden for good.
async function listPastTasks(uid, offset = 0, limit = 20) {
    const docs = await store.listMirror(uid, { fields: LIST_FIELDS, inboxOnly: false });
    const today = localDate();
    const now = Date.now();
    const overdueFrom = localDate(now - OVERDUE_DAYS * DAY);
    const when = (d) => d.due || localDate(d.date);
    const past = docs
        .filter((d) => d.action && (d.due
            ? d.due < overdueFrom || (d.due < today && !CAN_BE_OVERDUE.has(d.kind))
            : now - d.date >= 7 * DAY))
        .map((d) => ({ ...d, when: when(d) }))
        .sort((a, b) => b.when.localeCompare(a.when) || b.date - a.date);
    const items = past.slice(offset, offset + limit);
    return { items, total: past.length, nextOffset: offset + limit < past.length ? offset + limit : null };
}

module.exports = { getOverview, attention, listSectionThreads, listPastTasks, LIST_FIELDS };
