// Alerts outside the app: the moment something that matters arrives, tell the user wherever they
// are — browser/phone push (works with the tab closed) and Telegram. Each mail alerts at most once.
//
// What counts (each can be switched off in Settings):
//   important — the importance check rated it "high" (a result, an offer, money, an account alert…)
//   due       — a task due today or tomorrow
//   scam      — the scam shield says "likely scam"
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const webpush = require('web-push');
const store = require('./store');
const { localDate } = require('../config/time');
const { setImportanceRule, removeImportanceRule } = require('./importance');

const DAY = 24 * 60 * 60 * 1000;
const FRESH_MS = 2 * 60 * 60 * 1000; // only mail that arrived in the last 2 hours (never a flood of old mail)
const IMPORTANT_FRESH_MS = 12 * 60 * 60 * 1000; // important news may be rated late (AI busy): late beats never
const APP_URL = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');

// ---------------------------------------------------------------- push keys (made once, kept on this server)
const VAPID_FILE = path.join(__dirname, '..', '.data', 'vapid.json');
let vapid = null;
function vapidKeys() {
    if (vapid) return vapid;
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
        vapid = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    } else if (fs.existsSync(VAPID_FILE)) {
        vapid = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
    } else {
        vapid = webpush.generateVAPIDKeys();
        fs.mkdirSync(path.dirname(VAPID_FILE), { recursive: true });
        fs.writeFileSync(VAPID_FILE, JSON.stringify(vapid), { mode: 0o600 });
    }
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:alerts@emailbot.local', vapid.publicKey, vapid.privateKey);
    return vapid;
}

// ---------------------------------------------------------------- what to alert about
// docs: inbox mirror docs. Pure: returns [{ id, kind, title, body }] without side effects.
function pickAlerts(docs, prefs, now = Date.now()) {
    const today = localDate(now);
    const tomorrow = localDate(now + DAY);
    const out = [];
    for (const d of docs) {
        if (d.alertedAt || d.otp || now - d.date > IMPORTANT_FRESH_MS) continue;
        const fresh = now - d.date <= FRESH_MS;
        // Noise only ever alerts as important news that was misfiled there; never as a task or scam.
        if (d.category === 'noise' && d.importance !== 'high') continue;
        const from = d.from?.name || d.from?.email || '';
        if (d.risk?.level === 'danger' && !d.riskDismissed) {
            if (prefs.scam && fresh) out.push({ id: d.id, kind: 'scam', title: '⚠️ Likely scam', body: `${d.subject || ''}${from ? ` · from ${from}` : ''}\n${d.risk.reasons?.[0] || ''}`.trim() });
            continue; // a scam never alerts as "important" or "due"
        }
        if (prefs.important && d.importance === 'high') {
            out.push({ id: d.id, kind: 'important', title: `⭐ ${d.gist || d.subject}`, body: `${from}${d.gist ? ` · ${d.subject}` : ''}` });
            continue;
        }
        if (fresh && d.category !== 'noise' && prefs.due && d.action && !d.actionDone && !d.heldAction && d.due && d.due <= tomorrow && d.due >= today) {
            const when = d.due === today ? 'due today' : 'due tomorrow';
            out.push({ id: d.id, kind: 'due', title: `📌 ${d.actionTitle || d.subject}`, body: `${when}${d.facts?.time ? ` at ${d.facts.time}` : ''} · ${from}` });
        }
    }
    return out.slice(0, 5); // a burst never becomes a wall of notifications
}

// ---------------------------------------------------------------- channels
async function sendPush(uid, profile, alert) {
    if (!profile.push.length) return 0;
    vapidKeys();
    const url = alert.url ? `${APP_URL()}${alert.url}` : alert.id ? `${APP_URL()}/?open=${alert.id}` : APP_URL();
    const payload = JSON.stringify({ title: alert.title, body: alert.body, tag: alert.tag || alert.id, url });
    let sent = 0;
    const gone = [];
    for (const sub of profile.push) {
        try {
            await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, { TTL: 6 * 60 * 60 });
            sent++;
        } catch (err) {
            if (err.statusCode === 404 || err.statusCode === 410) gone.push(sub.endpoint); // unsubscribed / expired
            else console.warn('[Alerts] push failed:', err.statusCode || err.message);
        }
    }
    if (gone.length) await store.updateProfile(uid, { push: profile.push.filter((s) => !gone.includes(s.endpoint)) });
    return sent;
}

