// One-time copy of the old local SQLite store (server/.data/store.sqlite) into Neon Postgres.
// Copies users, threads and corrections exactly; running it again overwrites with the same data.
// Uses the DIRECT connection (DATABASE_URL_UNPOOLED). The SQLite file is only read, never changed.
// Usage: npm run db:copy-sqlite
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { Client } = require('pg');
const { ensureSchema, close, toJson, secureUrl } = require('../services/store');

const FILE = path.join(__dirname, '..', '.data', 'store.sqlite');
const BATCH = 100;

(async () => {
    const lite = new DatabaseSync(FILE, { readOnly: true });
    await ensureSchema();
    const pg = new Client({ connectionString: secureUrl(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL) });
    await pg.connect();
    try {
        const users = lite.prepare('SELECT uid, data FROM users').all();
        for (const u of users) {
            await pg.query(
                `INSERT INTO users (uid, data, rev) VALUES ($1, $2::jsonb, 1)
                 ON CONFLICT (uid) DO UPDATE SET data = EXCLUDED.data, rev = users.rev + 1`,
                [u.uid, toJson(JSON.parse(u.data))],
            );
        }
        console.log(`users: ${users.length}`);

        const threads = lite.prepare('SELECT uid, id, date, in_inbox, from_email, data FROM threads').all();
        for (let i = 0; i < threads.length; i += BATCH) {
            const rows = threads.slice(i, i + BATCH).map((t) => ({ uid: t.uid, id: t.id, date: Number(t.date) || 0, inbox: Boolean(t.in_inbox), from: t.from_email || '', data: JSON.parse(t.data) }));
            await pg.query(
                `INSERT INTO threads (uid, id, date, in_inbox, from_email, data)
                 SELECT r->>'uid', r->>'id', (r->>'date')::bigint, (r->>'inbox')::boolean, r->>'from', r->'data'
                 FROM jsonb_array_elements($1::jsonb) AS r
                 ON CONFLICT (uid, id) DO UPDATE SET date = EXCLUDED.date, in_inbox = EXCLUDED.in_inbox,
                     from_email = EXCLUDED.from_email, data = EXCLUDED.data, rev = nextval('thread_rev')`,
                [toJson(rows)],
            );
            process.stdout.write(`\rthreads: ${Math.min(i + BATCH, threads.length)}/${threads.length}`);
        }
        console.log('');

        const corrections = lite.prepare('SELECT uid, id, at, data FROM corrections').all();
        for (const c of corrections) {
            await pg.query(
                `INSERT INTO corrections (uid, id, at, data) VALUES ($1, $2, $3, $4::jsonb)
                 ON CONFLICT (uid, id) DO UPDATE SET at = EXCLUDED.at, data = EXCLUDED.data`,
                [c.uid, c.id, Number(c.at), toJson(JSON.parse(c.data))],
            );
        }
        console.log(`corrections: ${corrections.length}`);

        // Check: same counts per user, and a sample of mails identical field by field.
        let ok = true;
        for (const { uid } of users) {
            const want = lite.prepare('SELECT COUNT(*) AS n FROM threads WHERE uid = ?').get(uid).n;
            const got = Number((await pg.query('SELECT COUNT(*) AS n FROM threads WHERE uid = $1', [uid])).rows[0].n);
            console.log(`  ${uid.slice(0, 6)}…: sqlite ${want} → neon ${got} ${want === got ? '✓' : '✗'}`);
            if (want !== got) ok = false;
        }
        const sample = lite.prepare('SELECT uid, id, data FROM threads ORDER BY random() LIMIT 200').all();
        // JSONB stores object keys in its own order, so compare with keys sorted at every level.
        const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
            ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
        let same = 0;
        for (const t of sample) {
            const { rows } = await pg.query('SELECT data FROM threads WHERE uid = $1 AND id = $2', [t.uid, t.id]);
            if (rows[0] && JSON.stringify(canon(rows[0].data)) === JSON.stringify(canon(JSON.parse(toJson(JSON.parse(t.data)))))) same++;
        }
        console.log(`sample check: ${same}/${sample.length} mails identical`);
        if (same !== sample.length) ok = false;
        console.log(ok ? 'Copy verified.' : 'Copy has differences: check above.');
        process.exitCode = ok ? 0 : 1;
    } finally {
        await pg.end();
        await close();
    }
})().catch((err) => { console.error('Copy failed:', err.message); process.exit(1); });
