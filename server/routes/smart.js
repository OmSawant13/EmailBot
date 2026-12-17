// Smart features on top of Gmail.
//   GET  /api/profile                       sections, setup state, AI status
//   POST /api/setup/discover                sync recent mail + propose sections (runs in background; poll /api/profile)
//   PUT  /api/sections { sections }         save the user's sections (re-sorts mirrored mail)
//   GET  /api/overview                      Today cards + unread counts per section
//   GET  /api/sections/:id/threads?offset=&sub=  mails in one section (optionally one sub-section)
//   POST /api/sections/suggest              propose sections again from the mail already synced
//   POST /api/threads/:id/section           move a mail to another section (learns from it)
//   POST /api/threads/:id/done { done }     hide / restore a Today action card
//   GET  /api/live?token=                   live new-mail events (SSE)
//   POST /api/sync                          pull new mail into the mirror
//   POST /api/ask { question }              RAG: answer from your mail, with sources
//   GET  /api/search?q=                     instant search over the local copy (words + meaning)
//   GET  /api/semantic?q=                   RAG: meaning-based search
const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { requireGmail, gmailError } = require('../middleware/gmail');
const store = require('../services/store');
const { syncInbox, syncThreads, reclassifyAll, refreshSubsections, refreshSentTo } = require('../services/sync');
const { listThreadIds } = require('../services/gmail');
const { getGmail, forgetConnection } = require('../services/gmailAccount');
const { isAuthError } = require('../services/gmail');
const { subscribe } = require('../services/live');
const { admin } = require('../config/firebase');
const { discoverSections, sanitizeSections } = require('../services/sections');
const { ask, retrieve } = require('../services/rag');
const { searchLocal } = require('../services/search');
const { aiStatus } = require('../config/ai');
const { getOverview, listSectionThreads } = require('../services/overview');

const router = express.Router();
const auth = [verifyFirebaseToken];
const withGmail = [verifyFirebaseToken, requireGmail];

const SETUP_SYNC_THREADS = 300; // read at setup, so sections appear in about a minute
const MIRROR_TARGET = 1500; // then grown to this in the background
const BACKFILL_EVERY = 6 * 60 * 60 * 1000;

// Background re-sort after sections change. Also resumed from /profile if the server
// restarted mid-sort (otherwise the user would be stuck on "sorting" forever).
const sortJobs = new Set();
const sortAgain = new Set(); // sections changed again while a sort was running
function startSort(uid) {
    if (sortJobs.has(uid)) { sortAgain.add(uid); return; }
    sortJobs.add(uid);
    const progress = (done, total) => store.updateProfile(uid, { setup: { state: 'sorting', done, total } });
    (async () => {
        let lastError = null;
        do {
            sortAgain.delete(uid);
            // Retry a failed sort (e.g. AI or Firestore hiccup) instead of calling it done.
            // Finished chunks are saved, so each retry only redoes what's left.
            lastError = null;
            for (const wait of [0, 20000, 60000]) {
                if (wait) await new Promise((r) => setTimeout(r, wait));
                try {
                    await reclassifyAll(uid, progress);
                    // Then split each section into sub-sections (e.g. Exams, Assignments).
                    await refreshSubsections(uid).catch((err) => console.warn('[Subsections]', err.message));
                    lastError = null;
                    break;
                } catch (err) {
                    lastError = err;
                    console.error('[Sections] reclassify failed:', err.message);
                }
            }
        } while (sortAgain.has(uid));
        // Still failing: stay in "sorting" and let /profile try again in 5 minutes.
        await store.updateProfile(uid, { setup: lastError
            ? { state: 'sorting', retryAt: Date.now() + 5 * 60 * 1000 }
            : { state: 'done', retryAt: null } }).catch(() => {});
    })().finally(() => sortJobs.delete(uid));
}

// Background fill: grows the local copy to the newest MIRROR_TARGET inbox conversations
// (marketing is filtered without AI as they come in), and builds sub-sections if missing.
// Runs at most once per account per BACKFILL_EVERY.
const healJobs = new Set();
const healed = new Set();
async function healIfNeeded(uid, profile) {
    if (healJobs.has(uid) || healed.has(uid) || sortJobs.has(uid) || setupJobs.has(uid)) return;
    if (!profile.sections || profile.setup?.state !== 'done') return;
    const docs = await store.listMirror(uid, { fields: ['id'] });
    const recent = profile.backfillAt && Date.now() - profile.backfillAt < BACKFILL_EVERY;
    const tooFew = docs.length < MIRROR_TARGET * 0.9 && !recent;
    const noSubs = !Object.keys(profile.subsections || {}).length && docs.length >= 30;
    if (!tooFew && !noSubs) { healed.add(uid); return; }
    healJobs.add(uid);
    (async () => {
        let added = 0;
        if (tooFew) {
            const gmail = await getGmail(uid);
            await refreshSentTo(uid, gmail);
            const refs = await listThreadIds(gmail, { folder: 'inbox', max: MIRROR_TARGET });
            for (let i = 0; i < refs.length; i += 25) added += await syncThreads(uid, gmail, refs.slice(i, i + 25));
            await store.updateProfile(uid, { backfillAt: Date.now() });
            console.log(`[Backfill] ${uid.slice(0, 6)}: ${refs.length} inbox threads checked, ${added} new/updated`);
        }
        if (noSubs || added > 100) await refreshSubsections(uid);
        healed.add(uid);
    })().catch(async (err) => {
        if (isAuthError(err)) await forgetConnection(uid).catch(() => {}); // the page will ask to reconnect
        console.warn('[Backfill]', err.message);
    }).finally(() => healJobs.delete(uid));
}

