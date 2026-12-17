// Keeps the Firestore mirror of the user's inbox up to date:
//   fetch new/changed threads -> extract text -> embed (RAG) -> sort into sections.
// Only threads whose Gmail historyId changed are re-fetched, so repeat syncs are cheap.
const { listThreadIds, getThreadsFull } = require('./gmail');
const { classifyThreads, isPerson } = require('./classifier');
const { extractLinks } = require('./links');
const { verdict, senderStats } = require('./marketing');
const { listSentRecipients, isAuthError } = require('./gmail');
const { forgetConnection } = require('./gmailAccount');
const { readAttachments } = require('./extract');
const { discoverSubsections, assignSubsection, fileIntoSubsections } = require('./sections');
const { embed, SORT_MODELS } = require('../config/ai');
const store = require('./store');

const TEXT_LIMIT = 3000;
// Consumer mail providers say nothing about where someone studies or works.
const PUBLIC_MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail|rediffmail)\.[a-z.]+$/i;
const running = new Map(); // uid -> promise, so overlapping syncs for one user share work

function fileRefs(messages) {
    const out = [];
    for (const m of messages) {
        for (const a of m.attachments || []) out.push({ messageId: m.id, id: a.id, filename: a.filename, mimeType: a.mimeType, size: a.size });
        for (const [cid, part] of Object.entries(m.inline || {})) {
            if (part.attachmentId) out.push({ messageId: m.id, id: part.attachmentId, filename: cid, mimeType: part.mimeType, size: null });
        }
    }
    return out.length ? out.slice(0, 10) : null;
}

function mirrorDoc(summary) {
    const inbound = (summary.messages || []).filter((m) => !m.labelIds.includes('SENT'));
    const last = inbound[inbound.length - 1] || summary.messages?.[summary.messages.length - 1] || {};
    const doc = {
        id: summary.id,
        historyId: summary.historyId,
        subject: summary.subject,
        snippet: summary.snippet,
        date: summary.date,
        from: summary.from,
        senders: summary.senders,
        count: summary.count,
        unread: summary.unread,
        starred: summary.starred,
        labelIds: summary.labelIds,
        inInbox: summary.labelIds.includes('INBOX'),
        bulk: summary.bulk,
        lastMessageId: summary.lastMessageId,
        text: (last.plainText || summary.snippet || '').replace(/\s+/g, ' ').slice(0, TEXT_LIMIT),
        links: extractLinks(inbound.length ? inbound : summary.messages || []),
        // Attachments + inline images whose text can be read later (posters, PDFs, timetables).
        files: fileRefs(inbound.length ? inbound : summary.messages || []),
    };
    doc.isPerson = isPerson(doc);
    return doc;
}

const embedText = (d) => `${d.from?.name || ''} ${d.from?.email || ''}\n${d.subject}\n${d.attachText ? `${d.attachText.slice(0, 800)}\n` : ''}${d.text}`;

// Re-sorts docs (already holding text + embedding) with the user's current sections.
// ---------------------------------------------------------------- marketing (no AI)
const SENT_TO_MAX_AGE = 24 * 60 * 60 * 1000;

// Who the user has written to (from Sent mail), refreshed at most once a day.
async function refreshSentTo(uid, gmail) {
    const p = await store.getProfile(uid);
    if (p.sentToAt && Date.now() - p.sentToAt < SENT_TO_MAX_AGE) return p.sentTo;
    const sentTo = await listSentRecipients(gmail, { max: 300 }).catch(() => p.sentTo || []);
    await store.updateProfile(uid, { sentTo, sentToAt: Date.now() });
    return sentTo;
}

async function marketingContext(uid, profile, extraDocs = []) {
    const known = await store.listMirror(uid, { inboxOnly: false, fields: ['from', 'unread', 'starred', 'labelIds'] });
    const ownEmail = (await store.getGmailRecord(uid).catch(() => null))?.email || '';
    const ownDomain = ownEmail.split('@')[1] || '';
    return {
        stats: senderStats([...known, ...extraDocs]),
        sentTo: new Set(profile.sentTo || []),
        ownDomain: PUBLIC_MAIL.test(ownDomain) ? '' : ownDomain.toLowerCase(),
        senderRules: profile.senderRules || {},
    };
}

