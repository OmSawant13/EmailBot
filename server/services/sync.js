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
const { setTask, endTask } = require('./activity');
const { discoverSubsections, assignSubsection, fileIntoSubsections } = require('./sections');
const { embed, SORT_MODELS, aiAvailable } = require('../config/ai');
const { parseDue, checkDue } = require('./dates');
const { rateImportance, applyRules } = require('./importance');
const { extractOtp, serviceOf, isOtpMail } = require('./otp');
const store = require('./store');
const { rawSignals, trustContext, assess } = require('./scam');
const { resolveTasks, resolveRecent, myReplyOf } = require('./resolver');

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

const countRecipients = (m) => (`${m?.to || ''},${m?.cc || ''}`.match(/@/g) || []).length;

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
        // Scam-shield evidence (sender check, lookalike names, hidden link targets).
        sec: rawSignals(summary.messages || []),
        // You wrote the last message: a "reply" task here is already handled.
        lastFromMe: Boolean(summary.messages?.length && summary.messages[summary.messages.length - 1].labelIds.includes('SENT')),
        // ...and what that reply said, so EmailBot can tell if it finished the task (e.g. sent the signed form).
        myReply: myReplyOf(summary.messages || []),
        // How many people the latest mail went to (a mail to a whole list isn't waiting on you personally).
        recipients: countRecipients(last),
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

// Scam shield: technical evidence + the AI's opinion -> doc.risk. A likely scam never becomes a task.
async function applyRisk(uid, docs, profile) {
    if (!docs.length) return docs;
    const [mirror, rec] = await Promise.all([
        store.listMirror(uid, { inboxOnly: false, fields: ['from', 'sec', 'riskDismissed'] }),
        store.getGmailRecord(uid).catch(() => null),
    ]);
    const ctx = trustContext(mirror, { sentTo: profile.sentTo || [], ownEmail: rec?.email || '' });
    const dismissed = new Set(mirror.filter((m) => m.riskDismissed).map((m) => m.id));
    for (const d of docs) {
        if (!d) continue;
        d.risk = dismissed.has(d.id) ? null : assess(d, ctx); // dismissed = the user said it's safe
        // A likely scam is never a to-do ("pay ₹399 to start your internship"). The task is kept aside
        // so "It's safe" can bring it back.
        const hold = d.risk?.level === 'danger' || (d.risk && d.scamAi);
        if (d.action && hold) {
            d.heldAction = { action: d.action, actionTitle: d.actionTitle, due: d.due };
            Object.assign(d, { action: false, actionTitle: null, due: null });
        } else if (!hold && d.heldAction) { // no longer looks like a scam: its task comes back
            Object.assign(d, d.heldAction, { heldAction: null });
        }
    }
    return docs;
}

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
    const out = docs.map((d) => (marketing.has(d.id) ? asMarketing({ ...d }, profile.sectionsVersion) : byId.get(d.id)));
    await rateInto(out, profile);
    // One-time codes: filed in Noise, but the code is kept so the app can show it while fresh.
    for (const d of out) {
        if (!d) continue;
        const otp = isOtpMail(d) && !isPerson(d) ? extractOtp(d) : null;
        d.otp = otp ? { code: otp.code, service: serviceOf(d.from, d.subject) } : null;
    }
    return applyRisk(uid, out, profile);
}

// ---------------------------------------------------------------- importance ("does this matter to you?")
const IMPORTANCE_WINDOW = 14 * 24 * 60 * 60 * 1000; // older mail is history; no need to judge it
// windowMs: only mail newer than this is rated (Infinity for the one-off archive fill).
async function rateInto(docs, profile, windowMs = IMPORTANCE_WINDOW) {
    const now = Date.now();
    // Noise gets the check too: a real result or bank mail that only LOOKED like marketing must not be
    // lost. One-time codes are the exception (they have their own card and never count as "important").
    for (const d of docs) if (d && d.category === 'noise' && isOtpMail(d) && !d.importance) Object.assign(d, { importance: 'low', gist: null });
    const unrated = docs.filter((d) => d && !d.importance && now - d.date < windowMs);
    const todo = applyRules(unrated, profile.importanceRules); // your own "important / not important" first
    if (!todo.length) return docs;
    const rated = await rateImportance(todo, { persona: profile.persona }).catch(() => new Map());
    for (const d of todo) if (rated.has(d.id)) Object.assign(d, rated.get(d.id));
    return docs;
}

