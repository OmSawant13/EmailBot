// Power features on top of the smart inbox.
//   GET    /api/status                       sync state + what's running in the background
//   GET    /api/rules · DELETE /api/rules    the user's sender rules (always put X in Y / keep / hide)
//   POST   /api/sections/:id/bulk            { action: read|archive } for a whole section
//   POST   /api/threads/:id/snooze           { until: ms | null }      GET /api/snoozed
//   GET    /api/waiting · POST /api/waiting/:id/dismiss   "waiting on reply"
//   POST   /api/schedule { fields, sendAt }  GET /api/scheduled · DELETE /api/scheduled/:draftId
//   POST   /api/threads/:id/unsubscribe      one-click unsubscribe (List-Unsubscribe)
//   DELETE /api/data                         delete everything stored for this user + disconnect
const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { requireGmail, gmailError } = require('../middleware/gmail');
const store = require('../services/store');
const gm = require('../services/gmail');
const { forgetConnection } = require('../services/gmailAccount');
const { listTasks } = require('../services/activity');
const { listPastTasks } = require('../services/overview');
const { refreshWaiting } = require('../services/waiting');
const { unsubscribe } = require('../services/unsubscribe');
const { setImportanceRule, removeImportanceRule } = require('../services/importance');

const router = express.Router();
const auth = [verifyFirebaseToken];
const withGmail = [verifyFirebaseToken, requireGmail];
const ID = /^[a-zA-Z0-9_-]{1,64}$/;
const YEAR = 365 * 24 * 60 * 60 * 1000;

router.get('/status', auth, async (req, res) => {
    try {
        const [p, rec, docs] = await Promise.all([
            store.getProfile(req.uid), store.getGmailRecord(req.uid).catch(() => null),
            store.listMirror(req.uid, { inboxOnly: false, fields: ['id'] }),
        ]);
        res.json({ gmail: rec?.email || null, lastSyncAt: p.lastSyncAt || null, mails: docs.length, tasks: listTasks(req.uid) });
    } catch (err) {
        res.status(500).json({ error: 'Could not load status.' });
    }
});

// ---------------------------------------------------------------- rules
// Older tasks (past the 2-3 week window on Today), paged back in time.
router.get('/tasks/past', auth, async (req, res) => {
    try {
        const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
        res.json(await listPastTasks(req.uid, offset, 20));
    } catch (err) {
        console.error('[Power] past tasks:', err.message);
        res.status(500).json({ error: 'Could not load older tasks.' });
    }
});

