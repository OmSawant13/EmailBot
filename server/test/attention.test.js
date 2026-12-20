// The attention policy: what Today shows (Needs you, Important, Waiting on you, Done).
// Every rule here has a "should show" and a "must not show" case.
const test = require('node:test');
const assert = require('node:assert/strict');
const { attention } = require('../services/overview');

const TODAY = '2026-12-20';
const NOW = new Date(`${TODAY}T10:00`).getTime();
const DAY = 864e5;
let n = 0;
// A task-shaped mail, read by the AI, from a company system unless overridden.
const mail = (o = {}) => ({
    id: `m${++n}`, subject: o.title || 'Subject', date: NOW - DAY, from: { name: 'Sender', email: 'noreply@org.com' },
    category: 'work', sortedBy: 'ai', unread: true, ...o,
    ...(o.title ? { action: o.action ?? true, actionTitle: o.title } : {}),
});
const run = (docs, sentTo) => attention(docs, { now: NOW, today: TODAY, sentTo: new Set(sentTo || []) });
const ids = (list) => list.map((d) => d.id);

// ---------------------------------------------------------------- Needs you: overdue
test('a manager\'s task 2 days overdue still shows (person: up to 14 days)', () => {
    const d = mail({ title: 'Send the Q4 deck', kind: 'do', due: '2026-12-18', isPerson: true, from: { name: 'Manager', email: 'boss@company.com' } });
    const r = run([d]);
    assert.deepEqual(ids(r.action), [d.id]);
    assert.equal(r.action[0].horizon, 'overdue');
});
test('a person\'s task 15 days overdue moves to history', () => {
    assert.equal(run([mail({ title: 'Old ask', kind: 'do', due: '2026-12-05', isPerson: true })]).action.length, 0);
});
test('a system deadline: 3 days overdue shows, 5 days does not', () => {
    const recent = mail({ title: 'Submit form', kind: 'do', due: '2026-12-17' });
    const old = mail({ title: 'Pay fee', kind: 'pay', due: '2026-12-15' });
    assert.deepEqual(ids(run([recent, old]).action), [recent.id]);
});
test('an event that already happened is not overdue, it is over', () => {
    assert.equal(run([mail({ title: 'Interview at 11', kind: 'attend', due: '2026-12-19' })]).action.length, 0);
});
test('a keyword guess is never overdue', () => {
    assert.equal(run([mail({ title: 'Do it', kind: 'do', due: '2026-12-19', sortedBy: 'keywords', isPerson: true, recipients: 1 })]).action.length, 0);
});

// ---------------------------------------------------------------- Needs you: what qualifies
test('marketing, offers and noise never become tasks', () => {
    const docs = [mail({ title: 'Sale ends today', kind: 'offer', due: TODAY }), mail({ title: 'Deal', kind: 'do', due: TODAY, category: 'noise' })];
    assert.equal(run(docs).action.length, 0);
});
test('a likely scam never becomes a task', () => {
    const docs = [mail({ title: 'Pay ₹399', kind: 'pay', due: TODAY, risk: { level: 'danger' } }), mail({ title: 'x', kind: 'do', due: TODAY, heldAction: { action: true } })];
    assert.equal(run(docs).action.length, 0);
});
test('a ticked task is gone', () => {
    assert.equal(run([mail({ title: 'Done one', kind: 'do', due: TODAY, actionDone: true })]).action.length, 0);
});
test('a keyword guess from a bulk sender is not shown; from a person writing to you it is', () => {
    const bulk = mail({ title: '1 in 25 decks convert', kind: 'do', due: '2026-12-25', sortedBy: 'keywords' });
    const person = mail({ title: 'Can you review this by Tuesday?', kind: 'reply', due: '2026-12-22', sortedBy: 'keywords', isPerson: true, recipients: 1 });
    assert.deepEqual(ids(run([bulk, person]).action), [person.id]);
});
test('info with a date only shows within 2 days of it', () => {
    const soon = mail({ title: 'Timetable out', kind: 'read', due: '2026-12-21' });
    const far = mail({ title: 'Holiday list', kind: 'read', due: '2026-12-26' });
    assert.deepEqual(ids(run([soon, far]).action), [soon.id]);
});
test('a task with no date shows for 7 days, then drops off', () => {
    const fresh = mail({ title: 'Reply to recruiter', kind: 'reply', date: NOW - 2 * DAY });
    const stale = mail({ title: 'Reply to old thread', kind: 'reply', date: NOW - 8 * DAY });
    assert.deepEqual(ids(run([fresh, stale]).action), [fresh.id]);
});

