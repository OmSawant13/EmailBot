// "Write with AI" (see services/writer.js). Drafts only: nothing is ever sent from here.
//   POST /api/ai/write   { instruction, mode, to, subject, context } -> { options: [{ style, subject, body }] }
//   POST /api/ai/refine  { body, subject, how, mode, context }       -> { subject, body }
const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { aiAvailable } = require('../config/ai');
const { writeDrafts, refineDraft, HOW } = require('../services/writer');

const router = express.Router();
const auth = [verifyFirebaseToken];
const MODES = new Set(['new', 'reply', 'forward']);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
// The sign-off name: the person's name only, without profile extras like "(BTech CSE 2024-28)" or "| Acme".
const nameOf = (req) => {
    const raw = req.userName && !req.userName.startsWith('[') && !req.userName.includes('@') ? req.userName : '';
    return raw.replace(/\s*[([{].*$/, '').replace(/\s*[|•·–-]\s.*$/, '').trim().slice(0, 60);
};

// A small per-user limit: each request is a large AI call.
const recent = new Map(); // uid -> timestamps
function tooMany(uid) {
    const now = Date.now();
    const list = (recent.get(uid) || []).filter((t) => now - t < 60_000);
    list.push(now);
    recent.set(uid, list);
    return list.length > 15;
}

function guard(req, res) {
    if (tooMany(req.uid)) { res.status(429).json({ error: 'That’s a lot of drafts in a minute. Wait a moment and try again.' }); return false; }
    if (!aiAvailable()) { res.status(503).json({ error: 'The AI is busy right now. Try again in a minute.' }); return false; }
    return true;
}

router.post('/ai/write', auth, async (req, res) => {
    const instruction = str(req.body?.instruction, 1000).trim();
    const mode = MODES.has(req.body?.mode) ? req.body.mode : 'new';
    if (!instruction) return res.status(400).json({ error: 'Say what the email should be about.' });
    if (!guard(req, res)) return;
    try {
        const options = await writeDrafts({
            instruction, mode, to: str(req.body?.to, 300), subject: str(req.body?.subject, 200), context: str(req.body?.context, 4000), name: nameOf(req),
        });
        res.json({ options });
    } catch (err) {
        console.warn('[Writer]', err.message);
        res.status(err.busy ? 503 : 502).json({ error: err.busy ? err.message : 'Couldn’t write drafts right now. Try again.' });
    }
});

router.post('/ai/refine', auth, async (req, res) => {
    const body = str(req.body?.body, 6000).trim();
    const how = req.body?.how;
    if (!body || !HOW[how]) return res.status(400).json({ error: 'Bad request' });
    if (!guard(req, res)) return;
    try {
        res.json(await refineDraft({
            body, how, subject: str(req.body?.subject, 200), mode: MODES.has(req.body?.mode) ? req.body.mode : 'new', context: str(req.body?.context, 4000), name: nameOf(req),
        }));
    } catch (err) {
        console.warn('[Writer]', err.message);
        res.status(err.busy ? 503 : 502).json({ error: err.busy ? err.message : 'Couldn’t rewrite it right now. Try again.' });
    }
});

module.exports = router;
module.exports.nameOf = nameOf;
