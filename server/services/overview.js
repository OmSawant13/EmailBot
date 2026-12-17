// "Today" view + unread counts, computed from the mirror. Shared by the web API and the MCP server.
const store = require('./store');
const { localDate } = require('../config/time');

const DAY = 24 * 60 * 60 * 1000;
const LIST_FIELDS = ['subject', 'snippet', 'date', 'from', 'senders', 'count', 'unread', 'starred', 'labelIds',
    'category', 'action', 'actionTitle', 'actionDone', 'due', 'isPerson', 'inInbox', 'lastMessageId',
    'kind', 'facts', 'links', 'sub'];


async function getOverview(uid) {
    const docs = await store.listMirror(uid, { fields: LIST_FIELDS });
    const today = localDate();
    const now = Date.now();

    const action = docs
        .filter((d) => d.action && !d.actionDone && (d.due ? d.due >= today : now - d.date < 7 * DAY))
        .sort((a, b) => (a.due && b.due ? a.due.localeCompare(b.due) : a.due ? -1 : b.due ? 1 : b.date - a.date))
        .slice(0, 10);
    const people = docs.filter((d) => d.isPerson && d.unread && d.category !== 'noise').slice(0, 6);
    const noiseToday = docs.filter((d) => d.category === 'noise' && now - d.date < DAY).length;

    const counts = { noise: 0 };
    for (const d of docs) {
        if (d.category === 'noise') counts.noise++;
        else if (d.unread && d.category) counts[d.category] = (counts[d.category] || 0) + 1;
    }
    // Per section: total, unread and the latest few mails (for the Today section cards).
    const sections = {};
    for (const d of docs) {
        if (!d.category) continue;
        const sec = sections[d.category] || (sections[d.category] = { total: 0, unread: 0, latest: [], subs: {} });
        sec.total++;
        if (d.unread) sec.unread++;
        if (d.sub) {
            const sub = sec.subs[d.sub] || (sec.subs[d.sub] = { total: 0, unread: 0 });
            sub.total++;
            if (d.unread) sub.unread++;
        }
        if (sec.latest.length < 3) sec.latest.push({ id: d.id, from: d.from, subject: d.subject, date: d.date, unread: d.unread });
    }
    return { action, people, noiseToday, counts, sections, synced: docs.length };
}

async function listSectionThreads(uid, sectionId, offset = 0, limit = 50, sub = null) {
    const docs = (await store.listMirror(uid, { fields: LIST_FIELDS }))
        .filter((d) => d.category === sectionId && (!sub || d.sub === sub));
    return { threads: docs.slice(offset, offset + limit), total: docs.length, nextOffset: offset + limit < docs.length ? offset + limit : null };
}

module.exports = { getOverview, listSectionThreads, LIST_FIELDS };
