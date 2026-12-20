// Gmail operations (everything Gmail's own UI does that we support).
//   GET  /api/threads?folder=&q=&pageToken=           list conversations
//   GET  /api/threads/:id                             open a conversation (marks it read)
//   POST /api/threads/actions { ids, action }         archive | inbox | star | unstar | read | unread | trash | untrash | spam | notspam
//   GET  /api/messages/:mid/attachments/:aid          download an attachment
//   POST /api/send                                    new mail / reply / reply all / forward
//   POST /api/drafts, DELETE /api/drafts/:id, GET /api/drafts/for-message/:mid
const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { requireGmail, gmailError } = require('../middleware/gmail');
const gm = require('../services/gmail');
const store = require('../services/store');
const { extractLinks } = require('../services/links');
const { syncThreads } = require('../services/sync');

const router = express.Router();
router.use(['/threads', '/messages', '/send', '/drafts'], verifyFirebaseToken, requireGmail);

const ID = /^[a-zA-Z0-9_-]{1,64}$/;
const SMART_FIELDS = ['category', 'action', 'actionTitle', 'actionDone', 'due', 'kind', 'facts', 'links', 'sub', 'sortedBy', 'attachText', 'files', 'risk', 'autoDone', 'importance', 'gist', 'importanceBy'];

function withSmart(threads, mirror) {
    return threads.map((t) => {
        const m = mirror.get(t.id);
        const smart = {};
        if (m) for (const f of SMART_FIELDS) smart[f] = m[f] ?? null;
        return { ...t, ...smart };
    });
}

// Local-first inbox: the first pages come straight from the local mirror (already sorted, no
// waiting on Gmail). Gmail is checked in the background; the client re-fetches after /api/sync.
// Paging tokens for mirror pages look like "m:<offset>". Other folders and searches use Gmail.
const MIRROR_PAGE = 50;
const LIST_FIELDS = ['subject', 'snippet', 'date', 'from', 'senders', 'count', 'unread', 'starred', 'labelIds',
    'lastMessageId', 'historyId', ...SMART_FIELDS.filter((f) => f !== 'attachText')]; // full attachment text only when a mail is opened

router.get('/threads', async (req, res) => {
    const folder = gm.FOLDERS[req.query.folder] ? req.query.folder : 'inbox';
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 500) : '';
    const pageToken = typeof req.query.pageToken === 'string' ? req.query.pageToken : undefined;
    try {
        if (folder === 'inbox' && !q && (!pageToken || pageToken.startsWith('m:'))) {
            const all = await store.listMirror(req.uid, { fields: LIST_FIELDS });
            if (all.length) {
                const offset = pageToken ? Math.max(0, Number(pageToken.slice(2)) || 0) : 0;
                const threads = all.slice(offset, offset + MIRROR_PAGE).map((t) => ({ ...t, from: t.from || { name: '', email: '' } }));
                const next = offset + MIRROR_PAGE < all.length ? `m:${offset + MIRROR_PAGE}` : null;
                return res.json({ threads, nextPageToken: next, total: all.length, source: 'local' });
            }
        }
        const page = await gm.listThreads(req.gmail, { folder, q, pageToken });
        // First visit before anything is mirrored: sort these in the background, don't make the user wait.
        if (folder === 'inbox' && !q) {
            syncThreads(req.uid, req.gmail, page.threads.map((t) => ({ id: t.id, historyId: t.historyId })))
                .catch((err) => console.warn('[Sync] page sync failed:', err.message));
        }
        const mirror = await store.getThreadDocs(req.uid, page.threads.map((t) => t.id));
        res.json({ ...page, threads: withSmart(page.threads, mirror) });
    } catch (err) {
        gmailError(req, res, err, 'Could not load mail.');
    }
});