// ---------------------------------------------------------------- horizons and order
test('horizons: today, this week, later', () => {
    const r = run([mail({ title: 'A', kind: 'do', due: TODAY }), mail({ title: 'B', kind: 'do', due: '2026-12-24' }), mail({ title: 'C', kind: 'do', due: '2027-01-10' })]);
    assert.deepEqual(r.action.map((d) => d.horizon), ['today', 'week', 'later']);
});
test('score: a payment outranks info; a person outranks a mass mail', () => {
    const r = run([
        mail({ title: 'FYI notice', kind: 'read', due: '2026-12-21' }),
        mail({ title: 'Pay rent', kind: 'pay', due: '2026-12-21' }),
    ]);
    const s = Object.fromEntries(r.action.map((d) => [d.actionTitle, d.score]));
    assert.ok(s['Pay rent'] > s['FYI notice']);
    const p = run([
        mail({ title: 'Send report', kind: 'do', due: '2026-12-22', isPerson: true, recipients: 1, from: { email: 'a@x.com' } }),
        mail({ title: 'Submit survey', kind: 'do', due: '2026-12-22', bulk: true, recipients: 300, from: { email: 'b@y.com' } }),
    ]);
    const ps = Object.fromEntries(p.action.map((d) => [d.actionTitle, d.score]));
    assert.ok(ps['Send report'] > ps['Submit survey']);
});

// ---------------------------------------------------------------- duplicates
test('the same ask from two addresses of one company shows once (newest kept)', () => {
    const older = mail({ title: 'Submit Jolly Healthcare assignment', kind: 'do', due: '2026-12-22', date: NOW - 3 * DAY, from: { email: 'student@updates.internshala.com' } });
    const newer = mail({ title: 'Submit Jolly Healthcare assignment', kind: 'do', due: '2026-12-22', date: NOW - DAY, from: { email: 'student@internshala.com' } });
    const r = run([older, newer]);
    assert.deepEqual(ids(r.action), [newer.id]);
    assert.equal(r.action[0].repeats, 2);
});
test('two different people on gmail.com with similar asks are both kept', () => {
    const a = mail({ title: 'Send the project report', kind: 'do', due: '2026-12-22', from: { email: 'riya@gmail.com' } });
    const b = mail({ title: 'Send the project report', kind: 'do', due: '2026-12-22', from: { email: 'amit@gmail.com' } });
    assert.equal(run([a, b]).action.length, 2);
});

// ---------------------------------------------------------------- Important
test('important news shows (unread up to 7 days), even when it asks nothing', () => {
    const d = mail({ subject: 'Result Declaration – Semester 5', importance: 'high', gist: 'Your Sem 5 results are out', date: NOW - 5 * DAY });
    assert.deepEqual(ids(run([d]).important), [d.id]);
});
test('important news you opened leaves after 3 days; "Got it" hides it at once', () => {
    const opened = mail({ subject: 'Offer letter', importance: 'high', unread: false, date: NOW - 4 * DAY });
    const acked = mail({ subject: 'Refund issued', importance: 'high', importantAck: NOW });
    assert.equal(run([opened, acked]).important.length, 0);
});
test('normal/low mail is never "Important"; scams and one-time codes never either', () => {
    const docs = [mail({ subject: 'Weekly digest', importance: 'normal' }), mail({ subject: 'Big sale', importance: 'low', category: 'noise' }),
        mail({ subject: 'Pay to join', importance: 'high', risk: { level: 'danger' } }),
        mail({ subject: 'Your OTP', importance: 'high', category: 'noise', otp: { code: '123456' } })];
    assert.equal(run(docs).important.length, 0);
});
test('an important mail misfiled in Noise is rescued, marked fromNoise', () => {
    const d = mail({ subject: 'Your exam result', importance: 'high', gist: 'Your Sem 5 results are out', category: 'noise' });
    const r = run([d]);
    assert.deepEqual(ids(r.important), [d.id]);
    assert.equal(r.important[0].fromNoise, true);
});
test('a mail already shown as a task is not repeated under Important', () => {
    const d = mail({ title: 'Accept VTT offer by Friday', kind: 'do', due: '2026-12-22', importance: 'high' });
    const r = run([d]);
    assert.equal(r.action.length, 1);
    assert.equal(r.important.length, 0);
});

// ---------------------------------------------------------------- Waiting on you
test('waiting on you: a person wrote to you, recently, and you have not answered', () => {
    const yes = mail({ subject: 'Quick question', isPerson: true, recipients: 1, kind: 'reply' });
    const list = mail({ subject: 'Invitation: mentoring session', isPerson: true, recipients: 16, kind: 'attend' });
    const replied = mail({ subject: 'Re: plan', isPerson: true, recipients: 1, lastFromMe: true });
    const old = mail({ subject: 'Hello', isPerson: true, recipients: 1, date: NOW - 20 * DAY });
    const invite = mail({ subject: 'Invitation', isPerson: true, recipients: 2, kind: 'attend' });
    assert.deepEqual(ids(run([yes, list, replied, old, invite]).people), [yes.id]);
});

// ---------------------------------------------------------------- Done
test('done recently keeps ticked tasks for 14 days', () => {
    const recent = mail({ title: 'A', kind: 'do', actionDone: true, actionDoneAt: NOW - 2 * DAY });
    const old = mail({ title: 'B', kind: 'do', actionDone: true, actionDoneAt: NOW - 20 * DAY });
    assert.deepEqual(ids(run([recent, old]).done), [recent.id]);
});
