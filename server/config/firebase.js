// Firebase Admin: verifies users' ID tokens (Auth) and stores app data (Firestore).
// Credentials come from the service-account file (git-ignored).
const fs = require('fs');
const path = require('path');
const tls = require('tls');
const admin = require('firebase-admin');

// Homebrew Node 26 on macOS can return an empty system CA store while its bundled CAs
// omit the GlobalSign R1 cross-root Google serves; load macOS /etc/ssl/cert.pem if needed.
if (typeof tls.setDefaultCACertificates === 'function'
    && tls.getCACertificates('system').length === 0
    && fs.existsSync('/etc/ssl/cert.pem')) {
    const sysCerts = fs.readFileSync('/etc/ssl/cert.pem', 'utf8')
        .match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
    tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...sysCerts]);
}

function loadServiceAccount() {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (raw && raw.trim()) {
        const trimmed = raw.trim();
        const json = trimmed.startsWith('{') ? trimmed : Buffer.from(trimmed, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        if (typeof parsed.private_key === 'string') parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
        return parsed;
    }
    const candidates = [
        path.resolve(__dirname, '..', process.env.GOOGLE_APPLICATION_CREDENTIALS || 'service-account.json'),
        '/etc/secrets/service-account.json', // Render Secret Files default location
    ];
    for (const p of candidates) {
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
    throw new Error('Firebase service account not found. Set FIREBASE_SERVICE_ACCOUNT env var or place service-account.json in server/.');
}

if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(loadServiceAccount()) });
}

const db = admin.firestore();
db.settings({ ignoreUndefinedProperties: true });

module.exports = { admin, db };
