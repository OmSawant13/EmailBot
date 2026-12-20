// Alerts outside the app (see services/alerts.js).
//   GET    /api/alerts                 settings: push key, devices, Telegram, what to alert about
//   POST   /api/alerts/push            add this browser's push subscription
//   DELETE /api/alerts/push            remove one (by endpoint)
//   PATCH  /api/alerts/prefs           { important, due, scam } on/off
//   POST   /api/alerts/telegram/link   start linking: returns a t.me link with a one-time code
//   DELETE /api/alerts/telegram        unlink Telegram
//   POST   /api/alerts/test            send a test alert to every channel
//   GET    /api/brief                  today's morning brief (cards)
//   PATCH  /api/brief/prefs            { on, time: 'HH:MM' }
//   POST   /api/brief/send             send today's brief now (to push + Telegram)
const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const store = require('../services/store');
const { vapidKeys, telegramInfo, startTelegramLink, deliver } = require('../services/alerts');
const { getBrief, sendBrief } = require('../services/brief');

// Remember the user's name for messages sent while the app is closed ("Good morning, Om").
async function rememberName(req, profile) {
    const name = req.userName && !req.userName.startsWith('[') && !req.userName.includes('@') ? req.userName.slice(0, 80) : '';
    if (name && name !== profile.displayName) await store.updateProfile(req.uid, { displayName: name });
}

const router = express.Router();
const auth = [verifyFirebaseToken];
const MAX_DEVICES = 10;

router.get('/alerts', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    await rememberName(req, p);
    const tg = await telegramInfo().catch(() => ({ available: false }));
    res.json({
        vapidPublicKey: vapidKeys().publicKey,
        devices: p.push.map((s) => ({ endpoint: s.endpoint, label: s.label || 'Browser', addedAt: s.addedAt })),
        telegram: { available: tg.available, connected: Boolean(p.telegram?.chatId), name: p.telegram?.name || null },
        prefs: p.alertPrefs,
        brief: p.briefPrefs,
    });
});

router.post('/alerts/push', auth, async (req, res) => {
    const sub = req.body?.subscription;
    if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) {
        return res.status(400).json({ error: 'Bad subscription' });
    }
    const p = await store.getProfile(req.uid);
    const label = String(req.body?.label || 'Browser').slice(0, 60);
    const push = [{ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }, addedAt: Date.now(), label },
        ...p.push.filter((s) => s.endpoint !== sub.endpoint)].slice(0, MAX_DEVICES);
    await store.updateProfile(req.uid, { push });
    res.json({ success: true });
});

router.delete('/alerts/push', auth, async (req, res) => {
    const endpoint = String(req.body?.endpoint || '');
    const p = await store.getProfile(req.uid);
    await store.updateProfile(req.uid, { push: p.push.filter((s) => s.endpoint !== endpoint) });
    res.json({ success: true });
});

router.patch('/alerts/prefs', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    const next = { ...p.alertPrefs };
    for (const k of ['important', 'due', 'scam']) if (typeof req.body?.[k] === 'boolean') next[k] = req.body[k];
    await store.updateProfile(req.uid, { alertPrefs: next });
    res.json({ prefs: next });
});

router.post('/alerts/telegram/link', auth, async (req, res) => {
    try {
        res.json(await startTelegramLink(req.uid));
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

router.delete('/alerts/telegram', auth, async (req, res) => {
    await store.updateProfile(req.uid, { telegram: null, telegramLink: null });
    res.json({ success: true });
});

router.post('/alerts/test', auth, async (req, res) => {
    const sent = await deliver(req.uid, { id: null, title: '⭐ EmailBot alerts are on', body: 'This is how important mail will reach you, even with EmailBot closed.' });
    res.json({ sent });
});

router.get('/brief', auth, async (req, res) => {
    try {
        const p = await store.getProfile(req.uid);
        await rememberName(req, p);
        res.json(await getBrief(req.uid, { name: req.userName?.includes('@') ? '' : req.userName }));
    } catch (err) {
        console.error('[Brief]', err.message);
        res.status(500).json({ error: 'Could not build your brief.' });
    }
});

router.patch('/brief/prefs', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    const next = { ...p.briefPrefs };
    if (typeof req.body?.on === 'boolean') next.on = req.body.on;
    if (typeof req.body?.time === 'string') {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(req.body.time)) return res.status(400).json({ error: 'Pick a time like 08:00.' });
        next.time = req.body.time;
    }
    await store.updateProfile(req.uid, { briefPrefs: next });
    res.json({ brief: next });
});

router.post('/brief/send', auth, async (req, res) => {
    const p = await store.getProfile(req.uid);
    await rememberName(req, p);
    const sent = await sendBrief(req.uid, { ...p, displayName: (await store.getProfile(req.uid)).displayName }, deliver);
    res.json({ sent });
});

module.exports = router;