router.get('/profile', auth, async (req, res) => {
    try {
        const p = await store.getProfile(req.uid);
        if (p.setup?.state === 'sorting' && !sortJobs.has(req.uid) && !(p.setup.retryAt > Date.now())) startSort(req.uid);
        healIfNeeded(req.uid, p).catch(() => {});
        // Sub-section centroids stay on the server; the client only needs names.
        const subsections = Object.fromEntries(Object.entries(p.subsections || {})
            .map(([sec, subs]) => [sec, subs.map(({ id, name, description }) => ({ id, name, description }))]));
        res.json({ sections: p.sections, subsections, persona: p.persona, setup: p.setup, ai: aiStatus() });
    } catch (err) {
        console.error('[Profile]', err.message);
        res.status(500).json({ error: 'Could not load your profile.' });
    }
});

const setupJobs = new Set();

router.post('/setup/discover', withGmail, async (req, res) => {
    const { uid, gmail } = req;
    if (setupJobs.has(uid)) return res.json({ started: false, running: true });
    setupJobs.add(uid);
    res.json({ started: true });

    try {
        await store.updateProfile(uid, { setup: { state: 'syncing', done: 0, total: 0, error: null } });
        await refreshSentTo(uid, gmail); // who they write to: the marketing filter keeps those senders
        const refs = await listThreadIds(gmail, { folder: 'inbox', max: SETUP_SYNC_THREADS });
        await store.updateProfile(uid, { setup: { state: 'syncing', done: 0, total: refs.length } });
        const CHUNK = 20;
        for (let i = 0; i < refs.length; i += CHUNK) {
            await syncThreads(uid, gmail, refs.slice(i, i + CHUNK));
            await store.updateProfile(uid, { setup: { state: 'syncing', done: Math.min(i + CHUNK, refs.length), total: refs.length } });
        }
        await store.updateProfile(uid, { setup: { state: 'discovering' } });
        const docs = await store.listMirror(uid, { fields: ['embedding', 'from', 'subject', 'snippet', 'labelIds', 'bulk'] });
        const { sections, persona, source } = await discoverSections(docs);
        await store.updateProfile(uid, { setup: { state: 'proposed', proposal: sections, persona, source } });
    } catch (err) {
        console.error('[Setup]', err.message);
        const quota = /quota|rate limit/i.test(err.message);
            const message = quota ? 'Gmail is limiting how fast we can read right now. Wait a minute and press Try again. Mails already read are kept.' : err.message.slice(0, 200);
            await store.updateProfile(uid, { setup: { state: 'error', error: message } }).catch(() => {});
    } finally {
        setupJobs.delete(uid);
    }
});

// Propose sections again from mail already synced (no Gmail calls). Used by "Suggest again".
router.post('/sections/suggest', auth, async (req, res) => {
    try {
        const docs = await store.listMirror(req.uid, { fields: ['embedding', 'from', 'subject', 'snippet', 'labelIds', 'bulk'] });
        const { sections, persona, source } = await discoverSections(docs);
        res.json({ sections, persona, source });
    } catch (err) {
        console.error('[Suggest]', err.message);
        res.status(500).json({ error: 'Could not suggest sections right now.' });
    }
});

router.put('/sections', auth, async (req, res) => {
    const sections = sanitizeSections(req.body?.sections);
    if (!sections) return res.status(400).json({ error: 'Add at least one section.' });
    try {
        const p = await store.getProfile(req.uid);
        const version = (p.sectionsVersion || 0) + 1;
        await store.updateProfile(req.uid, {
            sections, sectionsVersion: version, persona: req.body.persona ?? p.persona ?? null,
            setup: { state: 'sorting' },
        });
        res.json({ sections });
        startSort(req.uid);
    } catch (err) {
        console.error('[Sections]', err.message);
        res.status(500).json({ error: 'Could not save sections.' });
    }
});