// Scam shield was wrong about a mail: clear the warning and keep it cleared.
router.post('/threads/:id/safe', auth, async (req, res) => {
    if (!/^[a-zA-Z0-9_-]+$/.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    try {
        const doc = (await store.getThreadDocs(req.uid, [req.params.id])).get(req.params.id);
        await store.patchThreads(req.uid, [req.params.id], {
            risk: null, riskDismissed: true,
            ...(doc?.heldAction ? { ...doc.heldAction, heldAction: null } : {}), // put the task back
        });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Could not update this mail.' });
    }
});

// ---------------------------------------------------------------- reminders
// "Remind me at this exact time": an alert in the app, a desktop notification, and (if asked) an
// email to yourself so it reaches your phone. Missed ones show the next time you open EmailBot.
const crypto = require('crypto');
const cleanReminder = (r) => ({ id: r.id, text: r.text, at: r.at, threadId: r.threadId || null, subject: r.subject || null, email: Boolean(r.email), firedAt: r.firedAt || null, doneAt: r.doneAt || null });

router.get('/reminders', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    res.json({ reminders: p.reminders.filter((r) => !r.doneAt || r.doneAt > weekAgo).map(cleanReminder).sort((a, b) => a.at - b.at) });
});
router.post('/reminders', auth, async (req, res) => {
    const text = String(req.body?.text || '').trim().slice(0, 200);
    const at = Number(req.body?.at);
    if (!text || !Number.isFinite(at) || at < Date.now() - 60 * 1000 || at > Date.now() + 2 * 365 * 24 * 60 * 60 * 1000) {
        return res.status(400).json({ error: 'Give the reminder some text and a time in the future.' });
    }
    const threadId = /^[a-zA-Z0-9_-]{1,40}$/.test(req.body?.threadId || '') ? req.body.threadId : null;
    let subject = null;
    if (threadId) subject = (await store.getThreadDocs(req.uid, [threadId])).get(threadId)?.subject || null;
    const r = { id: crypto.randomBytes(6).toString('hex'), text, at, threadId, subject, email: Boolean(req.body?.email), createdAt: Date.now() };
    const p = await store.getProfile(req.uid);
    if (p.reminders.filter((x) => !x.doneAt).length >= 200) return res.status(400).json({ error: 'Too many open reminders.' });
    await store.updateProfile(req.uid, { reminders: [...p.reminders, r] });
    res.json(cleanReminder(r));
});
// { done: true } | { seen: true } | { at } (snooze: fire again later)
router.patch('/reminders/:id', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    const r = p.reminders.find((x) => x.id === req.params.id);
    if (!r) return res.status(404).json({ error: 'Reminder not found.' });
    if (req.body?.done) r.doneAt = Date.now();
    if (req.body?.done === false) r.doneAt = null;
    const at = Number(req.body?.at);
    if (Number.isFinite(at) && at > Date.now() - 60 * 1000) { r.at = at; r.firedAt = null; r.doneAt = null; }
    if (typeof req.body?.text === 'string' && req.body.text.trim()) r.text = req.body.text.trim().slice(0, 200);
    await store.updateProfile(req.uid, { reminders: p.reminders });
    res.json(cleanReminder(r));
});
router.delete('/reminders/:id', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    await store.updateProfile(req.uid, { reminders: p.reminders.filter((x) => x.id !== req.params.id) });
    res.json({ success: true });
});

// ---------------------------------------------------------------- important ("Got it")
router.post('/threads/:id/seen-important', auth, async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    const undo = req.body?.undo === true;
    await store.patchThreads(req.uid, [req.params.id], { importantAck: undo ? null : Date.now() });
    res.json({ success: true });
});

// ---------------------------------------------------------------- calendar
// Everything with a date in [from, to]: tasks (done or not, past included), reminders, scheduled sends.
router.get('/calendar', auth, async (req, res) => {
    const from = String(req.query.from || ''); const to = String(req.query.to || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return res.status(400).json({ error: 'Bad range' });
    try {
        const [docs, p] = await Promise.all([
            store.listMirror(req.uid, { inboxOnly: false, fields: ['subject', 'from', 'actionTitle', 'action', 'actionDone', 'autoDone', 'due', 'kind', 'facts', 'category', 'risk', 'heldAction'] }),
            store.getProfile(req.uid),
        ]);
        const day = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
        const items = [];
        for (const d of docs) {
            // Dated mail only; never marketing, likely scams or held tasks.
            if (!d.due || d.due < from || d.due > to || d.risk?.level === 'danger' || d.heldAction || d.category === 'noise' || d.kind === 'offer') continue;
            items.push({ type: 'mail', id: d.id, date: d.due, time: d.facts?.time || null, title: d.actionTitle || d.subject, subject: d.subject,
                from: d.from?.name || d.from?.email, kind: d.kind, label: d.facts?.label || null, place: d.facts?.place || null,
                category: d.category, done: Boolean(d.actionDone), task: Boolean(d.action) });
        }
        for (const r of p.reminders) {
            const date = day(r.at);
            if (date < from || date > to) continue;
            items.push({ type: 'reminder', id: r.id, date, at: r.at, title: r.text, threadId: r.threadId, subject: r.subject, done: Boolean(r.doneAt) });
        }
        for (const s of p.scheduled || []) {
            const date = day(s.sendAt);
            if (date < from || date > to) continue;
            items.push({ type: 'send', id: s.draftId, date, at: s.sendAt, title: `Send: ${s.subject || '(no subject)'}`, to: s.to });
        }
        res.json({ items });
    } catch (err) {
        console.error('[Calendar]', err.message);
        res.status(500).json({ error: 'Could not load the calendar.' });
    }
});

router.get('/rules', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    const names = Object.fromEntries((p.sections || []).map((s) => [s.id, s.name]));
    const rules = Object.entries(p.senderRules || {}).map(([email, target]) => ({
        email, target,
        label: target === 'keep' ? 'Never treat as marketing' : target === 'noise' ? 'Always hide (Noise)' : `Always put in ${names[target] || target}`,
    }));
    for (const [email, level] of Object.entries(p.importanceRules || {})) {
        rules.push({ email, target: level, kind: 'importance', label: level === 'high' ? 'Always important' : 'Never important' });
    }
    res.json({ rules });
});
router.delete('/rules', auth, async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase();
    if (!email) return res.status(400).json({ error: 'Which sender?' });
    if (req.body?.kind === 'importance') await removeImportanceRule(req.uid, email);
    else await store.removeSenderRule(req.uid, email);
    res.json({ success: true });
});