// Marks a mail as marketing: Noise, no embedding, never sent to the AI.
const asMarketing = (d, version) => Object.assign(d, {
    category: 'noise', sortedBy: 'marketing', kind: 'offer', action: false, actionTitle: null, due: null,
    sub: null, classifiedVersion: version,
});

async function classifyDocs(uid, docs, profile) {
    if (!profile.sections || !docs.length) return docs;
    // Re-check marketing first (the user may have started reading a sender, or set a rule).
    const mctx = await marketingContext(uid, profile);
    const marketing = new Set();
    for (const d of docs) if (verdict(d, mctx).drop) marketing.add(d.id);
    const forAi = docs.filter((d) => !marketing.has(d.id));
    const needVectors = forAi.filter((d) => !Array.isArray(d.embedding));
    if (needVectors.length) {
        const vectors = await embed(needVectors.map(embedText), 'passage').catch(() => []);
        needVectors.forEach((d, i) => { if (vectors[i]) d.embedding = vectors[i]; });
    }
    const sortedAi = await classifyNonMarketing(uid, forAi, profile);
    const byId = new Map(sortedAi.map((d) => [d.id, d]));
    return docs.map((d) => (marketing.has(d.id) ? asMarketing({ ...d }, profile.sectionsVersion) : byId.get(d.id)));
}

async function classifyNonMarketing(uid, docs, profile) {
    if (!docs.length) return [];
    const [corrections, knownSenders, vectors] = await Promise.all([
        store.getCorrections(uid),
        store.sectionsBySender(uid, docs.filter((d) => !isPerson(d)).map((d) => d.from?.email), profile.sectionsVersion),
        store.getVectors(uid),
    ]);
    // Mail sorted by AI or the user under the current sections: examples for the fallback.
    const trusted = new Set(['ai', 'user', 'sender-rule']);
    const neighbours = [...vectors.values()].filter((v) => v.classifiedVersion === profile.sectionsVersion && trusted.has(v.sortedBy) && v.category);
    for (const c of corrections) neighbours.push({ embedding: c.embedding, category: c.sectionId });
    // Who the user is (persona + own email domain) helps the AI, e.g. their college's mail is never noise.
    const ownEmail = (await store.getGmailRecord(uid).catch(() => null))?.email || '';
    const ownDomain = ownEmail.split('@')[1] || '';
    const context = { persona: profile.persona, ownDomain: PUBLIC_MAIL.test(ownDomain) ? '' : ownDomain };
    const sectionsWithSubs = profile.sections.map((s) => ({ ...s, subs: (profile.subsections?.[s.id] || []).map(({ id, name }) => ({ id, name })) }));
    const results = await classifyThreads(docs, { sections: sectionsWithSubs, senderRules: profile.senderRules, corrections, knownSenders, neighbours, context });
    const subsOf = (cat) => profile.subsections?.[cat];
    return docs.map((d, i) => ({
        ...d, ...results[i],
        sub: (results[i].sub && subsOf(results[i].category)?.some((s) => s.id === results[i].sub) ? results[i].sub : null)
            || assignSubsection(d.embedding, subsOf(results[i].category)),
        classifiedVersion: profile.sectionsVersion,
    }));
}

