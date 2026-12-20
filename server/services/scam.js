// Scam / phishing shield. Works on any inbox: no list of banks or brands.
//
// Two kinds of evidence are combined, so one weak hint never raises an alarm on its own:
//   - technical: Gmail's sender check (DMARC/SPF/DKIM), a name that claims another domain,
//     a lookalike of a domain this person normally gets verified mail from, replies going to
//     a personal address, links whose visible text hides a different destination;
//   - the AI's reading of the mail (it already reads it to sort it) for the classic tricks:
//     fees for job offers, "account/KYC blocked", prizes, requests for OTP/password/payment.
// Result per mail: null, { level: 'warn' } ("be careful") or { level: 'danger' } ("likely scam").

const PUBLIC_MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|ymail|icloud|me|aol|proton|protonmail|rediffmail|zoho|gmx|mail)\.[a-z.]+$/i;
// Second-level labels used under country codes (co.in, ac.uk, gov.au…): a structural rule, not a brand list.
const SECOND_LEVEL = new Set(['co', 'ac', 'gov', 'org', 'net', 'edu', 'nic', 'res', 'gen', 'firm', 'ind', 'com', 'ltd', 'plc', 'mil']);

function regDomain(host = '') {
    const parts = String(host).toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    const tld = parts[parts.length - 1];
    const sld = parts[parts.length - 2];
    return (tld.length === 2 && SECOND_LEVEL.has(sld) ? parts.slice(-3) : parts.slice(-2)).join('.');
}
const label = (domain) => domain.split('.')[0] || '';
const hostOf = (url) => { try { return new URL(/^https?:/i.test(url) ? url : `http://${url}`).hostname; } catch { return ''; } };
const domainOfEmail = (email = '') => regDomain(String(email).split('@')[1] || '');
const emailIn = (s = '') => (String(s).match(/[^\s<>"',;]+@[^\s<>"',;]+\.[a-z]{2,}/i) || [])[0] || '';

// ---------------------------------------------------------------- raw signals (per mail, from Gmail data)
const DOMAIN_TEXT = /^(https?:\/\/)?(www\.)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i;
const ANCHOR = /<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

function linkSignals(html = '') {
    let mismatch = null;
    let ipLink = false;
    for (const m of String(html).matchAll(ANCHOR)) {
        const href = m[1].trim();
        if (!/^https?:/i.test(href)) continue;
        const realHost = hostOf(href);
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(realHost)) ipLink = true;
        const text = m[2].replace(/<[^>]*>/g, '').replace(/&nbsp;|\s+/g, ' ').trim();
        if (!mismatch && DOMAIN_TEXT.test(text)) {
            const shown = regDomain(hostOf(text));
            const real = regDomain(realHost);
            if (shown && real && shown !== real) mismatch = { shown, real };
        }
    }
    return { mismatch, ipLink };
}

// Computed when a thread is fetched; stored on the mirror doc as `sec`.
function rawSignals(messages = []) {
    const inbound = messages.filter((m) => !m.labelIds?.includes('SENT'));
    const m = inbound[0];
    if (!m) return null;
    const fromDomain = domainOfEmail(m.from?.email);
    // A display name like "support@bank.com" or "Bank.com Support" that names a different domain.
    // Only real-looking domains count: an email address, or name.tld with a 3+ letter name
    // ("PayPal.com", "support@bank.com"), not "B.Tech" or "Dr.Shubhra".
    const rawName = String(m.from?.name || '');
    const nameToken = (rawName.match(/[\w.+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+/i) || rawName.match(/\b[a-z0-9-]{3,}(\.[a-z0-9-]{2,})*\.(com|net|org|in|co|io|ai|app|me|info|biz|xyz|online|site|top|live|shop|store|bank|support|help|security|uk|us)\b/i) || [])[0] || '';
    const nameDomain = nameToken ? regDomain(nameToken.includes('@') ? nameToken.split('@')[1] : nameToken) : '';
    const replyTo = emailIn(m.replyTo);
    const replyDomain = domainOfEmail(replyTo);
    const links = inbound.slice(-2).map((x) => linkSignals(x.html)).reduce((a, b) => ({
        mismatch: a.mismatch || b.mismatch, ipLink: a.ipLink || b.ipLink,
    }), { mismatch: null, ipLink: false });
    return {
        auth: m.auth || null,
        nameDomain: nameDomain && nameDomain !== fromDomain && !PUBLIC_MAIL.test(nameDomain) ? nameDomain : null,
        replyToFree: replyTo && replyDomain !== fromDomain && PUBLIC_MAIL.test(replyDomain) && !PUBLIC_MAIL.test(fromDomain) ? replyTo : null,
        linkMismatch: links.mismatch,
        ipLink: links.ipLink,
    };
}

// ---------------------------------------------------------------- context (what is normal for this person)
// Domains this person gets *verified* mail from (twice or more), writes to, or belongs to.
function trustContext(docs, { sentTo = [], ownEmail = '' } = {}) {
    const counts = new Map();
    for (const d of docs) {
        const a = d.sec?.auth;
        if (!a || !(a.dmarc === 'pass' || a.dkim === 'pass')) continue;
        const dom = domainOfEmail(d.from?.email);
        if (dom && !PUBLIC_MAIL.test(dom)) counts.set(dom, (counts.get(dom) || 0) + 1);
    }
    const trusted = new Set([...counts].filter(([, n]) => n >= 5).map(([dom]) => dom));
    const sent = new Set(sentTo.map((e) => String(e).toLowerCase()));
    for (const e of sent) { const dom = e.includes('@') ? domainOfEmail(e) : regDomain(e); if (dom && !PUBLIC_MAIL.test(dom)) trusted.add(dom); }
    const ownDomain = domainOfEmail(ownEmail);
    if (ownDomain && !PUBLIC_MAIL.test(ownDomain)) trusted.add(ownDomain);
    return { trusted, sentTo: sent, ownDomain };
}

// ---------------------------------------------------------------- lookalike domains
const fold = (s) => s.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/[0]/g, 'o').replace(/[1l|]/g, 'i').replace(/3/g, 'e').replace(/5/g, 's').replace(/[-_]/g, '');
function editDistance(a, b) {
    if (Math.abs(a.length - b.length) > 1) return 2;
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
    }
    return dp[a.length][b.length];
}
function lookalike(dom, trusted) {
    if (!dom || trusted.has(dom) || PUBLIC_MAIL.test(dom)) return null;
    const mine = label(dom);
    for (const t of trusted) {
        const theirs = label(t);
        if (theirs.length < 4 || mine === theirs) continue;
        if (fold(mine) === fold(theirs)) return t; // paypa1 / rnicrosoft
        if (theirs.length >= 6 && editDistance(mine, theirs) === 1) return t; // one letter changed
        if (mine.split('-').includes(theirs)) return t; // brand-support, secure-brand
    }
    return null;
}

// ---------------------------------------------------------------- verdict
const LOSS_TYPES = new Set(['fee', 'credentials', 'redirect']);
function assess(doc, ctx) {
    const s = doc.sec || {};
    const email = String(doc.from?.email || '').toLowerCase();
    const dom = domainOfEmail(email);
    const strong = [];
    const weak = [];

    if (s.auth?.dmarc === 'fail') strong.push(`Gmail couldn't confirm this really came from ${dom}. The sender may be faked.`);
    else if (s.auth?.spf === 'fail' && s.auth?.dkim !== 'pass') weak.push(`Gmail couldn't fully confirm the sender ${dom}.`);
    // "Fireflies.ai Notetaker" sending through a verified account is a tool, not a fake. It's only a strong sign
    // when the sender isn't verified, or the name claims a site you normally get mail from.
    if (s.nameDomain) {
        const msg = `The name says ${s.nameDomain}, but it was sent from ${dom}.`;
        if (s.auth?.dmarc !== 'pass' || ctx.trusted.has(s.nameDomain)) strong.push(msg); else weak.push(msg);
    }
    const look = lookalike(dom, ctx.trusted);
    if (look) strong.push(`${dom} looks like ${look}, which you normally get mail from, but it is a different address.`);
    if (s.replyToFree) weak.push(`Replies would go to a personal address (${s.replyToFree}), not to ${dom}.`);
    // A click-tracking link of the sender's own platform (luma-mail.com -> luma.link) is normal, not a trick.
    const brand = (x) => (regDomain(x) || x || '').split('.')[0].split('-')[0];
    if (s.linkMismatch && brand(s.linkMismatch.real) !== brand(dom)) weak.push(`A link shows ${s.linkMismatch.shown} but actually opens ${s.linkMismatch.real}.`);
    if (s.ipLink) weak.push('A link opens a bare number address instead of a website name.');
    // The AI's opinion alone is noisy (names, notetakers, prize payouts). When Gmail verified the sender,
    // it only counts for tricks where you lose money or access: a fee, your OTP/password, or pay to a
    // personal account. Unverified senders: any scam type counts.
    const verified = s.auth?.dmarc === 'pass' || s.auth?.dkim === 'pass';
    const aiCounts = doc.scamAi && (!verified || LOSS_TYPES.has(doc.scamType));
    const ai = aiCounts ? (doc.scamWhy || 'It reads like a common scam.') : null;
    // Verified mail with only small quirks (personal reply-to, odd links) is how many real platforms send.
    if (verified && !strong.length && !ai) return null;

    // Your own organisation, someone you write to, or a verified sender you hear from often:
    // only hard proof of faking counts.
    const known = (ctx.ownDomain && dom === ctx.ownDomain) || ctx.sentTo.has(email) || (verified && ctx.trusted.has(dom));
    if (known && !strong.length) return null;

    let level = null;
    if ((strong.length && ai) || strong.length >= 2 || (ai && weak.length)) level = 'danger';
    else if (ai || strong.length || weak.length >= 2) level = 'warn';
    if (!level) return null;
    return { level, reasons: [...(ai ? [ai] : []), ...strong, ...weak].slice(0, 4) };
}

module.exports = { rawSignals, trustContext, assess, regDomain, lookalike, PUBLIC_MAIL };
