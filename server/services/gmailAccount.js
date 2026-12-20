// Links a signed-in user to their Gmail account and hands out authorized Gmail clients.
// Stored per user in store.js: { email, refreshToken (encrypted), scope, connectedAt }
const { google } = require('googleapis');
const { oauthClient } = require('../config/google');
const { encrypt, decrypt } = require('./secrets');
const store = require('./store');

class GmailNotConnectedError extends Error {}

const clients = new Map(); // uid -> gmail client (googleapis refreshes access tokens itself)

async function saveConnection(uid, tokens) {
    const auth = oauthClient();
    auth.setCredentials(tokens);
    const gmail = google.gmail({ version: 'v1', auth });
    const { data } = await gmail.users.getProfile({ userId: 'me' });

    await store.setGmailRecord(uid, {
        email: data.emailAddress,
        refreshToken: encrypt(tokens.refresh_token),
        scope: tokens.scope || '',
        connectedAt: Date.now(),
    });
    clients.delete(uid);
    return data.emailAddress;
}

async function getStatus(uid) {
    const gmail = await store.getGmailRecord(uid);
    return gmail?.refreshToken ? { connected: true, email: gmail.email } : { connected: false };
}

async function getGmail(uid) {
    if (clients.has(uid)) return clients.get(uid);
    const stored = await store.getGmailRecord(uid);
    if (!stored?.refreshToken) throw new GmailNotConnectedError('Gmail not connected');

    const auth = oauthClient();
    auth.setCredentials({ refresh_token: decrypt(stored.refreshToken) });
    const gmail = google.gmail({ version: 'v1', auth });
    gmail.connectedEmail = stored.email;
    clients.set(uid, gmail);
    return gmail;
}

// True unless Google confirms the refresh token is dead. Network trouble counts as "still valid".
async function stillValid(stored) {
    try {
        const auth = oauthClient();
        auth.setCredentials({ refresh_token: decrypt(stored.refreshToken) });
        const { token } = await auth.getAccessToken();
        return Boolean(token);
    } catch (err) {
        return !/invalid_grant|invalid_token|unauthorized_client/i.test(`${err?.response?.data?.error || ''} ${err?.message || ''}`);
    }
}

// Called when Google rejects the refresh token (user revoked access, password change, ...).
// Automatic calls double-check with Google first, so a passing error never disconnects anyone.
// Returns true if the connection was really removed.
async function forgetConnection(uid, { revoke = false } = {}) {
    clients.delete(uid);
    const stored = await store.getGmailRecord(uid);
    if (!revoke && stored?.refreshToken && await stillValid(stored)) {
        console.warn(`[Gmail] ${uid.slice(0, 6)}…: an error looked like lost access, but the connection still works. Keeping it.`);
        return false;
    }
    if (revoke && stored?.refreshToken) {
        await oauthClient().revokeToken(decrypt(stored.refreshToken)).catch(() => {});
    }
    await store.setGmailRecord(uid, null);
    return true;
}

module.exports = { saveConnection, getStatus, getGmail, forgetConnection, GmailNotConnectedError };
