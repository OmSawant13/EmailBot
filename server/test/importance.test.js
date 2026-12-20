// "Not important" / "Always important": the user's call beats the AI, per sender.
const test = require('node:test');
const assert = require('node:assert/strict');
const { applyRules, senderKey } = require('../services/importance');
const { attention } = require('../services/overview');
const { pickAlerts } = require('../services/alerts');

const doc = (email, o = {}) => ({ id: email + Math.random(), from: { email }, subject: 'S', ...o });

test('a "never important" sender is decided without the AI', () => {
    const d = doc('news@college.edu', { gist: 'x' });
    const rest = applyRules([d], { 'news@college.edu': 'low' });
    assert.deepEqual(rest, []);
    assert.equal(d.importance, 'low');
    assert.equal(d.gist, null);
    assert.equal(d.importanceBy, 'you');
});
test('an "always important" sender is high; others still go to the AI', () => {
    const boss = doc('Boss@Company.com');
    const other = doc('someone@else.com');
    const rest = applyRules([boss, other], { 'boss@company.com': 'high' });
    assert.equal(boss.importance, 'high');
    assert.deepEqual(rest, [other]);
});
test('sender matching ignores case and spaces', () => {
    assert.equal(senderKey('  Priya.S@Company.COM '), 'priya.s@company.com');
});
test('after "Not important": no Important card and no alert for that sender', () => {
    const now = Date.now();
    const d = doc('news@college.edu', { importance: 'high', date: now - 60e3, unread: true, category: 'study' });
    applyRules([d], { 'news@college.edu': 'low' });
    const today = new Date(now).toISOString().slice(0, 10);
    assert.equal(attention([d], { now, today }).important.length, 0);
    assert.equal(pickAlerts([d], { important: true, due: true, scam: true }, now).length, 0);
});
