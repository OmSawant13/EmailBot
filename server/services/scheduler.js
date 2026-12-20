// Background clock (every minute, for every user):
//   - snoozed mail whose time has come returns to the inbox (unread, on top of Today)
//   - scheduled mail whose time has come is sent (it waits as a Gmail draft until then)
//   - "waiting on reply" is refreshed every few hours
// Gmail has no snooze or scheduled-send API, so EmailBot does it itself.
const store = require('./store');
const { getGmail, forgetConnection } = require('./gmailAccount');
const { applyAction, sendDraft, sendMessage, isAuthError } = require('./gmail');
const { refreshWaiting } = require('./waiting');
const { notify } = require('./live');
const { briefDue, sendBrief } = require('./brief');
const { deliver } = require('./alerts');

const TICK_MS = 60 * 1000;
const WAITING_EVERY = 6 * 60 * 60 * 1000;
let running = false;

async function forUser(uid) {
    const profile = await store.getProfile(uid);
    const now = Date.now();
    const snoozed = (await store.listMirror(uid, { inboxOnly: false, fields: ['snoozeUntil', 'subject'] }))
        .filter((d) => d.snoozeUntil && d.snoozeUntil <= now);
    const dueSends = (profile.scheduled || []).filter((s) => s.sendAt <= now);
    const waitingStale = now - (profile.waitingAt || 0) > WAITING_EVERY;

    // Morning brief: once a day at the user's time (default 08:00), to push + Telegram.
    if (profile.setup?.state === 'done' && briefDue(profile, now)) {
        await sendBrief(uid, profile, deliver).catch((err) => console.warn('[Brief]', err.message));
        notify(uid, 'brief', {});
    }

    // Reminders: fire on time, in the app (alert + desktop notification) and, if asked, by email to yourself.
    const dueReminders = profile.reminders.filter((r) => !r.doneAt && !r.firedAt && r.at <= now);
    if (dueReminders.length) {
        for (const r of dueReminders) r.firedAt = now;
        await store.updateProfile(uid, { reminders: profile.reminders });
        notify(uid, 'reminder', { items: dueReminders.map((r) => ({ id: r.id, text: r.text, at: r.at, threadId: r.threadId, subject: r.subject })) });
        const toEmail = dueReminders.filter((r) => r.email);
        const rec = toEmail.length ? await store.getGmailRecord(uid) : null;
        if (rec?.email) {
            const gm = await getGmail(uid);
            for (const r of toEmail) {
                await sendMessage(gm, {
                    to: rec.email,
                    subject: `⏰ Reminder: ${r.text}`,
                    body: `${r.text}\n\n${r.subject ? `About: ${r.subject}\n\n` : ''}Set in EmailBot for ${new Date(r.at).toLocaleString('en-IN', { timeZone: process.env.TZ || 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}.`,
                }).catch((err) => { if (isAuthError(err)) throw err; console.warn('[Reminder] email failed:', err.message); });
            }
        }
    }
    if (!snoozed.length && !dueSends.length && !waitingStale) return;
    if (!(await store.getGmailRecord(uid))) return;
    const gmail = await getGmail(uid);

    if (snoozed.length) {
        await applyAction(gmail, snoozed.map((d) => d.id), 'inbox');
        await applyAction(gmail, snoozed.map((d) => d.id), 'unread');
        await store.patchThreads(uid, snoozed.map((d) => d.id), { snoozeUntil: null, inInbox: true, unread: true, wokeAt: now });
        notify(uid, 'snooze-woke', { items: snoozed.map((d) => ({ id: d.id, subject: d.subject })) });
    }
    if (dueSends.length) {
        const sent = [];
        for (const s of dueSends) {
            try {
                await sendDraft(gmail, s.draftId);
                sent.push(s.draftId);
            } catch (err) {
                if (isAuthError(err)) throw err;
                console.warn('[Scheduled] send failed:', err.message);
                sent.push(s.draftId); // draft deleted or invalid: drop it; it stays visible in Drafts if it exists
            }
        }
        const left = (profile.scheduled || []).filter((s) => !sent.includes(s.draftId));
        await store.updateProfile(uid, { scheduled: left });
        notify(uid, 'scheduled-sent', { count: sent.length });
    }
    if (waitingStale) await refreshWaiting(uid, gmail).catch((err) => { if (isAuthError(err)) throw err; });
}

async function tick() {
    if (running) return;
    running = true;
    try {
        for (const uid of await store.allUserIds()) {
            await forUser(uid).catch(async (err) => {
                if (isAuthError(err)) await forgetConnection(uid).catch(() => {});
                else console.warn('[Scheduler]', uid.slice(0, 6), err.message);
            });
        }
    } finally {
        running = false;
    }
}

function start() {
    setInterval(tick, TICK_MS);
    setTimeout(tick, 15000);
}

module.exports = { start, tick };