// Mail whose sub-section belongs to another section (moved, or sections changed): give it one from
// its own section, so every mail is counted under exactly one chip. Local only, no AI.
async function repairSubs(uid, profile) {
    const docs = await store.listMirror(uid, { inboxOnly: false, fields: ['category', 'sub', 'embedding'] });
    let fixed = 0;
    for (const d of docs) {
        const subs = profile.subsections?.[d.category];
        if (!d.sub || subs?.some((x) => x.id === d.sub)) continue;
        await store.patchThreads(uid, [d.id], { sub: assignSubsection(d.embedding, subs) || null });
        fixed++;
    }
    if (fixed) console.log(`[Subsections] ${uid.slice(0, 6)}…: fixed ${fixed} mail(s) with a sub-section from another section`);
    return fixed;
}

// The Important archive (sidebar) covers all mail, not just the last 14 days: older mail gets the same
// check in the background, newest first, a batch per run (only when the AI has room). Noise is skipped
// here: misfiled news matters when it's fresh, and that's covered by the 14-day check.
const ARCHIVE_PER_RUN = 100;
async function rateOlder(uid, profile) {
    if (!aiAvailable()) return 0;
    const now = Date.now();
    const ids = (await store.listMirror(uid, { inboxOnly: false, fields: ['date', 'category', 'importance'] }))
        .filter((d) => !d.importance && d.category && d.category !== 'noise' && now - d.date >= IMPORTANCE_WINDOW)
        .sort((a, b) => b.date - a.date).slice(0, ARCHIVE_PER_RUN).map((d) => d.id);
    if (!ids.length) return 0;
    const docs = [...(await store.getThreadDocs(uid, ids)).entries()].map(([id, d]) => ({ id, ...d }));
    await rateInto(docs, profile, Infinity);
    const done = docs.filter((d) => d.importance);
    for (const d of done) await store.patchThreads(uid, [d.id], { importance: d.importance, gist: d.gist || null, importanceBy: d.importanceBy || null });
    if (done.length) console.log(`[Importance] ${uid.slice(0, 6)}…: archive +${done.length} older mail(s) rated`);
    return done.length;
}

// One-time: Noise used to be marked "low" without a look. Clear that (recent mail only, not codes,
// not the user's own rules) so the importance check reads it like everything else.
const NOISE_CHECK_VERSION = 1;
async function recheckNoise(uid) {
    const now = Date.now();
    const ids = (await store.listMirror(uid, { inboxOnly: false, fields: ['date', 'category', 'importance', 'importanceBy', 'subject'] }))
        .filter((d) => d.category === 'noise' && d.importance === 'low' && d.importanceBy !== 'you' && !isOtpMail(d) && now - d.date < IMPORTANCE_WINDOW)
        .map((d) => d.id);
    for (const id of ids) await store.patchThreads(uid, [id], { importance: null });
    await store.updateProfile(uid, { noiseCheck: NOISE_CHECK_VERSION });
    return ids.length;
}

// Background: recent mail that has no importance yet (filed by sender, AI was busy, or older data).
const RATE_PER_RUN = 100;
async function rateRecent(uid, profile) {
    const now = Date.now();
    const ids = (await store.listMirror(uid, { inboxOnly: false, fields: ['date', 'category', 'importance'] }))
        .filter((d) => !d.importance && d.category && now - d.date < IMPORTANCE_WINDOW)
        .sort((a, b) => b.date - a.date).slice(0, RATE_PER_RUN).map((d) => d.id);
    if (!ids.length || !aiAvailable()) return 0;
    const docs = [...(await store.getThreadDocs(uid, ids)).entries()].map(([id, d]) => ({ id, ...d }));
    await rateInto(docs, profile);
    const done = docs.filter((d) => d.importance);
    for (const d of done) await store.patchThreads(uid, [d.id], { importance: d.importance, gist: d.gist || null, importanceBy: d.importanceBy || null });
    if (done.length) console.log(`[Importance] ${uid.slice(0, 6)}…: rated ${done.length} recent mail(s), ${done.filter((d) => d.importance === 'high').length} important`);
    return done.length;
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
        if (contentChanged) { toEmbed.push(doc); Object.assign(doc, { actionDone: false, autoDone: null, importance: null, gist: null, importantAck: null }); }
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

    // You already replied in this conversation: its "reply" task is done.
    for (const d of finalDocs) {
        if (d.lastFromMe && d.action && d.kind === 'reply' && !d.actionDone && !existing.get(d.id)?.autoUndone) {
            Object.assign(d, { actionDone: true, actionDoneAt: Date.now(), autoDone: { how: 'done', why: 'You replied', at: Date.now() } });
        }
    }

    await store.writeThreadDocs(uid, finalDocs);

    // New mail may finish or replace older tasks ("payment received", "rescheduled"). In the background.
    const recentNew = toEmbed.filter((d) => Date.now() - d.date < 45 * 24 * 60 * 60 * 1000);
    if (profile.sections && recentNew.length) {
        resolveTasks(uid, recentNew.map((d) => sortedById.get(d.id) || d)).catch((err) => console.warn('[Resolver]', err.message));
    }
    return finalDocs.length;
}