// Inline images ("cid:…" in the HTML, e.g. logos) become data: URLs so they show and don't error.
// Capped so one huge newsletter can't make opening a mail slow.
const INLINE_MAX_IMAGES = 12;
const INLINE_MAX_BYTES = 1.5 * 1024 * 1024;
const BLANK_GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
async function resolveInlineImages(gmail, messages) {
    for (const m of messages) {
        if (!m.html || !/cid:/i.test(m.html)) continue;
        const used = [...new Set([...m.html.matchAll(/cid:([^"'\s)>]+)/gi)].map((x) => x[1]))].slice(0, INLINE_MAX_IMAGES);
        let budget = INLINE_MAX_BYTES;
        for (const cid of used) {
            const part = m.inline?.[cid] || m.inline?.[decodeURIComponent(cid)];
            let url = BLANK_GIF;
            try {
                if (part) {
                    const b64 = part.data
                        ? part.data.replace(/-/g, '+').replace(/_/g, '/')
                        : (await gm.getAttachment(gmail, m.id, part.attachmentId)).toString('base64');
                    if (b64.length * 0.75 <= budget) {
                        budget -= b64.length * 0.75;
                        url = `data:${part.mimeType};base64,${b64}`;
                    }
                }
            } catch { /* leave the blank image */ }
            m.html = m.html.split(`cid:${cid}`).join(url);
        }
        m.html = m.html.replace(/cid:[^"'\s)>]+/gi, BLANK_GIF); // anything left over
    }
}

router.get('/threads/:id', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    try {
        const thread = await gm.getThread(req.gmail, req.params.id);
        if (thread.unread) {
            gm.applyAction(req.gmail, [thread.id], 'read').catch(() => {});
            store.patchThreads(req.uid, [thread.id], { unread: false }).catch(() => {});
        }
        const mirror = await store.getThreadDocs(req.uid, [thread.id]);
        // Links (Join / form / register) from the full message; saved so lists and Today get them too.
        const links = extractLinks(thread.messages.filter((m) => !m.labelIds.includes('SENT')));
        if (mirror.get(thread.id) && JSON.stringify(links) !== JSON.stringify(mirror.get(thread.id).links || null)) {
            store.patchThreads(req.uid, [thread.id], { links }).catch(() => {});
        }
        await resolveInlineImages(req.gmail, thread.messages);
        const messages = thread.messages.map(({ plainText, inline, ...m }) => m); // eslint-disable-line no-unused-vars
        res.json({ ...withSmart([thread], mirror)[0], links, messages, unread: false });
    } catch (err) {
        gmailError(req, res, err, 'Could not open this conversation.');
    }
});

const MIRROR_EFFECT = {
    archive: { inInbox: false }, inbox: { inInbox: true }, trash: { inInbox: false }, spam: { inInbox: false },
    notspam: { inInbox: true }, star: { starred: true }, unstar: { starred: false }, read: { unread: false }, unread: { unread: true },
};

router.post('/threads/actions', async (req, res) => {
    const { ids, action } = req.body || {};
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every((id) => ID.test(id))) {
        return res.status(400).json({ error: 'Bad ids' });
    }
    if (!gm.isAction(action)) return res.status(400).json({ error: 'Unknown action' });
    try {
        await gm.applyAction(req.gmail, ids, action);
        if (MIRROR_EFFECT[action]) await store.patchThreads(req.uid, ids, MIRROR_EFFECT[action]).catch(() => {});
        res.json({ success: true });
    } catch (err) {
        gmailError(req, res, err, 'Could not update mail.');
    }
});

router.get('/messages/:mid/attachments/:aid', async (req, res) => {
    if (!ID.test(req.params.mid) || !/^[a-zA-Z0-9_-]{1,2048}$/.test(req.params.aid)) return res.status(400).json({ error: 'Bad id' });
    try {
        const data = await gm.getAttachment(req.gmail, req.params.mid, req.params.aid);
        const filename = String(req.query.filename || 'attachment').replace(/[^\w.\- ()]/g, '_').slice(0, 150);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(data);
    } catch (err) {
        gmailError(req, res, err, 'Could not download the attachment.');
    }
});

// Validates and decodes the compose payload shared by send + save draft.
function composeFields(body = {}) {
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 20).map((a) => ({
        filename: str(a?.filename, 200) || 'file',
        mimeType: str(a?.mimeType, 100) || 'application/octet-stream',
        data: Buffer.from(str(a?.data, 40 * 1024 * 1024), 'base64'),
    })) : [];
    const size = attachments.reduce((s, a) => s + a.data.length, 0);
    if (size > 24 * 1024 * 1024) throw Object.assign(new Error('Attachments are larger than Gmail\'s 25 MB limit.'), { status: 400 });
    const mode = ['new', 'reply', 'replyAll', 'forward'].includes(body.mode) ? body.mode : 'new';
    const replyToMessageId = body.replyToMessageId && ID.test(body.replyToMessageId) ? body.replyToMessageId : undefined;
    const draftId = body.draftId && ID.test(body.draftId) ? body.draftId : undefined;
    return {
        to: str(body.to, 2000), cc: str(body.cc, 2000), bcc: str(body.bcc, 2000),
        subject: str(body.subject, 500), body: str(body.body, 200000),
        attachments, mode, replyToMessageId, draftId, includeOriginalAttachments: body.includeOriginalAttachments === true,
    };
}

router.post('/send', async (req, res) => {
    let fields;
    try { fields = composeFields(req.body); } catch (err) { return res.status(400).json({ error: err.message }); }
    const recipients = gm.parseAddressList([fields.to, fields.cc, fields.bcc].filter(Boolean).join(','));
    if (!recipients.length) return res.status(400).json({ error: 'Add at least one valid recipient.' });
    try {
        const sent = await gm.sendMessage(req.gmail, fields);
        res.json({ success: true, id: sent.id, threadId: sent.threadId });
    } catch (err) {
        gmailError(req, res, err, 'Could not send the mail.');
    }
});

router.post('/drafts', async (req, res) => {
    let fields;
    try { fields = composeFields(req.body); } catch (err) { return res.status(400).json({ error: err.message }); }
    try {
        res.json(await gm.saveDraft(req.gmail, fields));
    } catch (err) {
        gmailError(req, res, err, 'Could not save the draft.');
    }
});

router.delete('/drafts/:id', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Bad id' });
    try {
        await gm.deleteDraft(req.gmail, req.params.id);
        res.json({ success: true });
    } catch (err) {
        gmailError(req, res, err, 'Could not discard the draft.');
    }
});

router.get('/drafts/for-message/:mid', async (req, res) => {
    if (!ID.test(req.params.mid)) return res.status(400).json({ error: 'Bad id' });
    try {
        const draft = await gm.findDraft(req.gmail, req.params.mid);
        if (!draft) return res.status(404).json({ error: 'Draft not found' });
        res.json(draft);
    } catch (err) {
        gmailError(req, res, err, 'Could not open the draft.');
    }
});

module.exports = router;
