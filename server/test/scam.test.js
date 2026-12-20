// Scam shield: warn on real tricks, stay quiet on normal mail.
const test = require('node:test');
const assert = require('node:assert/strict');
const { assess } = require('../services/scam');

const ctx = (trusted = [], o = {}) => ({ trusted: new Set(trusted), sentTo: new Set(o.sentTo || []), ownDomain: o.ownDomain || '' });
const PASS = { spf: 'pass', dkim: 'pass', dmarc: 'pass' };
const doc = (email, sec = {}, o = {}) => ({ from: { name: 'X', email }, sec: { auth: PASS, ...sec }, ...o });

test('verified sender asking a fee for an internship: warned', () => {
    const r = assess(doc('hr@qubrik.in', {}, { scamAi: true, scamType: 'fee', scamWhy: 'Asks ₹399 to start an internship' }), ctx());
    assert.equal(r?.level, 'warn');
});
test('verified sender asking for an OTP or password: warned', () => {
    assert.ok(assess(doc('support@shop.in', {}, { scamAi: true, scamType: 'credentials' }), ctx()));
});
test('verified sender, AI says "impersonation" only: not warned (names are noisy)', () => {
    assert.equal(assess(doc('calendar@college.edu', {}, { scamAi: true, scamType: 'impersonation' }), ctx()), null);
});
test('verified platform with personal reply-to and its own tracking link: not warned', () => {
    const d = doc('usr-1@user.luma-mail.com', { replyToFree: 'organiser@gmail.com', linkMismatch: { shown: 'google.com', real: 'luma.link' } });
    assert.equal(assess(d, ctx()), null);
});
test('Gmail could not verify the sender (DMARC fail): warned', () => {
    const d = doc('billing@paypal.com', { auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail' } });
    assert.equal(assess(d, ctx(['paypal.com']))?.level, 'warn');
});
test('unverified + AI says fee scam: danger', () => {
    const d = doc('jobs@hire-now.xyz', { auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail' } }, { scamAi: true, scamType: 'fee' });
    assert.equal(assess(d, ctx())?.level, 'danger');
});
test('look-alike of a domain you trust: warned', () => {
    const d = doc('security@paypa1.com', { auth: { spf: 'none', dkim: 'none', dmarc: 'none' } });
    assert.ok(assess(d, ctx(['paypal.com'])));
});
test('unverified sender whose link goes to the same brand: no link warning', () => {
    const d = doc('news@luma-mail.com', { auth: { spf: 'none', dkim: 'none', dmarc: 'none' }, linkMismatch: { shown: 'google.com', real: 'luma.link' } });
    assert.equal(assess(d, ctx()), null);
});
test('your own organisation with no hard evidence: never warned', () => {
    const d = doc('dean@college.edu', { replyToFree: 'dean.personal@gmail.com', auth: { spf: 'none', dkim: 'none', dmarc: 'none' } });
    assert.equal(assess(d, ctx(['college.edu'], { ownDomain: 'college.edu' })), null);
});
test('a normal verified newsletter: never warned', () => {
    assert.equal(assess(doc('news@medium.com'), ctx()), null);
});
