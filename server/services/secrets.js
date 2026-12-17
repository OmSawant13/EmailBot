// Encryption for stored refresh tokens + signing for the OAuth `state` parameter.
// Both derive from APP_SECRET (server/.env). Changing APP_SECRET logs every user out of Gmail.
const crypto = require('crypto');

function key(purpose) {
    const secret = process.env.APP_SECRET;
    if (!secret || secret.length < 32) throw new Error('APP_SECRET (32+ chars) missing in server/.env');
    return crypto.createHmac('sha256', secret).update(purpose).digest();
}

// AES-256-GCM. Output: iv.tag.ciphertext (base64url).
function encrypt(plain) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key('token-encryption'), iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map(b => b.toString('base64url')).join('.');
}

function decrypt(payload) {
    const [iv, tag, data] = payload.split('.').map(s => Buffer.from(s, 'base64url'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key('token-encryption'), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

// Signed, expiring value, so the OAuth callback knows which user started the flow.
function sign(obj, ttlMs) {
    const body = Buffer.from(JSON.stringify({ ...obj, exp: Date.now() + ttlMs })).toString('base64url');
    const mac = crypto.createHmac('sha256', key('oauth-state')).update(body).digest('base64url');
    return `${body}.${mac}`;
}

function verify(token) {
    const [body, mac] = String(token || '').split('.');
    if (!body || !mac) return null;
    const expected = crypto.createHmac('sha256', key('oauth-state')).update(body).digest('base64url');
    if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
    const obj = JSON.parse(Buffer.from(body, 'base64url').toString());
    return obj.exp > Date.now() ? obj : null;
}

module.exports = { encrypt, decrypt, sign, verify };