// ---------------------------------------------------------------- mails sorted while the AI was busy
// They were filed by keywords / similar mail, without dates or the right kind. Once the AI has room,
// read them properly (newest first, a batch per run). Until then, at least read their dates.
const REREAD_PER_RUN = 24;
async function reReadGuessed(uid, profile) {
    if (!profile.sections) return 0;
    const guessed = (await store.listMirror(uid, { inboxOnly: false, fields: ['sortedBy', 'date', 'subject', 'snippet', 'action', 'due', 'facts'] }))
        .filter((d) => d.sortedBy === 'keywords' || d.sortedBy === 'neighbours')
        .sort((a, b) => b.date - a.date);
    if (!guessed.length) return 0;
    if (!aiAvailable()) {
        const undated = guessed.filter((d) => d.action && !d.due);
        const texts = await store.getThreadDocs(uid, undated.map((d) => d.id)); // text only for these
        const patches = undated.map((d) => ({ d, when: parseDue(`${d.subject} ${texts.get(d.id)?.text || d.snippet || ''}`, d.date) })).filter((x) => x.when);
        for (const { d, when } of patches) await store.patchThreads(uid, [d.id], { due: when.due, ...(when.time ? { facts: { ...(d.facts || {}), time: when.time } } : {}) });
        return 0;
    }
    setTask(uid, 'reread', 'Reading mails the AI skipped');
    try {
        const docs = [...(await store.getThreadDocs(uid, guessed.slice(0, REREAD_PER_RUN).map((d) => d.id))).entries()].map(([id, d]) => ({ id, ...d }));
        const sorted = await classifyDocs(uid, docs, profile);
        await store.writeThreadDocs(uid, sorted);
        const fixed = sorted.filter((d) => d.sortedBy === 'ai').length;
        if (fixed) {
            console.log(`[Re-read] ${uid.slice(0, 6)}…: ${fixed} mail(s) read by the AI`);
            await resolveTasks(uid, sorted.filter((d) => d.sortedBy === 'ai')).catch(() => {});
        }
        return fixed;
    } finally {
        endTask(uid, 'reread');
    }
}

// One-time repair for mail sorted before due dates were checked: an old mail saying "today" was given
// the day it was sorted. Re-anchors relative dates to each mail's sent date (no AI needed).
const DUE_CHECK_VERSION = 1;
async function repairDueDates(uid) {
    const docs = (await store.listMirror(uid, { inboxOnly: false, fields: ['due', 'date', 'subject', 'text', 'snippet', 'sortedBy'] }))
        .filter((d) => d.due && d.sortedBy === 'ai');
    let fixed = 0;
    for (const d of docs) {
        const due = checkDue(d.due, `${d.subject || ''} ${d.text || d.snippet || ''}`, d.date);
        if (due === d.due) continue;
        await store.patchThreads(uid, [d.id], { due });
        fixed++;
    }
    await store.updateProfile(uid, { dueCheck: DUE_CHECK_VERSION });
    if (fixed) console.log(`[Dates] ${uid.slice(0, 6)}…: re-anchored ${fixed} due date(s) to the day the mail was sent`);
    return fixed;
}

