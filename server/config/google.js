// Google OAuth for Gmail access, done on the server so we get a refresh token.
// The browser only ever sees the Google consent page, never a token.
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { google } = require('googleapis');

const GMAIL_SCOPES = [
    'https://www.googleapis.com/auth/gmail.modify', // read, label, archive, trash, mark read
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/gmail.compose', // drafts
];

const PORT = process.env.PORT || 3001;
const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/api/google/callback`;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
const CREDENTIALS_FILE = path.join(__dirname, '..', 'credentials.json');

function loadCredentials() {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        dotenv.config({ path: path.join(__dirname, '..', '.env'), override: true, quiet: true });
    }
    if ((!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) && fs.existsSync(CREDENTIALS_FILE)) {
        try {
            const raw = JSON.parse(fs.readFileSync(CREDENTIALS_FILE, 'utf8'));
            const cfg = raw.web || raw.installed || raw;
            if (cfg.client_id && cfg.client_secret) {
                process.env.GOOGLE_CLIENT_ID = cfg.client_id;
                process.env.GOOGLE_CLIENT_SECRET = cfg.client_secret;
            }
        } catch { /* ignore malformed file */ }
    }
}

function isConfigured() {
    loadCredentials();
    return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function oauthClient() {
    if (!isConfigured()) {
        throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing in server/.env');
    }
    return new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, REDIRECT_URI);
}

module.exports = { GMAIL_SCOPES, REDIRECT_URI, CLIENT_URL, isConfigured, oauthClient };