// refs: [{ id, historyId }]. Returns the number of threads (re)processed.
async function syncThreads(uid, gmail, refs, { profile } = {}) {
    if (!refs.length) return 0;
    profile = profile || await store.getProfile(uid);
    const existing = await store.getThreadDocs(uid, refs.map((r) => r.id));

    const stale = refs.filter((r) => {
        const doc = existing.get(r.id);
        return !doc || doc.historyId !== r.historyId || (profile.sections && doc.classifiedVersion !== profile.sectionsVersion);
    });
    if (!stale.length) return 0;

    // Only hit Gmail for threads that actually changed; version-only changes reuse stored text.
    const needFetch = stale.filter((r) => existing.get(r.id)?.historyId !== r.historyId).map((r) => r.id);
    const fetched = (await getThreadsFull(gmail, needFetch)).filter(Boolean).map(mirrorDoc);

    const docs = [];
    const toEmbed = [];
    for (const doc of fetched) {
        const prev = existing.get(doc.id);
        const contentChanged = !prev || prev.lastMessageId !== doc.lastMessageId || !Array.isArray(prev.embedding);
        if (contentChanged) { toEmbed.push(doc); doc.actionDone = false; }
        else Object.assign(doc, { embedding: prev.embedding, category: prev.category, action: prev.action, actionTitle: prev.actionTitle, due: prev.due, kind: prev.kind, facts: prev.facts, sub: prev.sub, classifiedVersion: prev.classifiedVersion });
        docs.push(doc);
    }
    for (const r of stale) {
        if (!needFetch.includes(r.id)) docs.push({ id: r.id, ...existing.get(r.id) });
    }

    // Marketing (Gmail Promotions/Social with no sign of interest) skips embedding and AI entirely.
    if (toEmbed.length) {
        const mctx = await marketingContext(uid, profile, fetched);
        for (let i = toEmbed.length - 1; i >= 0; i--) {
            if (verdict(toEmbed[i], mctx).drop) {
                asMarketing(toEmbed[i], profile.sectionsVersion);
                toEmbed.splice(i, 1);
            }
        }
    }

    if (toEmbed.length) {
        try {
            const vectors = await embed(toEmbed.map(embedText), 'passage');
            toEmbed.forEach((d, i) => { d.embedding = vectors[i]; });
        } catch (err) {
            console.warn('[Sync] embedding failed:', err.message);
        }
    }

    const needSort = docs.filter((d) => toEmbed.includes(d) || d.classifiedVersion !== profile.sectionsVersion);
    const sorted = await classifyDocs(uid, needSort, profile);
    const sortedById = new Map(sorted.map((d) => [d.id, d]));
    const finalDocs = docs.map((d) => sortedById.get(d.id) || d);

    await store.writeThreadDocs(uid, finalDocs);
    return finalDocs.length;
}

// ---------------------------------------------------------------- attachment text (posters, PDFs)
const enrichJobs = new Set();
const FILE_SCAN_PER_RUN = 30;

// Background: (1) record the attachment list of mail synced before this feature existed,
// (2) read text from attachments, (3) re-index + re-sort the mails whose text changed.
// One run per user at a time; never blocks the caller.
function enrichInBackground(uid, gmail) {
    if (enrichJobs.has(uid)) return;
    enrichJobs.add(uid);
    (async () => {
        const unknown = (await store.listMirror(uid, { inboxOnly: false, fields: ['files', 'sortedBy'] }))
            .filter((d) => d.files === undefined && d.sortedBy !== 'marketing')
            .slice(0, FILE_SCAN_PER_RUN);
        if (unknown.length) {
            const full = await getThreadsFull(gmail, unknown.map((d) => d.id));
            for (const t of full.filter(Boolean)) {
                const inbound = t.messages.filter((m) => !m.labelIds.includes('SENT'));
                await store.patchThreads(uid, [t.id], { files: fileRefs(inbound.length ? inbound : t.messages) });
            }
        }
        const changed = await readAttachments(uid, gmail, { max: 15 });
        if (!changed.length) return;
        const profile = await store.getProfile(uid);
        const docs = [...(await store.getThreadDocs(uid, changed)).entries()].map(([id, d]) => ({ id, ...d }));
        const vectors = await embed(docs.map(embedText), 'passage').catch(() => []);
        docs.forEach((d, i) => { if (vectors[i]) d.embedding = vectors[i]; });
        const sorted = profile.sections ? await classifyDocs(uid, docs, profile) : docs;
        await store.writeThreadDocs(uid, sorted);
        console.log(`[Extract] ${uid.slice(0, 6)}: read attachments of ${changed.length} mail(s)`);
    })().catch(async (err) => {
        if (isAuthError(err)) await forgetConnection(uid).catch(() => {});
        console.warn('[Extract]', err.message);
    }).finally(() => enrichJobs.delete(uid));
}

