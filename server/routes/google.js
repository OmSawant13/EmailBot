// Connect / disconnect the user's Gmail account.
//   GET  /api/google/status     - { connected, email }
//   POST /api/google/connect    - { url } to send the browser to Google's consent page
//   GET  /api/google/callback   - Google redirects here; we store the refresh token
//   POST /api/google/disconnect - revoke and forget
const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { GMAIL_SCOPES, CLIENT_URL, isConfigured, oauthClient } = require('../config/google');
const { sign, verify } = require('../services/secrets');
const { saveConnection, getStatus, forgetConnection } = require('../services/gmailAccount');

const router = express.Router();

router.get('/google/status', verifyFirebaseToken, async (req, res) => {
    if (!isConfigured()) return res.status(500).json({ error: 'Server is missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.' });
    try {
        res.json(await getStatus(req.uid));
    } catch (err) {
        console.error('[Google] status:', err.message);
        res.status(500).json({ error: 'Could not check Gmail connection.' });
    }
});

router.post('/google/connect', verifyFirebaseToken, (req, res) => {
    try {
        const url = oauthClient().generateAuthUrl({
            access_type: 'offline',
            prompt: 'consent', // always return a refresh token
            include_granted_scopes: true,
            scope: GMAIL_SCOPES,
            login_hint: req.userEmail || undefined,
            state: sign({ uid: req.uid }, 10 * 60 * 1000),
        });
        res.json({ url });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/google/callback', async (req, res) => {
    const back = (status) => res.redirect(`${CLIENT_URL}/?gmail=${status}`);
    const state = verify(req.query.state);
    if (!state?.uid) return back('error');
    if (req.query.error) return back('denied');

    try {
        const { tokens } = await oauthClient().getToken(String(req.query.code || ''));
        const granted = (tokens.scope || '').split(' ');
        if (!GMAIL_SCOPES.every((s) => granted.includes(s))) return back('missing_scopes');
        if (!tokens.refresh_token) return back('error');
        const email = await saveConnection(state.uid, tokens);
        console.log(`[Google] Gmail connected for ${state.uid} (${email})`);
        back('connected');
    } catch (err) {
        console.error('[Google] callback:', err.message);
        back('error');
    }
});

router.post('/google/disconnect', verifyFirebaseToken, async (req, res) => {
    try {
        await forgetConnection(req.uid, { revoke: true });
        res.json({ success: true });
    } catch (err) {
        console.error('[Google] disconnect:', err.message);
        res.status(500).json({ error: 'Could not disconnect Gmail.' });
    }
});

module.exports = router;