// "Not important" / "Always important" for a sender: the user's call beats the AI from now on.
router.post('/importance-rules', auth, async (req, res) => {
    const email = String(req.body?.email || '');
    const level = req.body?.level;
    if (!/^[^@\s]{1,64}@[^@\s]{1,255}$/.test(email) || !['high', 'low'].includes(level)) return res.status(400).json({ error: 'Bad request' });
    try {
        res.json({ updated: await setImportanceRule(req.uid, email, level) });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.delete('/importance-rules', auth, async (req, res) => {
    const email = String(req.body?.email || '');
    if (!email.includes('@')) return res.status(400).json({ error: 'Which sender?' });
    res.json({ updated: await removeImportanceRule(req.uid, email) });
});

// ---------------------------------------------------------------- whole-section actions
const BULK = { read: { patch: { unread: false } }, archive: { patch: { inInbox: false } } };
router.post('/sections/:id/bulk', withGmail, async (req, res) => {
    const action = req.body?.action;
    if (!BULK[action] || !/^[a-z0-9-]{1,40}$/.test(req.params.id)) return res.status(400).json({ error: 'Bad request' });
    try {
        const sub = typeof req.body?.sub === 'string' ? req.body.sub : null;
        const docs = (await store.listMirror(req.uid, { fields: ['category', 'unread', 'sub'] }))
            .filter((d) => d.category === req.params.id && (!sub || d.sub === sub) && (action !== 'read' || d.unread));
        const ids = docs.map((d) => d.id);
        if (ids.length) {
            await gm.applyAction(req.gmail, ids, action);
            await store.patchThreads(req.uid, ids, BULK[action].patch);
        }
        res.json({ count: ids.length });
    } catch (err) {
        gmailError(req, res, err, 'Could not update this section.');
    }
});

// ---------------------------------------------------------------- snooze
router.post('/threads/:id/snooze', withGmail, async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    const until = req.body?.until === null ? null : Number(req.body?.until);
    if (until !== null && (!Number.isFinite(until) || until <= Date.now() || until > Date.now() + YEAR)) {
        return res.status(400).json({ error: 'Pick a time in the future.' });
    }
    try {
        // Out of the inbox (in Gmail too) until it wakes; the scheduler brings it back.
        await gm.applyAction(req.gmail, [req.params.id], until ? 'archive' : 'inbox');
        await store.patchThreads(req.uid, [req.params.id], until ? { snoozeUntil: until, inInbox: false } : { snoozeUntil: null, inInbox: true });
        res.json({ success: true });
    } catch (err) {
        gmailError(req, res, err, 'Could not snooze this mail.');
    }
});
router.get('/snoozed', auth, async (req, res) => {
    const docs = (await store.listMirror(req.uid, {
        inboxOnly: false,
        fields: ['subject', 'snippet', 'date', 'from', 'senders', 'count', 'unread', 'starred', 'labelIds', 'category', 'due', 'kind', 'facts', 'snoozeUntil'],
    })).filter((d) => d.snoozeUntil && d.snoozeUntil > Date.now()).sort((a, b) => a.snoozeUntil - b.snoozeUntil);
    res.json({ threads: docs, total: docs.length });
});

// ---------------------------------------------------------------- waiting on reply
router.get('/waiting', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    const dismissed = new Set(p.waitingDismissed || []);
    res.json({ items: (p.waiting || []).filter((w) => !dismissed.has(w.id)), at: p.waitingAt || null });
    if (!p.waitingAt) { // first time: compute in the background
        const { getGmail } = require('../services/gmailAccount');
        getGmail(req.uid).then((g) => refreshWaiting(req.uid, g)).catch(() => {});
    }
});
router.post('/waiting/:id/dismiss', auth, async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    const p = await store.getProfile(req.uid);
    await store.updateProfile(req.uid, { waitingDismissed: [...new Set([...(p.waitingDismissed || []), req.params.id])].slice(-500) });
    res.json({ success: true });
});

