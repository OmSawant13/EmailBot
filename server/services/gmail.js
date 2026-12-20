// Gmail API helpers. Every function takes an authorized `gmail` client (see gmailAccount.js).
// Lists work on threads (conversations), the way Gmail's own UI does.

const METADATA_HEADERS = ['From', 'To', 'Cc', 'Subject', 'Date', 'List-Unsubscribe', 'Precedence', 'Auto-Submitted'];
const CONCURRENCY = 5; // parallel requests; the real speed cap is throttle() below.

const FOLDERS = {
    inbox: { labelIds: ['INBOX'] },
    starred: { labelIds: ['STARRED'] },
    sent: { labelIds: ['SENT'] },
    drafts: { labelIds: ['DRAFT'] },
    spam: { labelIds: ['SPAM'], includeSpamTrash: true },
    trash: { labelIds: ['TRASH'], includeSpamTrash: true },
    all: {},
};

// ---------------------------------------------------------------- utilities
// Access revoked / expired (e.g. Google expires tokens of apps in "Testing" after 7 days):
// stop immediately instead of skipping mail after mail.
// Access is gone (revoked, expired, scopes removed). A 403 for rate limits or quota is NOT this:
// Gmail sends those during heavy syncs, and treating them as revoked used to disconnect people.
const isAuthError = (err) => {
    const status = err?.code || err?.response?.status;
    const text = `${err?.message || ''} ${JSON.stringify(err?.response?.data || '')}`;
    if (/rate ?limit|quota|userRateLimitExceeded|backendError/i.test(text)) return false;
    return status === 401 || /invalid_grant|invalid_token|unauthorized_client|insufficient(Permissions| authentication scopes)/i.test(text);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Retries rate limits and Google hiccups (5xx) with backoff.
// Gmail's per-user quota is per minute, so quota errors wait much longer (up to ~1 min).
function isQuotaError(err) {
    const status = err.code || err.response?.status;
    const reason = err.errors?.[0]?.reason || err.response?.data?.error?.errors?.[0]?.reason || '';
    return status === 429
        || (status === 403 && /rate|quota/i.test(reason))
        || /quota exceeded|rate limit/i.test(err.message || '');
}

// Pace calls per Gmail account so we stay under Google's quota instead of hitting it.
// Google documents 15,000 units/min (250/sec) per user, but real limits were lower; stay well under.
const UNITS_PER_SEC = 50; // 100/sec still drew quota errors (~40s retry pauses) on a real account
const BURST_MS = 2000;
const pace = new Map(); // account -> time (ms) when its budget is next free

async function throttle(gmail, cost) {
    const key = gmail?.connectedEmail || 'default';
    const now = Date.now();
    const next = Math.max(pace.get(key) || 0, now - BURST_MS) + (cost / UNITS_PER_SEC) * 1000;
    pace.set(key, next);
    if (next - now > 0) await sleep(next - now);
}

// withRetry(gmail, quotaCost, fn): paced, and retried on rate limits / 5xx.
async function withRetry(gmail, cost, fn, tries = 4) {
    for (let attempt = 0; ; attempt++) {
        try {
            await throttle(gmail, cost);
            return await fn();
        } catch (err) {
            const status = err.code || err.response?.status;
            const quota = isQuotaError(err);
            const retryable = quota || status >= 500;
            if (!retryable || attempt >= (quota ? 6 : tries) - 1) throw err;
            const wait = quota ? Math.min(60000, 5000 * 2 ** attempt) : 500 * 2 ** attempt;
            if (quota) console.warn(`[Gmail] rate limited, waiting ${Math.round(wait / 1000)}s`);
            await sleep(wait + Math.random() * 500);
        }
    }
}

async function mapLimit(items, limit, fn) {
    const results = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const i = next++;
            results[i] = await fn(items[i], i);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
}

function headerMap(headers = []) {
    const map = {};
    for (const h of headers) map[h.name.toLowerCase()] = h.value;
    return map;
}

// "Riya Shah <riya@college.edu>" -> { name: 'Riya Shah', email: 'riya@college.edu' }
function parseAddress(raw = '') {
    const match = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    if (match) return { name: match[1].trim() || match[2].trim(), email: match[2].trim().toLowerCase() };
    const email = raw.trim().toLowerCase();
    return { name: email, email };
}

// Splits "a@x.com, \"Doe, J\" <j@y.com>" respecting quotes.
function parseAddressList(raw = '') {
    const parts = [];
    let cur = '', quoted = false, angle = false;
    for (const ch of raw) {
        if (ch === '"') quoted = !quoted;
        if (ch === '<') angle = true;
        if (ch === '>') angle = false;
        if (ch === ',' && !quoted && !angle) { if (cur.trim()) parts.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts.map(parseAddress).filter((a) => a.email.includes('@'));
}

function decodeEntities(text = '') {
    return text
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
}

function htmlToText(html = '') {
    return decodeEntities(
        html
            .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
            .replace(/<[^>]+>/g, ' '),
    ).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

function decodeBase64Url(data = '') {
    return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
}

function isBulk(h) {
    return Boolean(h['list-unsubscribe']) || /bulk|list|junk/i.test(h.precedence || '')
        || Boolean(h['auto-submitted'] && h['auto-submitted'] !== 'no');
}

// ---------------------------------------------------------------- reading
function extractParts(part, out = { html: '', text: '', attachments: [], inline: {} }) {
    if (!part) return out;
    const mime = part.mimeType || '';
    const ph = headerMap(part.headers);
    const cid = (ph['content-id'] || ph['x-attachment-id'] || '').replace(/^<|>$/g, '').trim();
    // Inline image referenced from the HTML as "cid:…" (logos, signatures). Not a real attachment.
    if (cid && mime.startsWith('image/') && (part.body?.attachmentId || part.body?.data)) {
        out.inline[cid] = { attachmentId: part.body.attachmentId || null, data: part.body.data || null, mimeType: mime };
        if (!/attachment/i.test(ph['content-disposition'] || '')) {
            for (const child of part.parts || []) extractParts(child, out);
            return out;
        }
    }
    if (part.filename && part.body?.attachmentId) {
        out.attachments.push({ id: part.body.attachmentId, filename: part.filename, mimeType: mime, size: part.body.size || 0 });
    } else if (mime === 'text/html' && part.body?.data && !out.html) {
        out.html = decodeBase64Url(part.body.data);
    } else if (mime === 'text/plain' && part.body?.data && !out.text) {
        out.text = decodeBase64Url(part.body.data);
    }
    for (const child of part.parts || []) extractParts(child, out);
    return out;
}

// Gmail's own verdict on whether the sender is who they claim to be (SPF / DKIM / DMARC).
// Only Google's header counts: anything added earlier on the way can be forged by the sender.
function parseAuth(headers = []) {
    const ours = headers.filter((x) => /^authentication-results$/i.test(x.name) && /^\s*mx\.google\.com/i.test(x.value));
    const v = ours[0]?.value;
    if (!v) return null;
    const pick = (k) => (v.match(new RegExp(`\\b${k}=(\\w+)`, 'i')) || [])[1]?.toLowerCase() || 'none';
    return { spf: pick('spf'), dkim: pick('dkim'), dmarc: pick('dmarc') };
}

function parseMessage(msg, { full = false } = {}) {
    const h = headerMap(msg.payload?.headers);
    const labels = msg.labelIds || [];
    const base = {
        id: msg.id,
        threadId: msg.threadId,
        from: parseAddress(h.from),
        to: h.to || '',
        cc: h.cc || '',
        subject: h.subject || '(no subject)',
        snippet: decodeEntities(msg.snippet || ''),
        date: Number(msg.internalDate) || Date.parse(h.date) || 0,
        unread: labels.includes('UNREAD'),
        starred: labels.includes('STARRED'),
        labelIds: labels,
        bulk: isBulk(h),
    };
    if (!full) return base;
    const body = extractParts(msg.payload);
    return {
        ...base,
        replyTo: h['reply-to'] || '',
        auth: parseAuth(msg.payload?.headers),
        listUnsubscribe: h['list-unsubscribe'] || '',
        listUnsubscribePost: h['list-unsubscribe-post'] || '',
        messageIdHeader: h['message-id'] || '',
        references: h.references || '',
        html: body.html,
        text: body.text,
        plainText: body.text || htmlToText(body.html),
        attachments: body.attachments,
        inline: body.inline,
    };
}

// Summary row for a conversation: newest message's subject/snippet/date, everyone who wrote.
function summarizeThread(thread, { full = false } = {}) {
    const messages = (thread.messages || []).map((m) => parseMessage(m, { full }));
    const last = messages[messages.length - 1] || {};
    const firstInbound = messages.find((m) => !m.labelIds.includes('SENT')) || messages[0] || {};
    const senders = [];
    for (const m of messages) {
        const name = m.labelIds.includes('SENT') ? 'me' : (m.from.name || m.from.email).split(/[ @]/)[0];
        if (!senders.includes(name)) senders.push(name);
    }
    const allLabels = [...new Set(messages.flatMap((m) => m.labelIds))];
    return {
        id: thread.id,
        historyId: thread.historyId,
        subject: messages[0]?.subject || '(no subject)',
        snippet: last.snippet || '',
        date: last.date || 0,
        from: firstInbound.from || { name: '', email: '' },
        lastFrom: last.from || { name: '', email: '' },
        senders,
        count: messages.length,
        unread: messages.some((m) => m.unread),
        starred: messages.some((m) => m.starred),
        labelIds: allLabels,
        bulk: messages.some((m) => m.bulk && !m.labelIds.includes('SENT')),
        lastMessageId: last.id,
        messages: full ? messages : undefined,
    };
}

async function listThreads(gmail, { folder = 'inbox', q, pageToken, maxResults = 50 } = {}) {
    const base = FOLDERS[folder] || FOLDERS.inbox;
    const { data } = await withRetry(gmail, 10, () => gmail.users.threads.list({
        userId: 'me', maxResults, pageToken, q: q || undefined, ...base,
    }));
    const ids = (data.threads || []).map((t) => t.id);
    const threads = await mapLimit(ids, CONCURRENCY, async (id) => {
        try {
            const res = await withRetry(gmail, 10, () => gmail.users.threads.get({
                userId: 'me', id, format: 'metadata', metadataHeaders: METADATA_HEADERS,
            }));
            return summarizeThread(res.data);
        } catch (err) {
            if (isAuthError(err)) throw err;
            console.warn(`[Gmail] skip thread ${id}: ${err.message}`);
            return null;
        }
    });

    // Real totals for plain folders (Gmail's "1–50 of 2,341"); estimates for searches.
    let total = data.resultSizeEstimate || 0;
    if (!q && base.labelIds?.length === 1) {
        const label = await withRetry(gmail, 1, () => gmail.users.labels.get({ userId: 'me', id: base.labelIds[0] })).catch(() => null);
        if (label) total = label.data.threadsTotal;
    }
    return { threads: threads.filter(Boolean), nextPageToken: data.nextPageToken || null, total };
}

// Thread ids (+ historyId) only, for the background sync.
async function listThreadIds(gmail, { folder = 'inbox', max = 100 } = {}) {
    const out = [];
    let pageToken;
    do {
        const { data } = await withRetry(gmail, 10, () => gmail.users.threads.list({
            userId: 'me', maxResults: Math.min(500, max - out.length), pageToken, ...FOLDERS[folder],
        }));
        out.push(...(data.threads || []).map((t) => ({ id: t.id, historyId: t.historyId })));
        pageToken = data.nextPageToken;
    } while (pageToken && out.length < max);
    return out;
}

// Addresses (and company domains) the user has written to, from their Sent mail.
// Headers only: ~5 quota units per message.
async function listSentRecipients(gmail, { max = 300 } = {}) {
    const ids = [];
    let pageToken;
    do {
        const { data } = await withRetry(gmail, 5, () => gmail.users.messages.list({
            userId: 'me', labelIds: ['SENT'], maxResults: Math.min(500, max - ids.length), pageToken,
        }));
        ids.push(...(data.messages || []).map((m) => m.id));
        pageToken = data.nextPageToken;
    } while (pageToken && ids.length < max);
    const out = new Set();
    await mapLimit(ids, CONCURRENCY, async (id) => {
        try {
            const { data } = await withRetry(gmail, 5, () => gmail.users.messages.get({
                userId: 'me', id, format: 'metadata', metadataHeaders: ['To', 'Cc'],
            }));
            const h = headerMap(data.payload?.headers);
            for (const a of parseAddressList([h.to, h.cc].filter(Boolean).join(','))) {
                const email = a.email.toLowerCase();
                out.add(email);
                out.add(email.split('@')[1] || '');
            }
        } catch { /* skip one message */ }
    });
    out.delete('');
    return [...out];
}

async function getThread(gmail, id) {
    const { data } = await withRetry(gmail, 10, () => gmail.users.threads.get({ userId: 'me', id, format: 'full' }));
    return summarizeThread(data, { full: true });
}

async function getThreadsFull(gmail, ids) {
    return mapLimit(ids, CONCURRENCY, (id) => getThread(gmail, id).catch((err) => {
        if (isAuthError(err)) throw err;
        console.warn(`[Gmail] skip thread ${id}: ${err.message}`);
        return null;
    }));
}

async function getAttachment(gmail, messageId, attachmentId) {
    const { data } = await withRetry(gmail, 5, () => gmail.users.messages.attachments.get({ userId: 'me', messageId, id: attachmentId }));
    return Buffer.from(data.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

// ---------------------------------------------------------------- actions
const ACTIONS = {
    archive: { remove: ['INBOX'] },
    inbox: { add: ['INBOX'] },
    star: { add: ['STARRED'] },
    unstar: { remove: ['STARRED'] },
    read: { remove: ['UNREAD'] },
    unread: { add: ['UNREAD'] },
    spam: { add: ['SPAM'], remove: ['INBOX'] },
    notspam: { add: ['INBOX'], remove: ['SPAM'] },
};

async function applyAction(gmail, ids, action) {
    await mapLimit(ids, CONCURRENCY, (id) => withRetry(gmail, 10, () => {
        if (action === 'trash') return gmail.users.threads.trash({ userId: 'me', id });
        if (action === 'untrash') return gmail.users.threads.untrash({ userId: 'me', id });
        const change = ACTIONS[action];
        if (!change) throw Object.assign(new Error(`Unknown action ${action}`), { code: 400 });
        return gmail.users.threads.modify({
            userId: 'me', id, requestBody: { addLabelIds: change.add || [], removeLabelIds: change.remove || [] },
        });
    }));
}

const isAction = (a) => a === 'trash' || a === 'untrash' || Boolean(ACTIONS[a]);

// ---------------------------------------------------------------- sending
const clean = (v) => String(v || '').replace(/[\r\n]+/g, ' ').trim(); // blocks header injection

function encodeHeader(value) {
    return /^[\x20-\x7e]*$/.test(value) ? value : `=?utf-8?B?${Buffer.from(value).toString('base64')}?=`;
}

function encodeFilename(name) {
    return clean(name).replace(/"/g, "'");
}

function wrap76(b64) {
    return b64.replace(/.{1,76}/g, '$&\r\n').trim();
}

// Builds an RFC 2822 message. attachments: [{ filename, mimeType, data: Buffer }]
function buildMime({ to, cc, bcc, subject, body, inReplyTo, references, attachments = [] }) {
    const headers = [
        `To: ${clean(to)}`,
        cc ? `Cc: ${clean(cc)}` : null,
        bcc ? `Bcc: ${clean(bcc)}` : null,
        `Subject: ${encodeHeader(clean(subject))}`,
        inReplyTo ? `In-Reply-To: ${clean(inReplyTo)}` : null,
        inReplyTo ? `References: ${clean([references, inReplyTo].filter(Boolean).join(' '))}` : null,
        'MIME-Version: 1.0',
    ].filter(Boolean);

    const textPart = [
        'Content-Type: text/plain; charset="UTF-8"',
        'Content-Transfer-Encoding: base64',
        '',
        wrap76(Buffer.from(body || '', 'utf-8').toString('base64')),
    ].join('\r\n');

    let raw;
    if (!attachments.length) {
        raw = `${headers.join('\r\n')}\r\n${textPart}`;
    } else {
        const boundary = `__EmailBot_${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}`;
        const parts = [textPart, ...attachments.map((a) => [
            `Content-Type: ${clean(a.mimeType) || 'application/octet-stream'}; name="${encodeFilename(a.filename)}"`,
            'Content-Transfer-Encoding: base64',
            `Content-Disposition: attachment; filename="${encodeFilename(a.filename)}"`,
            '',
            wrap76(a.data.toString('base64')),
        ].join('\r\n'))];
        raw = `${headers.join('\r\n')}\r\nContent-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n`
            + parts.map((p) => `--${boundary}\r\n${p}`).join('\r\n') + `\r\n--${boundary}--`;
    }
    return Buffer.from(raw).toString('base64url');
}

async function getMessageFull(gmail, id) {
    const { data } = await withRetry(gmail, 5, () => gmail.users.messages.get({ userId: 'me', id, format: 'full' }));
    return parseMessage(data, { full: true });
}

// Resolves threading headers from the original message (reply / reply all / forward).
async function prepareMessage(gmail, fields) {
    const msg = { ...fields, attachments: [...(fields.attachments || [])] };
    let threadId;
    if (fields.replyToMessageId) {
        const original = await getMessageFull(gmail, fields.replyToMessageId);
        if (fields.mode === 'forward') {
            if (fields.includeOriginalAttachments) {
                for (const a of original.attachments) {
                    msg.attachments.push({ filename: a.filename, mimeType: a.mimeType, data: await getAttachment(gmail, original.id, a.id) });
                }
            }
        } else {
            threadId = original.threadId;
            msg.inReplyTo = original.messageIdHeader;
            msg.references = original.references;
        }
    }
    return { raw: buildMime(msg), threadId };
}

async function sendMessage(gmail, fields) {
    const { raw, threadId } = await prepareMessage(gmail, fields);
    const { data } = await withRetry(gmail, 100, () => gmail.users.messages.send({ userId: 'me', requestBody: { raw, threadId } }));
    if (fields.draftId) await gmail.users.drafts.delete({ userId: 'me', id: fields.draftId }).catch(() => {});
    return data;
}

async function saveDraft(gmail, fields) {
    const { raw, threadId } = await prepareMessage(gmail, fields);
    const requestBody = { message: { raw, threadId } };
    const { data } = fields.draftId
        ? await withRetry(gmail, 15, () => gmail.users.drafts.update({ userId: 'me', id: fields.draftId, requestBody }))
        : await withRetry(gmail, 10, () => gmail.users.drafts.create({ userId: 'me', requestBody }));
    return { draftId: data.id, messageId: data.message?.id };
}

async function sendDraft(gmail, draftId) {
    const { data } = await withRetry(gmail, 100, () => gmail.users.drafts.send({ userId: 'me', requestBody: { id: draftId } }));
    return { id: data.id, threadId: data.threadId };
}

async function deleteDraft(gmail, draftId) {
    await withRetry(gmail, 10, () => gmail.users.drafts.delete({ userId: 'me', id: draftId }));
}

// Finds the draft that owns a message (for opening a draft from the Drafts folder).
async function findDraft(gmail, messageId) {
    let pageToken;
    do {
        const { data } = await withRetry(gmail, 5, () => gmail.users.drafts.list({ userId: 'me', maxResults: 100, pageToken }));
        const hit = (data.drafts || []).find((d) => d.message?.id === messageId);
        if (hit) {
            const msg = await getMessageFull(gmail, messageId);
            return { draftId: hit.id, to: msg.to, cc: msg.cc, subject: msg.subject, body: msg.text || htmlToText(msg.html) };
        }
        pageToken = data.nextPageToken;
    } while (pageToken);
    return null;
}

module.exports = {
    FOLDERS, parseAddress, parseAddressList, htmlToText, listSentRecipients, isAuthError, sendDraft,
    listThreads, listThreadIds, getThread, getThreadsFull, getAttachment,
    applyAction, isAction, sendMessage, saveDraft, deleteDraft, findDraft, mapLimit,
};
