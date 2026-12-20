// Morning brief: the right counts, the day's plan in time order, and only at the right time.
const test = require('node:test');
const assert = require('node:assert/strict');
const { composeBrief, briefText, briefDue } = require('../services/brief');
const { localDate } = require('../config/time');

const NOW = new Date('2026-12-21T08:05').getTime();
const TODAY = localDate(NOW);
const H = 3600e3;
let n = 0;
const mail = (o = {}) => ({ id: `b${++n}`, subject: 'S', date: NOW - 2 * H, from: { name: 'Org' }, category: 'work', sortedBy: 'ai', unread: true, ...o });
const profile = (o = {}) => ({ sentTo: [], reminders: [], briefPrefs: { on: true, time: '08:00' }, briefSentOn: null, ...o });
const brief = (docs, p = profile()) => composeBrief({ docs, profile: p, now: NOW, today: TODAY, name: 'Om Sawant' });

test('a full day: counts, greeting and summary', () => {
    const b = brief([
        mail({ importance: 'high', gist: 'Your Sem 5 results are out' }),
        mail({ action: true, actionTitle: 'Submit lab report', kind: 'do', due: TODAY }),
        mail({ action: true, actionTitle: 'Pay hostel fee', kind: 'pay', due: localDate(NOW - 864e5 * 2) }),
        mail({ action: true, actionTitle: 'Viva in Lab 2', kind: 'attend', due: TODAY, facts: { time: '14:00', place: 'Lab 2' } }),
        mail({ subject: 'Pay ₹399 to join', risk: { level: 'danger', reasons: ['Asks a fee'] } }),
        mail({ category: 'noise' }), mail({ category: 'noise' }),
    ]);
    assert.equal(b.greeting, 'Good morning, Om');
    assert.equal(b.summary, '1 important update · 1 due today · 1 overdue · 1 thing on your schedule · 1 scam blocked');
    assert.deepEqual(b.important.map((x) => x.title), ['Your Sem 5 results are out']);
    assert.deepEqual(b.dueToday.map((x) => x.title), ['Submit lab report']); // the viva is on the schedule, not "due"
    assert.equal(b.schedule[0].title, 'Viva in Lab 2');
    assert.equal(b.noise, 2);
    assert.equal(b.quiet, false);
});
test('the schedule mixes events and your reminders, in time order', () => {
    const at = (t) => new Date(`${TODAY}T${t}`).getTime();
    const b = brief([mail({ action: true, actionTitle: 'Team sync', kind: 'attend', due: TODAY, facts: { time: '15:00' } })],
        profile({ reminders: [{ id: 'r1', text: 'Call the bank', at: at('11:30') }, { id: 'r2', text: 'Done one', at: at('09:00'), doneAt: NOW }] }));
    assert.deepEqual(b.schedule.map((x) => `${x.time} ${x.title}`), ['11:30 Call the bank', '15:00 Team sync']);
});
test('a quiet day says so, without inventing anything', () => {
    const b = brief([mail({ category: 'noise' })]);
    assert.equal(b.quiet, true);
    assert.equal(b.summary, 'Nothing needs you today.');
    assert.match(briefText(b), /Kept 1 promos/);
});
test('old scams and scams marked safe are not counted', () => {
    const b = brief([mail({ risk: { level: 'danger' }, date: NOW - 30 * H }), mail({ risk: { level: 'danger' }, riskDismissed: true })]);
    assert.equal(b.scams.length, 0);
});
test('the text message lists each part with its items', () => {
    const t = briefText(brief([mail({ importance: 'high', gist: 'Refund issued' }), mail({ action: true, actionTitle: 'Pay rent', kind: 'pay', due: TODAY })]));
    assert.match(t, /☀️ Good morning, Om/);
    assert.match(t, /⭐ Important\n• Refund issued/);
    assert.match(t, /📌 Due today\n• Pay rent/);
});
test('brief time: due at 08:05, not before 08:00, not hours later, once a day, never when off', () => {
    const at = (t) => new Date(`${TODAY}T${t}`).getTime();
    assert.equal(briefDue(profile(), at('08:05')), true);
    assert.equal(briefDue(profile(), at('07:59')), false);
    assert.equal(briefDue(profile(), at('15:00')), false);
    assert.equal(briefDue(profile({ briefSentOn: TODAY }), at('08:05')), false);
    assert.equal(briefDue(profile({ briefPrefs: { on: false, time: '08:00' } }), at('08:05')), false);
    assert.equal(briefDue(profile({ briefPrefs: { on: true, time: '21:30' } }), at('21:40')), true);
});
