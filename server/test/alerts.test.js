// Alerts: ping for what matters, once, and never for old mail, noise or scams-as-tasks.
const test = require('node:test');
const assert = require('node:assert/strict');
const { pickAlerts } = require('../services/alerts');
const { localDate } = require('../config/time');

const NOW = new Date('2026-12-20T10:00').getTime();
const TODAY = localDate(NOW);
const TOMORROW = localDate(NOW + 864e5);
const ALL = { important: true, due: true, scam: true };
let n = 0;
const mail = (o = {}) => ({ id: `a${++n}`, subject: 'Subject', date: NOW - 10 * 60 * 1000, from: { name: 'Sender' }, category: 'work', ...o });
const kinds = (docs, prefs = ALL) => pickAlerts(docs, prefs, NOW).map((a) => a.kind);

test('important new mail alerts, with its one-line gist', () => {
    const a = pickAlerts([mail({ importance: 'high', gist: 'Your Sem 5 results are out' })], ALL, NOW);
    assert.equal(a.length, 1);
    assert.match(a[0].title, /Sem 5 results are out/);
});
test('a task due today or tomorrow alerts; next week does not', () => {
    assert.deepEqual(kinds([mail({ action: true, actionTitle: 'Pay fee', due: TODAY })]), ['due']);
    assert.deepEqual(kinds([mail({ action: true, actionTitle: 'Submit', due: TOMORROW })]), ['due']);
    assert.deepEqual(kinds([mail({ action: true, actionTitle: 'Later', due: '2026-12-28' })]), []);
});
test('a likely scam alerts as a scam, never as important or due', () => {
    assert.deepEqual(kinds([mail({ risk: { level: 'danger', reasons: ['Asks a fee'] }, importance: 'high', action: true, due: TODAY })]), ['scam']);
});
test('a scam the user marked safe does not alert', () => {
    assert.deepEqual(kinds([mail({ risk: { level: 'danger' }, riskDismissed: true })]), []);
});
test('each mail alerts once', () => {
    assert.deepEqual(kinds([mail({ importance: 'high', alertedAt: NOW - 1000 })]), []);
});
test('old mail never alerts (no flood after a long sync)', () => {
    assert.deepEqual(kinds([mail({ importance: 'high', date: NOW - 13 * 60 * 60 * 1000 })]), []);
    assert.deepEqual(kinds([mail({ action: true, due: TODAY, date: NOW - 3 * 60 * 60 * 1000 })]), []);
});
test('important news rated late (AI was busy) still alerts within 12 hours', () => {
    assert.deepEqual(kinds([mail({ importance: 'high', date: NOW - 5 * 60 * 60 * 1000 })]), ['important']);
});
test('normal mail and ordinary noise never alert; important news misfiled in Noise does', () => {
    assert.deepEqual(kinds([mail({ importance: 'low', category: 'noise' }), mail({ importance: 'normal' }), mail({})]), []);
    assert.deepEqual(kinds([mail({ importance: 'high', category: 'noise' })]), ['important']);
});
test('a one-time code never alerts, whatever it was rated', () => {
    assert.deepEqual(kinds([mail({ importance: 'high', category: 'noise', otp: { code: '123456' } })]), []);
});
test('done or held tasks never alert as due', () => {
    assert.deepEqual(kinds([mail({ action: true, due: TODAY, actionDone: true }), mail({ action: true, due: TODAY, heldAction: {} })]), []);
});
test('switched-off kinds stay quiet', () => {
    const docs = [mail({ importance: 'high' }), mail({ action: true, due: TODAY })];
    assert.deepEqual(kinds(docs, { important: false, due: true, scam: true }), ['due']);
    assert.deepEqual(kinds(docs, { important: false, due: false, scam: false }), []);
});
test('a burst is capped at 5 alerts', () => {
    assert.equal(pickAlerts(Array.from({ length: 9 }, () => mail({ importance: 'high' })), ALL, NOW).length, 5);
});