// One-time: scam flags made before the AI named the kind of trick. Re-read those mails (few), then
// re-check every flagged mail with the current rules. Waits until the AI is available.
const SCAM_CHECK_VERSION = 1;
async function recheckScams(uid, profile) {
    if (!profile.sections || !aiAvailable()) return false;
    const mirror = await store.listMirror(uid, { inboxOnly: false, fields: ['scamAi', 'scamType', 'risk', 'heldAction'] });
    const reread = mirror.filter((d) => d.scamAi && !d.scamType).map((d) => d.id).slice(0, 40);
    if (reread.length) {
        const docs = [...(await store.getThreadDocs(uid, reread)).entries()].map(([id, d]) => ({ id, ...d }));
        await store.writeThreadDocs(uid, await classifyDocs(uid, docs, profile));
    }
    const recheck = mirror.filter((d) => (d.risk || d.heldAction) && !reread.includes(d.id)).map((d) => d.id);
    if (recheck.length) {
        const docs = [...(await store.getThreadDocs(uid, recheck)).entries()].map(([id, d]) => ({ id, ...d }));
        await store.writeThreadDocs(uid, await applyRisk(uid, docs, profile));
    }
    await store.updateProfile(uid, { scamCheck: SCAM_CHECK_VERSION });
    console.log(`[Scam] ${uid.slice(0, 6)}…: re-read ${reread.length}, re-checked ${recheck.length}`);
    return true;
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
    setTask(uid, 'extract', 'Reading attachments');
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
        const profile = await store.getProfile(uid);
        if ((profile.dueCheck || 0) < DUE_CHECK_VERSION) await repairDueDates(uid).catch((err) => console.warn('[Dates]', err.message));
        await repairSubs(uid, profile).catch((err) => console.warn('[Subsections]', err.message));
        if ((profile.noiseCheck || 0) < NOISE_CHECK_VERSION) await recheckNoise(uid).catch((err) => console.warn('[Importance]', err.message));
        await rateRecent(uid, profile).catch((err) => console.warn('[Importance]', err.message));
        await rateOlder(uid, profile).catch((err) => console.warn('[Importance]', err.message));
        if ((profile.scamCheck || 0) < SCAM_CHECK_VERSION) await recheckScams(uid, profile).catch((err) => console.warn('[Scam]', err.message));
        await reReadGuessed(uid, profile).catch((err) => console.warn('[Re-read]', err.message));
        // Daily catch-up: close tasks that later mail already finished or replaced.
        if (profile.sections && profile.setup?.state === 'done' && (!profile.resolvedAt || Date.now() - profile.resolvedAt > 24 * 60 * 60 * 1000)) {
            await store.updateProfile(uid, { resolvedAt: Date.now() });
            setTask(uid, 'resolve', 'Checking which tasks are already done');
            await resolveRecent(uid, gmail).catch((err) => console.warn('[Resolver]', err.message)).finally(() => endTask(uid, 'resolve'));
        }
        if (!changed.length) return;
        const docs = [...(await store.getThreadDocs(uid, changed)).entries()].map(([id, d]) => ({ id, ...d }));
        const vectors = await embed(docs.map(embedText), 'passage').catch(() => []);
        docs.forEach((d, i) => { if (vectors[i]) d.embedding = vectors[i]; });
        const sorted = profile.sections ? await classifyDocs(uid, docs, profile) : docs;
        await store.writeThreadDocs(uid, sorted);
        console.log(`[Extract] ${uid.slice(0, 6)}: read attachments of ${changed.length} mail(s)`);
    })().catch(async (err) => {
        if (isAuthError(err)) await forgetConnection(uid).catch(() => {});
        console.warn('[Extract]', err.message);
    }).finally(() => { enrichJobs.delete(uid); endTask(uid, 'extract'); });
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
        await store.updateProfile(uid, { lastSyncAt: Date.now() });
        enrichInBackground(uid, gmail);
        return processed;
    })().finally(() => running.delete(uid));
    running.set(uid, job);
    return job;
}

// Re-sorts every mirror doc after the user edits their sections (no Gmail calls).
// Re-sorts specific mails now (e.g. a sender the user chose to always show).
async function resortMails(uid, ids) {
    const profile = await store.getProfile(uid);
    if (!profile.sections || !ids.length) return 0;
    const docs = [...(await store.getThreadDocs(uid, ids)).entries()].map(([id, d]) => ({ id, ...d }));
    const sorted = await classifyDocs(uid, docs, profile);
    await store.writeThreadDocs(uid, sorted);
    return sorted.length;
}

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

module.exports = { rateOlder, repairSubs, recheckNoise, rateRecent, recheckScams, repairDueDates, reReadGuessed, applyRisk, syncThreads, syncInbox, reclassifyAll, mirrorDoc, refreshSubsections, refreshSentTo, enrichInBackground, resortMails };
