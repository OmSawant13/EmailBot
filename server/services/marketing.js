// Decides WITHOUT AI whether a mail is marketing: hidden in Noise and never sent to the AI.
// No keyword lists. Only signals that mean the same thing in every inbox and language:
//
//   Looks bulk     Gmail itself filed it under Promotions or Social (checked on real mail:
//                  mass-mail headers alone also match wanted subscriptions, so they don't count).
//   Kept anyway    if the user has shown interest in that sender in any way:
//                  - it's from their own organisation (same email domain as them)
//                  - they have written to that sender (or someone at that company)
//                  - they read most of that sender's mail, or starred any of it
//                  - Gmail marked it Important (Gmail's own priority model)
//                  - the user told us so ("Not noise" / always-put-in-section rules)
//   When in doubt, keep it: hiding one important mail is worse than showing one extra.
const { isPerson } = require('./classifier');

const PUBLIC_MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail|rediffmail)\.[a-z.]+$/i;
const domainOf = (email = '') => (email.split('@')[1] || '').toLowerCase();
const has = (d, label) => (d.labelIds || []).includes(label);

// Marketing = what Gmail itself files under Promotions or Social. Mass-mail headers alone are NOT
// enough: subscriptions the user wants (job alerts, statements, application updates, college
// mailing lists) are mass-sent too, and Gmail files those under Updates / Forums.
const looksBulk = (d) => has(d, 'CATEGORY_PROMOTIONS') || has(d, 'CATEGORY_SOCIAL');

// Per-sender history from everything already synced: how often the user opened / starred it.
function senderStats(docs) {
    const stats = new Map();
    for (const d of docs) {
        const email = (d.from?.email || '').toLowerCase();
        if (!email) continue;
        const s = stats.get(email) || { total: 0, read: 0, starred: 0 };
        s.total++;
        if (!d.unread) s.read++;
        if (d.starred || has(d, 'STARRED')) s.starred++;
        stats.set(email, s);
    }
    return stats;
}

// ctx: { stats, sentTo: Set(emails and company domains), ownDomain, senderRules }
// Returns { drop: boolean, reason }.
function verdict(d, ctx) {
    const email = (d.from?.email || '').toLowerCase();
    const domain = domainOf(email);
    const rule = ctx.senderRules?.[email];
    if (rule) return rule === 'noise' ? { drop: true, reason: 'your rule' } : { drop: false, reason: 'your rule' };
    if (!looksBulk(d)) return { drop: false, reason: 'not bulk' };
    if (isPerson(d)) return { drop: false, reason: 'a person' };
    if (ctx.ownDomain && (domain === ctx.ownDomain || domain.endsWith(`.${ctx.ownDomain}`))) return { drop: false, reason: 'your organisation' };
    if (ctx.sentTo?.has(email) || (!PUBLIC_MAIL.test(domain) && ctx.sentTo?.has(domain))) return { drop: false, reason: 'you wrote to them' };
    if (has(d, 'STARRED') || has(d, 'IMPORTANT')) return { drop: false, reason: 'starred / important' };
    const s = ctx.stats?.get(email);
    if (s && (s.starred > 0 || (s.total >= 2 && s.read / s.total >= 0.5))) return { drop: false, reason: 'you read this sender' };
    return { drop: true, reason: 'bulk, no interest shown' };
}

module.exports = { verdict, senderStats, looksBulk, PUBLIC_MAIL, domainOf };
