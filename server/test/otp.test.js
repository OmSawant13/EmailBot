// One-time codes: read the right number, never a phone number, year or address digits.
const test = require('node:test');
const assert = require('node:assert/strict');
const { extractOtp, serviceOf, isOtpMail } = require('../services/otp');

const code = (subject, text) => extractOtp({ subject, text })?.code ?? null;

test('real formats from a real inbox', () => {
    assert.equal(code('Netflix: your sign-in code', 'Enter this code to sign in 5380 Enter the code above on your device. This code will expire in 15 minutes.'), '5380');
    assert.equal(code('Your Air Suvidha 2.0 OTP: 525277', 'Your one-time password is: 525277 It is valid for 10 minutes. Do not share this OTP. Ministry of Health | Helpline 1075'), '525277');
    assert.equal(code('IndiGo BluChip account email verification code', 'Thanks for verifying your student@college.edu account! Your code is: 474324 Sincerely'), '474324');
    assert.equal(code('OTP for IndiGo BluChip', '440739 is your One Time Password. Do not share this OTP with anyone.'), '440739');
    assert.equal(code('Placecom: Email Verification OTP', 'Dear Aarav, Your email verification code is 469816, Please do not share this code.'), '469816');
});
test('prefixed codes (G-123456)', () => {
    assert.equal(code('Google verification code', 'G-482913 is your Google verification code.'), 'G-482913');
});
test('not a helpline, a year, a date or digits inside an email address', () => {
    assert.equal(code('Your OTP', 'Call our helpline anytime on weekdays and weekends at number 18001234 for help with anything else at all.'), null);
    assert.equal(code('Verification code', 'Use the link sent on 2026-12-20 to verify user123456@mail.com'), null);
    assert.equal(code('Login code', 'Valid till 10:45. © 2026 Company'), null);
});
test('only one-time-code mails are treated as codes', () => {
    assert.equal(isOtpMail({ subject: 'Your OTP for login' }), true);
    assert.equal(isOtpMail({ subject: 'Order #482913 shipped' }), false);
});
test('the service name is readable', () => {
    assert.equal(serviceOf({ name: 'Microsoft on behalf of IndiGo BluChip' }), 'IndiGo BluChip');
    assert.equal(serviceOf({ name: 'no-reply@civilaviation.gov.in' }, 'Your Air Suvidha 2.0 OTP: 525277'), 'Your Air Suvidha 2.0 OTP');
    assert.equal(serviceOf({ name: 'Netflix' }), 'Netflix');
});

const { attention } = require('../services/overview');
const { pickAlerts } = require('../services/alerts');
test('a code shows for 20 minutes, then it is only Noise; it never alerts', () => {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const fresh = { id: 'c1', subject: 'OTP', category: 'noise', date: now - 5 * 60e3, otp: { code: '525277', service: 'Air Suvidha' } };
    const old = { id: 'c2', subject: 'OTP', category: 'noise', date: now - 21 * 60e3, otp: { code: '111111', service: 'X' } };
    const r = attention([fresh, old], { now, today });
    assert.deepEqual(r.codes.map((c) => c.code), ['525277']);
    assert.equal(r.codes[0].expiresAt, fresh.date + 20 * 60e3);
    assert.equal(pickAlerts([fresh], { important: true, due: true, scam: true }, now).length, 0);
});
