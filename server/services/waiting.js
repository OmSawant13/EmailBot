// "Waiting on reply": conversations where YOU sent the last message a while ago and nobody has
// answered. Read from Gmail's Sent mail (headers only), refreshed a few times a day.
const store = require('./store');
const { parseAddress } = require('./gmail');

const QUIET_DAYS = 2; // no reply for this long = waiting
const LOOKBACK = 'newer_than:21d';

async function refreshWaiting(uid, gmail) {
    const me = (gmail.connectedEmail || '').toLowerCase();
    const { data } = await gmail.users.threads.list({ userId: 'me', q: `in:sent ${LOOKBACK}`, maxResults: 40 });
    const out = [];
    for (const t of data.threads || []) {
        const { data: th } = await gmail.users.threads.get({
            userId: 'me', id: t.id, format: 'metadata', metadataHeaders: ['From', 'To', 'Subject'],
        });
        const msgs = th.messages || [];
        const last = msgs[msgs.length - 1];
        if (!last) continue;
        const h = Object.fromEntries((last.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
        const fromMe = parseAddress(h.from || '').email === me || (last.labelIds || []).includes('SENT');
        const age = Date.now() - Number(last.internalDate);
        if (!fromMe || age < QUIET_DAYS * 86400000) continue;
        out.push({ id: t.id, subject: h.subject || '(no subject)', to: h.to || '', sentAt: Number(last.internalDate), messages: msgs.length });
    }
    await store.updateProfile(uid, { waiting: out.sort((a, b) => a.sentAt - b.sentAt), waitingAt: Date.now() });
    return out;
}

module.exports = { refreshWaiting, QUIET_DAYS };