// Syncs the newest `max` inbox threads and marks mirror docs that left the inbox.
async function syncInbox(uid, gmail, { max = 50 } = {}) {
    if (running.has(uid)) return running.get(uid);
    const job = (async () => {
        const refs = await listThreadIds(gmail, { folder: 'inbox', max });
        const processed = await syncThreads(uid, gmail, refs);

        // Threads archived/deleted elsewhere (e.g. Gmail app) within the synced window.
        if (refs.length) {
            const ids = new Set(refs.map((r) => r.id));
            const docs = await store.getThreadDocs(uid, refs.map((r) => r.id));
            const oldest = Math.min(...[...docs.values()].map((d) => d.date || Infinity));
            const mirror = await store.listMirror(uid, { fields: ['date', 'inInbox'] });
            const gone = mirror.filter((d) => !ids.has(d.id) && d.date >= oldest).map((d) => d.id);
            if (gone.length) await store.patchThreads(uid, gone, { inInbox: false });
        }
        enrichInBackground(uid, gmail);
        return processed;
    })().finally(() => running.delete(uid));
    running.set(uid, job);
    return job;
}

// Re-sorts every mirror doc after the user edits their sections (no Gmail calls).
// Re-discovers each section's sub-sections from its own mail (one AI call per section),
// then files every mail into its nearest sub-section. Run after a full re-sort.
async function refreshSubsections(uid) {
    const profile = await store.getProfile(uid);
    if (!profile.sections) return {};
    const docs = await store.listMirror(uid, { inboxOnly: false, fields: ['embedding', 'category', 'from', 'subject'] });
    const subsections = {};
    const filed = new Map(); // mail id -> sub id (AI)
    // Sections run in parallel: their AI calls spread over the model pool (one in flight per model).
    const all = [...profile.sections, { id: 'other', name: 'Other', description: 'Mail that fits no section.' }];
    await Promise.all(all.map(async (section) => {
        const mine = docs.filter((d) => d.category === section.id);
        try {
            const subs = await discoverSubsections(section, mine);
            if (!subs.length) return;
            subsections[section.id] = subs;
            for (const [id, sub] of await fileIntoSubsections(section, subs, mine)) filed.set(id, sub);
        } catch (err) {
            console.warn(`[Subsections] ${section.id}:`, err.message);
        }
    }));
    await store.updateProfile(uid, { subsections });
    const patches = new Map(); // sub id -> mail ids
    for (const d of docs) {
        const sub = filed.get(d.id) || assignSubsection(d.embedding, subsections[d.category]) || null;
        if (!patches.has(sub)) patches.set(sub, []);
        patches.get(sub).push(d.id);
    }
    for (const [sub, ids] of patches) await store.patchThreads(uid, ids, { sub });
    return subsections;
}

async function reclassifyAll(uid, onProgress = () => {}) {
    const profile = await store.getProfile(uid);
    const docs = (await store.listMirror(uid, { inboxOnly: false }))
        .filter((d) => d.classifiedVersion !== profile.sectionsVersion);
    // Chunks big enough to keep every AI worker busy (several batches each), small enough
    // that sections fill in on screen as we go and a restart loses little work.
    const CHUNK = 60 * Math.max(1, SORT_MODELS.length);
    for (let i = 0; i < docs.length; i += CHUNK) {
        const sorted = await classifyDocs(uid, docs.slice(i, i + CHUNK), profile);
        await store.writeThreadDocs(uid, sorted);
        await onProgress(Math.min(i + CHUNK, docs.length), docs.length);
    }
    return docs.length;
}

module.exports = { syncThreads, syncInbox, reclassifyAll, mirrorDoc, refreshSubsections, refreshSentTo, enrichInBackground };
