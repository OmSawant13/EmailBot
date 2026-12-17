// Instant search over the local copy of the user's mail (no Gmail round trip).
// Words: every word of the query must appear somewhere (sender, subject, AI label/topic,
// text); field hits are weighted (sender/subject count more than body). Meaning: results
// from the embedding search are merged in, so "fee kab bharna hai" finds "Payment due".
// Newer mail ranks slightly higher. Queries with Gmail operators (from:, has:…) are left to
// Gmail search, which understands them.
const store = require('./store');
const { retrieve } = require('./rag');

const OPERATOR = /\b(from|to|subject|has|is|in|after|before|older_than|newer_than|label|filename|larger|smaller|cc|bcc|category):/i;
const FIELDS = ['subject', 'snippet', 'date', 'from', 'senders', 'count', 'unread', 'starred', 'labelIds', 'lastMessageId',
    'category', 'action', 'actionTitle', 'actionDone', 'due', 'kind', 'facts', 'links', 'sub', 'text', 'attachText'];
const DAY = 24 * 60 * 60 * 1000;

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const split = (s) => norm(s).split(/[^\p{L}\p{N}@]+/u).filter(Boolean);
// Question/filler words in English and Hinglish: language, not topics, so they never decide a match.
const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'of', 'to', 'for', 'in', 'on', 'my', 'me', 'i', 'and', 'or', 'any',
    'what', 'when', 'where', 'which', 'who', 'how', 'do', 'does', 'did', 'about', 'with', 'from', 'this', 'that', 'it',
    'kya', 'kab', 'kaha', 'kahan', 'kaun', 'kaise', 'kitna', 'kitne', 'hai', 'hain', 'tha', 'thi', 'mera', 'meri', 'mere',
    'mujhe', 'mko', 'muje', 'ka', 'ki', 'ke', 'ko', 'se', 'mai', 'main', 'aur', 'ya', 'koi', 'kuch', 'bhi', 'na', 'nahi']);
const terms = (q) => split(q).filter((w) => w.length >= 2 && !STOP.has(w));
// Word-start matching ("exam" matches "exams", not "example").
const fieldHit = (wordsOfField, t) => wordsOfField.some((w) => w.startsWith(t));

// Returns { all: every term matched, matched: how many, score }.
function wordScore(doc, list) {
    const sender = split(`${doc.from?.name} ${doc.from?.email} ${(doc.senders || []).join(' ')}`);
    const subject = split(doc.subject);
    const meta = split(`${doc.facts?.label || ''} ${doc.facts?.topic || ''} ${doc.actionTitle || ''}`);
    const body = split(`${doc.snippet} ${doc.text} ${doc.attachText || ''}`);
    let score = 0;
    let matched = 0;
    for (const t of list) {
        const hit = (fieldHit(sender, t) ? 3 : 0) + (fieldHit(subject, t) ? 3 : 0) + (fieldHit(meta, t) ? 2 : 0) + (fieldHit(body, t) ? 1 : 0);
        if (hit) matched++;
        score += hit;
    }
    return { all: matched === list.length, matched, score };
}

async function searchLocal(uid, q, { limit = 50 } = {}) {
    const query = String(q || '').trim().slice(0, 300);
    if (!query) return { threads: [], gmailOnly: false };
    if (OPERATOR.test(query)) return { threads: [], gmailOnly: true };
    const list = terms(query);
    const docs = await store.listMirror(uid, { inboxOnly: false, fields: FIELDS });
    const now = Date.now();
    const scored = new Map();
    // Mails with ALL the words first; if none has them all, rank by how many words match.
    const graded = list.length ? docs.map((d) => ({ d, w: wordScore(d, list) })).filter((x) => x.w.score > 0) : [];
    const complete = graded.filter((x) => x.w.all);
    const pool = complete.length ? complete : graded.filter((x) => x.w.matched >= Math.max(1, Math.ceil(list.length / 2)));
    for (const { d, w } of pool) scored.set(d.id, { doc: d, score: w.score + (w.all ? 5 : 0) });
    // Meaning-based matches (skipped quietly if the embedding model isn't ready).
    try {
        const hits = await retrieve(uid, query, { limit: 20, minScore: 0.82 });
        for (const h of hits) {
            const prev = scored.get(h.doc.id);
            const meaning = (h.score - 0.8) * 40; // ~0.8-1.6 boost for strong meaning matches
            if (prev) prev.score += meaning;
            else {
                const full = docs.find((d) => d.id === h.doc.id);
                if (full) scored.set(full.id, { doc: full, score: meaning });
            }
        }
    } catch { /* words-only results are still useful */ }
    const results = [...scored.values()]
        .map((r) => ({ ...r, score: r.score + Math.max(0, 2 - (now - (r.doc.date || 0)) / (30 * DAY)) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ doc }) => { const { text, attachText, ...rest } = doc; return rest; }); // eslint-disable-line no-unused-vars
    return { threads: results, gmailOnly: false, searched: docs.length };
}

module.exports = { searchLocal };
