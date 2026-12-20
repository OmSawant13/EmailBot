// Attaches the user's authorized Gmail client (req.gmail), and maps Gmail errors to
// responses the client understands. Must run after verifyFirebaseToken.
const { getGmail, forgetConnection, GmailNotConnectedError } = require('../services/gmailAccount');

const notConnected = (res) =>
    res.status(409).json({ code: 'GMAIL_NOT_CONNECTED', error: 'Connect your Gmail account to continue.' });

async function requireGmail(req, res, next) {
    try {
        req.gmail = await getGmail(req.uid);
        next();
    } catch (err) {
        if (err instanceof GmailNotConnectedError) return notConnected(res);
        console.error('[Gmail] load client:', err.message);
        res.status(500).json({ error: 'Could not load your Gmail connection.' });
    }
}

// Use in route catch blocks: `catch (err) { gmailError(req, res, err, 'Could not ...') }`
async function gmailError(req, res, err, fallback) {
    const status = err.code || err.response?.status;
    const reason = err.response?.data?.error || '';
    // Refresh token revoked or expired: forget it so the user is asked to reconnect.
    if (reason === 'invalid_grant' || status === 401) {
        if (await forgetConnection(req.uid).catch(() => false)) return notConnected(res);
        return res.status(503).json({ error: 'Gmail had a hiccup. Please try again.' });
    }
    if (status === 403) {
        const msg = err.message || '';
        const error = /has not been used|disabled/i.test(msg)
            ? 'Gmail API is not enabled for this Google Cloud project.'
            : 'Gmail permission missing. Reconnect Gmail and allow all requested permissions.';
        return res.status(403).json({ code: 'GMAIL_FORBIDDEN', error });
    }
    if (status === 404) return res.status(404).json({ error: 'That mail no longer exists.' });
    console.error('[Gmail]', err.message);
    return res.status(500).json({ error: fallback });
}

module.exports = { requireGmail, gmailError };
