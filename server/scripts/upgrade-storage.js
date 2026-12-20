// One-time storage upgrade (safe to run again: already-upgraded rows are skipped):
//   1. embeddings move from the JSON into the compact pgvector column;
//   2. mail content fields are encrypted (fieldcrypt.js);
// then every changed row is read back and checked against the original, and the table is compacted.
// Only the moved/encrypted fields are written, so concurrent app writes to other fields are kept.
// Uses the owner (direct) connection. Usage: npm run db:upgrade-storage
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');
const { ensureSchema, close, toJson, secureUrl } = require('../services/store');
const crypt = require('../services/fieldcrypt');

const BATCH = 100;
const needsWork = (d) => Array.isArray(d.embedding) || crypt.FIELDS.some((f) => typeof d[f] === 'string' && d[f] && !crypt.isSealed(d[f]));

(async () => {
    await ensureSchema(); // adds the vector extension + column if missing
    const pg = new Client({ connectionString: secureUrl(String(process.env.DATABASE_URL_UNPOOLED).replace(/^"|"$/g, '')) });
    await pg.connect();
    const size = async () => (await pg.query("SELECT pg_total_relation_size('threads') AS b")).rows[0].b;
    try {
        const before = Number(await size());
        let last = ['', ''];
        let changed = 0; let checked = 0; let bad = 0;
        for (;;) {
            const { rows } = await pg.query(
                'SELECT uid, id, data FROM threads WHERE (uid, id) > ($1, $2) ORDER BY uid, id LIMIT $3',
                [last[0], last[1], BATCH],
            );
            if (!rows.length) break;
            last = [rows[rows.length - 1].uid, rows[rows.length - 1].id];
            const todo = rows.filter((r) => needsWork(r.data));
            if (todo.length) {
                const payload = todo.map((r) => {
                    const subset = {};
                    for (const f of crypt.FIELDS) if (typeof r.data[f] === 'string') subset[f] = r.data[f];
                    return { uid: r.uid, id: r.id, set: crypt.seal(subset), emb: Array.isArray(r.data.embedding) ? r.data.embedding : null };
                });
                await pg.query(
                    `UPDATE threads t SET
                         data = (t.data - 'embedding') || (r->'set'),
                         embedding = COALESCE(CASE WHEN jsonb_typeof(r->'emb') = 'array' THEN (r->'emb')::text::vector END, t.embedding),
                         rev = nextval('thread_rev')
                     FROM jsonb_array_elements($1::jsonb) AS r
                     WHERE t.uid = r->>'uid' AND t.id = r->>'id'`,
                    [toJson(payload)],
                );
                changed += todo.length;
                // Read back and compare with the original: decrypted text equal, embedding equal (float32 precision).
                const { rows: after } = await pg.query(
                    "SELECT id, data, embedding::text AS emb FROM threads WHERE uid = $1 AND id = ANY($2::text[])",
                    [todo[0].uid, todo.map((r) => r.id)],
                );
                const byId = new Map(after.map((a) => [a.id, a]));
                for (const r of todo) {
                    const a = byId.get(r.id); checked++;
                    const plain = crypt.open(a.data);
                    const textOk = crypt.FIELDS.every((f) => (typeof r.data[f] === 'string' ? plain[f] === r.data[f].replace(/\u0000/g, '') : true))
                        && crypt.FIELDS.every((f) => !(typeof a.data[f] === 'string' && a.data[f]) || crypt.isSealed(a.data[f]));
                    const v = a.emb ? JSON.parse(a.emb) : null;
                    const embOk = !Array.isArray(r.data.embedding)
                        || (v && v.length === r.data.embedding.length && v.every((x, i) => Math.abs(x - r.data.embedding[i]) < 1e-6) && !('embedding' in a.data));
                    if (!textOk || !embOk) { bad++; if (bad <= 3) console.log(`  mismatch in ${r.id}: text ${textOk} embedding ${embOk}`); }
                }
            }
            process.stdout.write(`\rupgraded ${changed} mail(s)…`);
        }
        console.log(`\nverified ${checked - bad}/${checked} upgraded mails (text decrypts to the original, embedding identical)`);

        // corrections: encrypt their subject too
        const { rows: corr } = await pg.query('SELECT uid, id, data FROM corrections');
        for (const c of corr.filter((x) => needsWork({ ...x.data, embedding: undefined }))) {
            await pg.query('UPDATE corrections SET data = $3::jsonb WHERE uid = $1 AND id = $2', [c.uid, c.id, toJson(crypt.seal(c.data))]);
        }

        const left = (await pg.query("SELECT count(*) FILTER (WHERE data ? 'embedding') AS json_emb, count(*) FILTER (WHERE embedding IS NOT NULL) AS vec FROM threads")).rows[0];
        console.log(`embeddings now in the vector column: ${left.vec} | still in JSON: ${left.json_emb}`);
        await pg.query('VACUUM FULL threads'); // give the space back (brief lock; the app reads from memory)
        const afterSize = Number(await size());
        console.log(`threads table: ${(before / 1048576).toFixed(1)} MB → ${(afterSize / 1048576).toFixed(1)} MB`);
        process.exitCode = bad ? 1 : 0;
    } finally {
        await pg.end();
        await close();
    }
})().catch((err) => { console.error('\nUpgrade failed:', err.message); process.exit(1); });
