// Mail content encryption: round trip, tamper detection, and safe reading of old/plain data.
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.APP_SECRET = 'test-secret-0123456789abcdef';
const { seal, open, encrypt, decrypt, isSealed } = require('../services/fieldcrypt');

test('round trip, including Hindi, emoji and long text', () => {
    for (const s of ['Hello', 'Sem 5 result declared — परिणाम घोषित 🎓', 'x'.repeat(50000)]) {
        const e = encrypt(s);
        assert.ok(isSealed(e));
        assert.notEqual(e, s);
        assert.equal(decrypt(e), s);
    }
});
test('the same text encrypts differently each time (random IV)', () => {
    assert.notEqual(encrypt('same'), encrypt('same'));
});
test('only content fields are sealed; dates, flags and addresses stay plain', () => {
    const doc = { id: 'a', subject: 'Offer letter', snippet: 'We are pleased', text: 'Full body', date: 123, category: 'work', from: { email: 'hr@x.com' }, unread: true };
    const s = seal(doc);
    assert.ok(isSealed(s.subject) && isSealed(s.snippet) && isSealed(s.text));
    assert.equal(s.date, 123);
    assert.equal(s.category, 'work');
    assert.deepEqual(s.from, { email: 'hr@x.com' });
    assert.deepEqual(open(s), doc);
    assert.equal(doc.subject, 'Offer letter'); // the original is not modified
});
test('sealing twice does not double-encrypt; plain old data reads as is', () => {
    const once = seal({ text: 'hi' });
    assert.equal(seal(once).text, once.text);
    assert.deepEqual(open({ text: 'plain old text' }), { text: 'plain old text' });
});
test('tampered or wrong-key data is not trusted (empty, no crash)', () => {
    const e = encrypt('secret');
    const tampered = e.slice(0, -4) + (e.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    assert.equal(decrypt(tampered), '');
    process.env.APP_SECRET = 'another-secret-0123456789';
    assert.equal(decrypt(e), '');
    process.env.APP_SECRET = 'test-secret-0123456789abcdef';
    assert.equal(decrypt(e), 'secret');
});
