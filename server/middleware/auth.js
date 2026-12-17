// Verifies the Firebase ID token from the "Authorization: Bearer <token>" header.
// On success, attaches the verified identity to the request so each user only ever
// touches their own data (per-user history, correct signature, etc.).
const { admin } = require('../config/firebase');

async function verifyFirebaseToken(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (!token) {
        return res.status(401).json({ error: 'Authentication required. Please log in again.' });
    }

    try {
        const decoded = await admin.auth().verifyIdToken(token);
        req.uid = decoded.uid;
        req.userEmail = decoded.email || null;
        req.userName = decoded.name || decoded.email || '[Your Name]';
        next();
    } catch (e) {
        console.error('[Auth] Token verification failed:', e.message);
        return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    }
}

module.exports = { verifyFirebaseToken };
