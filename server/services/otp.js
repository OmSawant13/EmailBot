// One-time codes (OTP / verification / sign-in codes). They stay in Noise — useless after minutes —
// but while fresh (CODE_TTL) the app shows the code with a Copy button. Codes are never sent
// outside the app (no push, no Telegram, no brief): a leaked chat must not leak your logins.
const OTP_SUBJECT = /\b(otp|one[- ]time (pass(word|code))|verification code|verify your (email|account)|login code|security code|sign[- ]in code|passcode)\b/i;
const CODE_TTL = 20 * 60 * 1000;
const KEYWORD = /\b(otp|one[- ]time|code|passcode|password|pin)\b/gi;
const NEAR = 45; // a code sits within this many characters of the word "code"/"OTP"

// Text without things that look like codes but aren't: email addresses, links, dates, times.
const clean = (s) => String(s || '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+|\[\S*\]/g, ' ')
    .replace(/\b\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ');

// Returns { code } or null. Picks the digit group (4–8 digits, or "G-123456") closest to an OTP word.
function extractOtp({ subject = '', text = '', snippet = '' } = {}) {
    const s = clean(`${subject}\n${(text || snippet).slice(0, 1200)}`);
    const keys = [...s.matchAll(KEYWORD)].map((m) => m.index);
    if (!keys.length) return null;
    let best = null;
    for (const m of s.matchAll(/\b(?:[A-Z]-)?\d{4,8}\b/g)) {
        const raw = m[0];
        const digits = raw.replace(/^[A-Z]-/, '');
        if (digits.length === 4 && /^(19|20)\d{2}$/.test(digits) && !/\b(code|otp|pin)\W{0,4}$/i.test(s.slice(Math.max(0, m.index - 12), m.index))) continue; // a year, unless right after "code:"
        const dist = Math.min(...keys.map((k) => Math.abs(k - m.index)));
        if (dist > NEAR) continue;
        if (!best || dist < best.dist) best = { code: raw, dist };
    }
    return best ? { code: best.code } : null;
}

// Who the code is from: the sender's name, or the subject when the name is just an address.
function serviceOf(from = {}, subject = '') {
    const name = String(from.name || '').replace(/^.*\bon behalf of\s+/i, '').trim();
    if (name && !name.includes('@')) return name.slice(0, 40);
    return String(subject || '').replace(/[:\-–]?\s*\b\d{4,8}\b/, '').trim().slice(0, 40) || 'a sign-in';
}

const isOtpMail = (d) => OTP_SUBJECT.test(d.subject || '');

module.exports = { extractOtp, serviceOf, isOtpMail, OTP_SUBJECT, CODE_TTL };
