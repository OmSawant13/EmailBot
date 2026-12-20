// New mail, processed whether or not the app is open.
// - While a user has the app open (a live Server-Sent Events connection): checked every LIVE_MS.
// - Otherwise: a background loop checks every connected user every BACKGROUND_MS, so mail is
//   read, sorted, rated and alerted (push / Telegram) even when no tab is open.
// Each check asks Gmail's change history (~2 quota units); only when something changed does it sync
// the newest inbox mail. Where the check stopped (historyId) is saved, so a restart misses nothing.
const { getGmail, forgetConnection } = require('./gmailAccount');
const { isAuthError } = require('./gmail');
const { syncInbox } = require('./sync');
const { alertNewMail } = require('./alerts');
const store = require('./store');

const LIVE_MS = 15000;
const BACKGROUND_MS = 2 * 60 * 1000;
const HEARTBEAT_MS = 25000;
const watchers = new Map(); // uid -> { clients: Set(res), timer } — open tabs
const busy = new Set(); // uids being checked right now (live and background share this)
const savedAt = new Map(); // uid -> when Gmail's position was last saved without new mail
const HISTORY_SAVE_MS = 30 * 60 * 1000;

const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
function toTabs(uid, event, data) {
    const w = watchers.get(uid);
    if (w) for (const res of w.clients) send(res, event, data);
}

// One check for one user. Safe to call from anywhere; overlapping calls are skipped.
async function checkForMail(uid) {
    if (busy.has(uid)) return;
    busy.add(uid);
    try {
        const gmail = await getGmail(uid);
        const profile = await store.getProfile(uid);
        if (!profile.historyId) { // first time: remember where Gmail is right now
            const { data } = await gmail.users.getProfile({ userId: 'me' });
            await store.updateProfile(uid, { historyId: data.historyId });
            return;
        }
        let changed = false;
        let next = profile.historyId;
        try {
            const { data } = await gmail.users.history.list({
                userId: 'me', startHistoryId: profile.historyId, maxResults: 100,
                historyTypes: ['messageAdded', 'messageDeleted', 'labelAdded', 'labelRemoved'],
            });
            changed = Boolean(data.history?.length);
            if (data.historyId) next = data.historyId;
        } catch (err) {
            if (err.code !== 404) throw err;
            // Our starting point is too old for Gmail: resync once and start over from now.
            changed = true;
            next = (await gmail.users.getProfile({ userId: 'me' })).data.historyId;
        }
        if (!changed) {
            // Gmail's position moves often with nothing new for us (labels, reads elsewhere). Saving it
            // every time would keep the database awake; at most every 30 min is enough (on a restart
            // we simply re-read a little more history).
            if (next !== profile.historyId && Date.now() - (savedAt.get(uid) || 0) > HISTORY_SAVE_MS) {
                await store.updateProfile(uid, { historyId: next });
                savedAt.set(uid, Date.now());
            }
            return;
        }

        const before = new Set((await store.listMirror(uid, { fields: ['id'] })).map((d) => d.id));
        const processed = await syncInbox(uid, gmail, { max: 100 }); // only changed threads are fetched; a burst of mail isn't cut off
        await store.updateProfile(uid, { historyId: next }); // only after the mail is safely stored
        const fresh = (await store.listMirror(uid, { fields: ['subject', 'from', 'category', 'date'] }))
            .filter((d) => !before.has(d.id) && d.category !== 'noise')
            .slice(0, 5)
            .map((d) => ({ id: d.id, subject: d.subject, from: d.from, category: d.category }));
        toTabs(uid, 'mail', { processed, fresh });
        const alerts = await alertNewMail(uid).catch((err) => { console.warn('[Alerts]', err.message); return []; });
        if (alerts.length) toTabs(uid, 'alert', { items: alerts });
    } catch (err) {
        if (isAuthError(err)) {
            // Gmail access was revoked or expired: forget it and ask the page to reconnect.
            const gone = await forgetConnection(uid).catch(() => false);
            if (gone) {
                toTabs(uid, 'gmail-disconnected', {});
                const w = watchers.get(uid);
                if (w) { clearInterval(w.timer); watchers.delete(uid); }
            }
            return;
        }
        console.warn('[Live]', uid.slice(0, 6), err.message);
    } finally {
        busy.delete(uid);
    }
}

// Background: every connected user who has finished setup and has no tab open.
let backgroundTimer = null;
function startBackground() {
    if (backgroundTimer) return;
    const round = async () => {
        for (const uid of await store.allUserIds()) {
            if (watchers.has(uid)) continue; // an open tab is already checking every few seconds
            const [rec, profile] = await Promise.all([store.getGmailRecord(uid).catch(() => null), store.getProfile(uid)]);
            if (!rec?.refreshToken || profile.setup?.state !== 'done') continue;
            await checkForMail(uid);
        }
    };
    backgroundTimer = setInterval(() => round().catch((err) => console.warn('[Background]', err.message)), BACKGROUND_MS);
    setTimeout(() => round().catch(() => {}), 20000);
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
        w = { clients: new Set(), timer: null };
        watchers.set(uid, w);
        w.timer = setInterval(() => checkForMail(uid), LIVE_MS);
        checkForMail(uid);
    }
    w.clients.add(res);
    send(res, 'ready', { pollSeconds: LIVE_MS / 1000 });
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

// Push any event to every open tab of this user (scheduler: snooze woke up, scheduled mail sent…).
function notify(uid, event, data = {}) {
    toTabs(uid, event, data);
}

module.exports = { subscribe, notify, checkForMail, startBackground };