const telegramToken = () => process.env.TELEGRAM_BOT_TOKEN || '';
async function telegram(method, body) {
    const r = await fetch(`https://api.telegram.org/bot${telegramToken()}/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.description || `Telegram ${r.status}`);
    return j.result;
}
async function sendTelegram(profile, alert) {
    if (!telegramToken() || !profile.telegram?.chatId) return false;
    const link = alert.url ? `\n${APP_URL()}${alert.url}` : alert.id ? `\n${APP_URL()}/?open=${alert.id}` : '';
    const text = alert.text || `${alert.title}\n${alert.body}`;
    // Important alerts carry a one-tap "Not important": teaches EmailBot about this sender.
    const buttons = alert.kind === 'important' && alert.id
        ? { reply_markup: { inline_keyboard: [[{ text: '👎 Not important', callback_data: `ni:${alert.id}` }]] } } : {};
    await telegram('sendMessage', { chat_id: profile.telegram.chatId, text: `${text}${link}`, disable_web_page_preview: true, ...buttons });
    return true;
}

// Sends one alert everywhere the user turned on. Returns what went where (for the test button).
async function deliver(uid, alert, profile = null) {
    const p = profile || await store.getProfile(uid);
    const [push, tg] = await Promise.all([
        sendPush(uid, p, alert).catch((err) => { console.warn('[Alerts] push:', err.message); return 0; }),
        sendTelegram(p, alert).catch((err) => { console.warn('[Alerts] telegram:', err.message); return false; }),
    ]);
    return { push, telegram: tg };
}

// After a sync: alert new mail that matters, once. Returns the alerts (the live stream shows them in-app).
async function alertNewMail(uid) {
    const profile = await store.getProfile(uid);
    const docs = await store.listMirror(uid, {
        fields: ['subject', 'from', 'date', 'category', 'importance', 'gist', 'action', 'actionTitle', 'actionDone',
            'due', 'facts', 'risk', 'riskDismissed', 'heldAction', 'alertedAt', 'otp'],
    });
    const alerts = pickAlerts(docs, profile.alertPrefs);
    if (!alerts.length) return [];
    await store.patchThreads(uid, alerts.map((a) => a.id), { alertedAt: Date.now() }); // once, even if a channel fails
    for (const a of alerts) await deliver(uid, a, profile);
    return alerts;
}

// ---------------------------------------------------------------- Telegram linking
// The user taps "Connect Telegram" → opens t.me/<bot>?start=<code> → the bot receives "/start <code>"
// and remembers that chat for this user. Codes expire after 15 minutes.
let botName = null;
async function telegramInfo() {
    if (!telegramToken()) return { available: false };
    if (!botName) botName = (await telegram('getMe', {}).catch(() => null))?.username || null;
    return { available: Boolean(botName), bot: botName };
}

async function startTelegramLink(uid) {
    const info = await telegramInfo();
    if (!info.available) throw new Error('Telegram isn’t set up on this server.');
    const code = crypto.randomBytes(9).toString('base64url');
    await store.updateProfile(uid, { telegramLink: { code, expires: Date.now() + 15 * 60 * 1000 } });
    return { url: `https://t.me/${info.bot}?start=${code}` };
}

async function onTelegramMessage(msg) {
    const m = /^\/start\s+([A-Za-z0-9_-]{6,40})$/.exec(msg?.text || '');
    if (!m) {
        if (msg?.chat?.id) await telegram('sendMessage', { chat_id: msg.chat.id, text: 'Hi! Open EmailBot → Settings → Alerts → Connect Telegram to link this chat.' }).catch(() => {});
        return;
    }
    for (const uid of await store.allUserIds()) {
        const p = await store.getProfile(uid);
        if (p.telegramLink?.code === m[1] && p.telegramLink.expires > Date.now()) {
            const name = [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ') || msg.chat.username || 'Telegram';
            await store.updateProfile(uid, { telegram: { chatId: msg.chat.id, name, linkedAt: Date.now() }, telegramLink: null });
            await telegram('sendMessage', { chat_id: msg.chat.id, text: '✅ Connected. EmailBot will message you here when something important arrives.' }).catch(() => {});
            return;
        }
    }
    await telegram('sendMessage', { chat_id: msg.chat.id, text: 'That link has expired. Tap “Connect Telegram” in EmailBot again.' }).catch(() => {});
}

// A tap on "Not important" (ni:<threadId>) or its "Undo" (ui:<threadId>) under an alert.
async function onTelegramButton(cb) {
    const m = /^(ni|ui):([A-Za-z0-9_-]{1,64})$/.exec(cb?.data || '');
    const chatId = cb?.message?.chat?.id;
    const answer = (text) => telegram('answerCallbackQuery', { callback_query_id: cb.id, text }).catch(() => {});
    if (!m || !chatId) return answer('');
    let uid = null;
    for (const id of await store.allUserIds()) { if ((await store.getProfile(id)).telegram?.chatId === chatId) { uid = id; break; } }
    if (!uid) return answer('This chat isn’t linked to EmailBot any more.');
    const doc = (await store.getThreadDocs(uid, [m[2]])).get(m[2]);
    const email = doc?.from?.email;
    if (!email) return answer('That mail is no longer on EmailBot.');
    const who = doc.from.name || email;
    if (m[1] === 'ni') {
        await setImportanceRule(uid, email, 'low');
        await telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [[{ text: `↩︎ Undo (not important: ${who})`.slice(0, 60), callback_data: `ui:${m[2]}` }]] } }).catch(() => {});
        return answer(`Got it. Mail from ${who} won’t be marked important.`);
    }
    await removeImportanceRule(uid, email);
    await telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [[{ text: '👎 Not important', callback_data: `ni:${m[2]}` }]] } }).catch(() => {});
    return answer('Undone.');
}

// Long-polls Telegram for "/start <code>" messages. Only runs when a bot token is configured.
let polling = false;
function startTelegramBot() {
    if (!telegramToken() || polling) return;
    polling = true;
    let offset = 0;
    (async () => {
        const info = await telegramInfo();
        if (!info.available) { console.warn('[Telegram] bot token set but not valid'); polling = false; return; }
        console.log(`[Telegram] @${info.bot} listening for links`);
        for (;;) {
            try {
                const updates = await telegram('getUpdates', { offset, timeout: 30, allowed_updates: ['message', 'callback_query'] });
                for (const u of updates) {
                    offset = u.update_id + 1;
                    if (u.message) await onTelegramMessage(u.message).catch((err) => console.warn('[Telegram]', err.message));
                    if (u.callback_query) await onTelegramButton(u.callback_query).catch((err) => console.warn('[Telegram]', err.message));
                }
            } catch (err) {
                console.warn('[Telegram] poll:', err.message);
                await new Promise((r) => setTimeout(r, 15000));
            }
        }
    })();
}

module.exports = { pickAlerts, alertNewMail, deliver, vapidKeys, telegramInfo, startTelegramLink, startTelegramBot };
