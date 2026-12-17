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

const keyPath = path.resolve(__dirname, '..', process.env.GOOGLE_APPLICATION_CREDENTIALS || 'service-account.json');

if (!admin.apps.length) {
    if (!fs.existsSync(keyPath)) {
        throw new Error(`Firebase service account not found at ${keyPath}. Download it from Firebase console > Project settings > Service accounts.`);
    }
    admin.initializeApp({ credential: admin.credential.cert(require(keyPath)) });
}

const db = admin.firestore();
db.settings({ ignoreUndefinedProperties: true });

module.exports = { admin, db };
