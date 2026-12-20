// AI evaluation: runs the real models on labelled mails and prints a score per area.
// Usage: npm run eval   (needs GROQ_API_KEY; uses a little of the daily budget)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { rateImportance } = require('../services/importance');
const { aiBatch } = require('../services/classifier');
const { assess } = require('../services/scam');
// What the user actually sees: the AI's opinion + technical checks. Eval mails are treated as verified
// by Gmail (SPF/DKIM/DMARC pass), like real mail from these senders.
const VERIFIED = { auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' } };
const CTX = { trusted: new Set(['univ.edu']), sentTo: new Set(), ownDomain: 'univ.edu' };
const { importance, classify } = require('./cases');

const SECTIONS = [
    { id: 'work', name: 'Work', description: 'job, office, clients, colleagues' },
    { id: 'study', name: 'Study', description: 'college, courses, exams, assignments' },
    { id: 'money', name: 'Money', description: 'bank, bills, payments, refunds' },
    { id: 'people', name: 'People', description: 'personal messages from people' },
];
const line = (ok, name, got) => console.log(`${ok ? '  ✔' : '  ✖'} ${name}${ok ? '' : `  → got ${got}`}`);

(async () => {
    let pass = 0; let total = 0;

    console.log('\nImportance (should be high / must not be high)');
    const docs = importance.map(([, m], i) => ({ id: `i${i}`, date: Date.now(), ...m }));
    const rated = await rateImportance(docs);
    importance.forEach(([want], i) => {
        const got = rated.get(`i${i}`)?.importance || 'none';
        const ok = want === 'high' ? got === 'high' : got !== 'high';
        pass += ok; total++;
        line(ok, `${want === 'high' ? 'HIGH ' : 'not high'}  ${docs[i].subject}`, got);
    });

    console.log('\nClassifier (dates from the sent day, tasks, scams)');
    const batch = classify.map((c, i) => ({ id: `c${i}`, date: new Date(c.sent).getTime(), ...c.mail }));
    const out = await aiBatch(batch, SECTIONS, [], null, { ownDomain: 'univ.edu' }); // as in production: the reader's own domain
    classify.forEach((c, i) => {
        const r = out[i] || {};
        const e = c.expect;
        const bad = [];
        if ('due' in e && r.due !== e.due) bad.push(`due ${r.due}`);
        if ('action' in e && r.action !== e.action) bad.push(`action ${r.action}`);
        if ('kind' in e && r.kind !== e.kind) bad.push(`kind ${r.kind}`);
        if ('scam' in e && Boolean(r.scam) !== e.scam) bad.push(`scam ${r.scam}`);
        if ('scamType' in e && r.scamType !== e.scamType) bad.push(`type ${r.scamType}`);
        if ('warned' in e) {
            const warning = assess({ ...batch[i], sec: VERIFIED, scamAi: r.scam, scamType: r.scamType, scamWhy: r.scamWhy }, CTX);
            if (Boolean(warning) !== e.warned) bad.push(`warning ${warning ? warning.level : 'none'} (AI scam=${r.scam}, type=${r.scamType})`);
        }
        if (e.notFutureDue && r.action && r.due && r.due >= '2026-12-19') bad.push(`due ${r.due}`);
        const ok = !bad.length;
        pass += ok; total++;
        line(ok, c.name, bad.join(', '));
    });

    const pct = Math.round((pass / total) * 100);
    console.log(`\nScore: ${pass}/${total} (${pct}%)\n`);
    process.exit(pct >= 90 ? 0 : 1);
})().catch((err) => { console.error('Eval failed:', err.message); process.exit(1); });
