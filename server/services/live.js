// Near-instant new mail without any cloud setup.
// While a user has the app open (a live Server-Sent Events connection), the server checks
// Gmail's change history every POLL_MS. That costs ~2 quota units per check. When something
// changed, it syncs just the newest inbox mail (marketing filter + sorting) and pushes an event
// to every open tab. With no tab open, nothing is polled.
const { getGmail, forgetConnection } = require('./gmailAccount');
const { isAuthError } = require('./gmail');
const { syncInbox } = require('./sync');
const store = require('./store');

const POLL_MS = 15000;
const HEARTBEAT_MS = 25000;
const watchers = new Map(); // uid -> { clients: Set(res), historyId, timer, busy }

const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

async function tick(uid) {
    const w = watchers.get(uid);
    if (!w || w.busy) return;
    w.busy = true;
    try {
        const gmail = await getGmail(uid);
        if (!w.historyId) {
            const { data } = await gmail.users.getProfile({ userId: 'me' });
            w.historyId = data.historyId;
            return;
        }
        let changed = false;
        try {
            const { data } = await gmail.users.history.list({
                userId: 'me', startHistoryId: w.historyId, maxResults: 100,
                historyTypes: ['messageAdded', 'messageDeleted', 'labelAdded', 'labelRemoved'],
            });
            changed = Boolean(data.history?.length);
            if (data.historyId) w.historyId = data.historyId;
        } catch (err) {
            if (err.code !== 404) throw err;
            // Our starting point is too old for Gmail: resync once and start over from now.
            changed = true;
            const { data } = await gmail.users.getProfile({ userId: 'me' });
            w.historyId = data.historyId;
        }
        if (!changed) return;

        const before = new Set((await store.listMirror(uid, { fields: ['id'] })).map((d) => d.id));
        const processed = await syncInbox(uid, gmail, { max: 25 });
        const fresh = (await store.listMirror(uid, { fields: ['subject', 'from', 'category', 'date'] }))
            .filter((d) => !before.has(d.id) && d.category !== 'noise')
            .slice(0, 5)
            .map((d) => ({ id: d.id, subject: d.subject, from: d.from, category: d.category }));
        for (const res of w.clients) send(res, 'mail', { processed, fresh });
    } catch (err) {
        if (isAuthError(err)) {
            // Gmail access was revoked or expired: forget it and ask the page to reconnect.
            await forgetConnection(uid).catch(() => {});
            for (const res of w.clients) send(res, 'gmail-disconnected', {});
            clearInterval(w.timer);
            watchers.delete(uid);
            return;
        }
        console.warn('[Live]', err.message);
    } finally {
        w.busy = false;
    }
}

function subscribe(uid, req, res) {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
    });
    res.write('retry: 10000\n\n');
    let w = watchers.get(uid);
    if (!w) {
        w = { clients: new Set(), historyId: null, busy: false, timer: null };
        watchers.set(uid, w);
        w.timer = setInterval(() => tick(uid), POLL_MS);
        tick(uid); // remember where Gmail is right now
    }
    w.clients.add(res);
    send(res, 'ready', { pollSeconds: POLL_MS / 1000 });
    const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), HEARTBEAT_MS);
    req.on('close', () => {
        clearInterval(heartbeat);
        w.clients.delete(res);
        if (!w.clients.size) {
            clearInterval(w.timer);
            watchers.delete(uid);
        }
    });
}

module.exports = { subscribe };
