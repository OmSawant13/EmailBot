// Mail content is encrypted before it is stored, so the database alone (a leaked password, a
// backup, someone at the hosting company) never reveals what anyone's mail says.
//   - AES-256-GCM (encrypts and detects tampering), a fresh random IV per value.
//   - The text is compressed first (deflate), so encrypted mail takes about as much space as before.
//   - Key: derived from APP_SECRET (the same secret that already protects Gmail sign-ins).
//     If APP_SECRET is lost, encrypted text can't be read, but it can be re-synced from Gmail.
// Stored form: "enc:v1:<base64 of iv | tag | ciphertext>". Values without that prefix are plain
// (older data) and are returned as they are, so mixed data always reads correctly.
const crypto = require('crypto');
const zlib = require('zlib');

const PREFIX = 'enc:v1:';
// Free text that reveals what a mail says. Dates, flags, sections and sender addresses stay plain:
// the app sorts and filters by them.
const FIELDS = ['subject', 'snippet', 'text', 'attachText', 'gist', 'myReply', 'actionTitle'];

let cachedKey = null;
let cachedFor = null;
function key() {
    const secret = process.env.APP_SECRET || '';
    if (secret.length < 16) throw new Error('APP_SECRET is missing or too short: it encrypts stored mail.');
    if (cachedFor !== secret) {
        cachedKey = crypto.createHash('sha256').update(`emailbot-mail-v1:${secret}`).digest();
        cachedFor = secret;
    }
    return cachedKey;
}

function encrypt(value) {
    if (typeof value !== 'string' || !value || value.startsWith(PREFIX)) return value;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
    const body = Buffer.concat([cipher.update(zlib.deflateRawSync(Buffer.from(value, 'utf8'))), cipher.final()]);
    return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

let warned = false;
function decrypt(value) {
    if (typeof value !== 'string' || !value.startsWith(PREFIX)) return value;
    try {
        const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
        decipher.setAuthTag(raw.subarray(12, 28));
        return zlib.inflateRawSync(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()])).toString('utf8');
    } catch (err) {
        if (!warned) { warned = true; console.warn('[Crypto] could not decrypt stored mail text (APP_SECRET changed?):', err.message); }
        return ''; // unreadable: show nothing rather than crash; a re-sync from Gmail restores it
    }
}

// Copies with the content fields encrypted / decrypted. Other fields are untouched.
function seal(doc) {
    if (!doc || typeof doc !== 'object') return doc;
    let out = null;
    for (const f of FIELDS) {
        if (typeof doc[f] === 'string' && doc[f] && !doc[f].startsWith(PREFIX)) (out ||= { ...doc })[f] = encrypt(doc[f]);
    }
    return out || doc;
}
function open(doc) {
    if (!doc || typeof doc !== 'object') return doc;
    let out = null;
    for (const f of FIELDS) {
        if (typeof doc[f] === 'string' && doc[f].startsWith(PREFIX)) (out ||= { ...doc })[f] = decrypt(doc[f]);
    }
    return out || doc;
}

const isSealed = (v) => typeof v === 'string' && v.startsWith(PREFIX);

module.exports = { seal, open, encrypt, decrypt, isSealed, FIELDS, PREFIX };