router.get('/overview', auth, async (req, res) => {
    try {
        res.json(await getOverview(req.uid));
    } catch (err) {
        console.error('[Overview]', err.message);
        res.status(500).json({ error: 'Could not load Today.' });
    }
});

router.get('/sections/:id/threads', auth, async (req, res) => {
    try {
        const sub = typeof req.query.sub === 'string' && /^[a-z0-9-]{1,40}$/.test(req.query.sub) ? req.query.sub : null;
        res.json(await listSectionThreads(req.uid, req.params.id, Math.max(0, Number(req.query.offset) || 0), 50, sub));
    } catch (err) {
        console.error('[Section list]', err.message);
        res.status(500).json({ error: 'Could not load this section.' });
    }
});

router.post('/threads/:id/section', auth, async (req, res) => {
    const { sectionId, rememberSender } = req.body || {};
    try {
        const p = await store.getProfile(req.uid);
        const valid = new Set([...(p.sections || []).map((s) => s.id), 'noise', 'other']);
        if (!valid.has(sectionId)) return res.status(400).json({ error: 'Unknown section' });
        const doc = (await store.getThreadDocs(req.uid, [req.params.id])).get(req.params.id);
        if (!doc) return res.status(404).json({ error: 'Mail not synced yet' });

        await store.patchThreads(req.uid, [req.params.id], { category: sectionId, sortedBy: 'user' });
        if (Array.isArray(doc.embedding)) {
            await store.addCorrection(req.uid, req.params.id, {
                embedding: doc.embedding, sectionId, from: doc.from?.email || '', subject: doc.subject || '',
            });
        }
        if (rememberSender && doc.from?.email) await store.setSenderRule(req.uid, doc.from.email, sectionId);
        res.json({ success: true });
    } catch (err) {
        console.error('[Move]', err.message);
        res.status(500).json({ error: 'Could not move this mail.' });
    }
});

// Today card handled: hide it (comes back if the conversation gets a new message).
router.post('/threads/:id/done', auth, async (req, res) => {
    if (!/^[a-zA-Z0-9_-]+$/.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    try {
        await store.patchThreads(req.uid, [req.params.id], { actionDone: req.body?.done !== false });
        res.json({ success: true });
    } catch (err) {
        console.error('[Done]', err.message);
        res.status(500).json({ error: 'Could not update this card.' });
    }
});

// Live updates (Server-Sent Events). EventSource can't send headers, so the Firebase ID token
// comes in the query string; the browser reconnects with a fresh one when it expires.
router.get('/live', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    let uid;
    try {
        uid = (await admin.auth().verifyIdToken(token)).uid;
    } catch {
        return res.status(401).json({ error: 'Invalid or expired session.' });
    }
    if (!(await store.getGmailRecord(uid).catch(() => null))) return res.status(409).json({ code: 'GMAIL_NOT_CONNECTED' });
    subscribe(uid, req, res);
});

router.post('/sync', withGmail, async (req, res) => {
    try {
        const processed = await syncInbox(req.uid, req.gmail, { max: 50 });
        res.json({ processed });
    } catch (err) {
        gmailError(req, res, err, 'Could not sync your mail.');
    }
});

router.post('/ask', auth, async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 500) : '';
    if (!question) return res.status(400).json({ error: 'Ask a question.' });
    try {
        res.json(await ask(req.uid, question));
    } catch (err) {
        console.error('[Ask]', err.message);
        const unavailable = /unavailable|GROQ|401|403/i.test(err.message);
        res.status(unavailable ? 503 : 500).json({ error: unavailable ? 'AI is not available right now.' : 'Could not answer that.' });
    }
});

// Instant search over the local copy (words + meaning). gmailOnly=true means "use Gmail search".
router.get('/search', auth, async (req, res) => {
    try {
        res.json(await searchLocal(req.uid, typeof req.query.q === 'string' ? req.query.q : ''));
    } catch (err) {
        console.error('[Search]', err.message);
        res.status(500).json({ error: 'Search failed.' });
    }
});

router.get('/semantic', auth, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 300) : '';
    if (!q) return res.json({ threads: [] });
    try {
        const hits = await retrieve(req.uid, q, { limit: 25, minScore: 0.8 });
        res.json({ threads: hits.map(({ doc }) => { const { text, embedding, ...rest } = doc; return rest; }) }); // eslint-disable-line no-unused-vars
    } catch (err) {
        console.error('[Semantic]', err.message);
        res.status(500).json({ error: 'Smart search failed.' });
    }
});

// On server start: finish any sort that a restart interrupted.
router.resumeSorting = async () => {
    const uids = await store.usersInState('sorting');
    for (const uid of uids) startSort(uid);
    if (uids.length) console.log(`[Sections] resumed sorting for ${uids.length} user(s)`);
};

module.exports = router;