// ---------------------------------------------------------------- scheduled send
router.post('/schedule', withGmail, async (req, res) => {
    const { fields, sendAt } = req.body || {};
    const at = Number(sendAt);
    if (!fields || !(fields.to || fields.cc || fields.bcc)) return res.status(400).json({ error: 'Add a recipient.' });
    if (!Number.isFinite(at) || at <= Date.now() + 30000 || at > Date.now() + YEAR) return res.status(400).json({ error: 'Pick a time in the future.' });
    try {
        const { draftId } = await gm.saveDraft(req.gmail, fields); // visible in Drafts until it goes out
        const p = await store.getProfile(req.uid);
        const item = { draftId, sendAt: at, to: String(fields.to || '').slice(0, 200), subject: String(fields.subject || '').slice(0, 200) };
        await store.updateProfile(req.uid, { scheduled: [...(p.scheduled || []), item] });
        res.json(item);
    } catch (err) {
        gmailError(req, res, err, 'Could not schedule this mail.');
    }
});
router.get('/scheduled', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    res.json({ items: [...(p.scheduled || [])].sort((a, b) => a.sendAt - b.sendAt) });
});
router.delete('/scheduled/:draftId', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    await store.updateProfile(req.uid, { scheduled: (p.scheduled || []).filter((s) => s.draftId !== req.params.draftId) });
    res.json({ success: true, keptAsDraft: true });
});

// ---------------------------------------------------------------- unsubscribe
router.post('/threads/:id/unsubscribe', withGmail, async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    try {
        const t = await gm.getThread(req.gmail, req.params.id);
        const msg = [...t.messages].reverse().find((m) => m.listUnsubscribe && !m.labelIds.includes('SENT'));
        if (!msg) return res.status(404).json({ error: 'This sender doesn’t offer unsubscribe.' });
        const result = await unsubscribe(req.gmail, msg);
        if (result.done || result.open) await store.setSenderRule(req.uid, msg.from.email.toLowerCase(), 'noise');
        res.json(result);
    } catch (err) {
        gmailError(req, res, err, 'Could not unsubscribe.');
    }
});

// ---------------------------------------------------------------- delete my data
router.delete('/data', auth, async (req, res) => {
    try {
        await forgetConnection(req.uid, { revoke: true });
        await store.deleteUserData(req.uid);
        await store.updateProfile(req.uid, {
            sections: null, subsections: {}, senderRules: {}, persona: null, setup: { state: 'none' }, scheduled: [],
            waiting: [], waitingDismissed: [], sentTo: [], sentToAt: 0, backfillAt: 0, lastSyncAt: 0,
        });
        res.json({ success: true });
    } catch (err) {
        console.error('[Delete data]', err.message);
        res.status(500).json({ error: 'Could not delete your data.' });
    }
});

module.exports = router;
