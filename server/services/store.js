// Data store on Neon Postgres (schema: server/db/schema.sql).
//   users        profile: gmail link, sections, rules, settings     (JSONB per user)
//   threads      mirror of the user's mail: summary, text, embedding, section, task flags (JSONB per mail)
//   corrections  mails the user moved by hand (few-shot examples for the sorter)
//
// Connections (Neon guidance): the app's queries go through the POOLED url (DATABASE_URL);
// the schema is applied over the DIRECT url (DATABASE_URL_UNPOOLED).
//
// Speed: the database is across the network, but the app reads a user's whole mailbox many
// times (Today, counts, alerts). So each process keeps a write-through copy in memory:
//   - profiles, and every mail WITHOUT its heavy fields (text, embedding, attachment text);
//   - embeddings separately (getVectors), loaded once.
// Heavy fields are read from Postgres only when asked for. Writes go to both. Changes made by
// another process (the MCP server) are picked up through the `rev` counters, at most every 30 s.
const fs = require('fs');
const path = require('path');
const { Pool, Client } = require('pg');
const { db: firestoreDb } = require('../config/firebase');
const crypt = require('./fieldcrypt'); // mail content is stored encrypted (see fieldcrypt.js)

const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
const HEAVY = ['text', 'embedding', 'attachText'];
const VECTOR_KEYS = ['embedding', 'category', 'date', 'inInbox', 'sortedBy', 'classifiedVersion'];
const FRESH_MS = 30 * 1000; // how often a process checks for changes made by other processes
const LIGHT_SQL = `data - '${HEAVY.join("' - '")}'`;

// ---------------------------------------------------------------- connection
// Neon's URLs say sslmode=require; pg treats that as verify-full (certificate checked). Say so
// explicitly: same security, and no deprecation warning on every start.
const secureUrl = (url) => String(url || '').replace(/sslmode=(require|prefer|verify-ca)\b/, 'sslmode=verify-full');
let pool = null;
function db() {
    if (!pool) {
        if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set (server/.env). Run `neon env pull --file server/.env -s postgres`.');
        pool = new Pool({ connectionString: secureUrl(process.env.DATABASE_URL), max: 6, idleTimeoutMillis: 30000, connectionTimeoutMillis: 20000 });
        pool.on('error', (err) => console.warn('[DB] idle client error:', err.message)); // never crash on a dropped idle connection
    }
    return pool;
}

let schemaReady = null;
async function ensureSchema() {
    if (!schemaReady) {
        schemaReady = (async () => {
            // The owner connection (direct). The app's own role can only read/write rows, so if there is
            // no owner URL we skip this and expect `npm run db:migrate` to have been run.
            if (!process.env.DATABASE_URL_UNPOOLED) return;
            const c = new Client({ connectionString: secureUrl(process.env.DATABASE_URL_UNPOOLED) });
            await c.connect();
            try { await c.query(SCHEMA); } finally { await c.end(); }
        })().catch((err) => { schemaReady = null; throw err; });
    }
    return schemaReady;
}

const counts = { queries: 0, retries: 0 };
// A dropped connection, or Neon restarting / waking its compute, fails one query: retry it twice.
// Real errors (bad SQL, permissions, quota exceeded) are not retried.
const TRANSIENT_CODES = new Set(['57P01', '57P02', '57P03', '08000', '08001', '08003', '08004', '08006', '53300']);
const TRANSIENT = /Connection terminated|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EAI_AGAIN|ENOTFOUND|terminating connection|server closed the connection|connection error|timeout exceeded when trying to connect/i;
const isTransient = (err) => TRANSIENT_CODES.has(err.code) || TRANSIENT.test(err.message || '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function q(text, params) {
    await ensureSchema();
    for (let attempt = 0; ; attempt++) {
        counts.queries++;
        try {
            return await db().query(text, params);
        } catch (err) {
            if (attempt >= 2 || !isTransient(err)) throw err;
            counts.retries++;
            await sleep(400 * (attempt + 1) ** 2);
        }
    }
}

// Neon suspends an idle database (free plan: after 5 min) and that saves compute hours. So the
// checks for changes made by OTHER processes only run while someone is using the app (an API
// request in the last few minutes); background work with nothing new touches the database not at all.
const ACTIVE_MS = 5 * 60 * 1000;
let activeUntil = 0;
const touch = () => { activeUntil = Date.now() + ACTIVE_MS; };
const keepFresh = () => { activeUntil = Infinity; }; // short-lived tools (MCP): always check
const shouldCheck = (checkedAt) => Date.now() < activeUntil && Date.now() - checkedAt > FRESH_MS;
const stats = () => ({ ...counts });

// JSON for a patch: a field set to undefined means "remove it" (as before), stored as null.
// Postgres JSONB can't hold the NUL character (\u0000), which mail text occasionally contains: drop it.
const toJson = (obj) => JSON.stringify(obj, (k, v) => (v === undefined ? null : typeof v === 'string' && v.includes('\u0000') ? v.replace(/\u0000/g, '') : v));
const light = (doc) => { const out = { ...doc }; for (const k of HEAVY) delete out[k]; return out; };
const withNulls = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v === undefined ? null : v]));

// ---------------------------------------------------------------- users
const users = new Map(); // uid -> { data, rev, checkedAt }
const userLocks = new Map(); // uid -> promise chain (profile writes are read-modify-write)

async function loadUser(uid) {
    const { rows } = await q('SELECT data, rev FROM users WHERE uid = $1', [uid]);
    const entry = rows[0] ? { data: rows[0].data, rev: Number(rows[0].rev), checkedAt: Date.now() } : null;
    if (entry) users.set(uid, entry);
    return entry;
}

// One-time best-effort Firestore import when a user has no row yet (only with FIRESTORE_IMPORT=1).
let firestorePausedUntil = 0;
async function importFromFirestore(uid) {
    if (process.env.FIRESTORE_IMPORT !== '1' || !firestoreDb || Date.now() < firestorePausedUntil) return null;
    try {
        const snap = await firestoreDb.collection('users').doc(uid).get();
        if (!snap.exists) return null;
        const raw = snap.data() || {};
        const senderRules = {};
        for (const [k, v] of Object.entries(raw.senderRules || {})) senderRules[k.replace(/%2E/g, '.')] = v;
        return {
            gmail: raw.gmail?.refreshToken ? { email: raw.gmail.email, refreshToken: raw.gmail.refreshToken, scope: raw.gmail.scope || '', connectedAt: Date.now() } : undefined,
            sections: raw.sections || null,
            sectionsVersion: raw.sectionsVersion || 0,
            persona: raw.persona || null,
            senderRules,
            setup: raw.setup || { state: 'none' },
        };
    } catch {
        firestorePausedUntil = Date.now() + 15 * 60 * 1000; // quota or offline: stay local for a while
        return null;
    }
}

async function getUserRaw(uid) {
    let entry = users.get(uid);
    if (entry && shouldCheck(entry.checkedAt)) {
        // Another process may have changed it: a tiny check, a reload only if it did.
        const { rows } = await q('SELECT rev FROM users WHERE uid = $1', [uid]);
        if (rows[0] && Number(rows[0].rev) !== entry.rev) entry = await loadUser(uid);
        else entry.checkedAt = Date.now();
    }
    if (!entry) entry = await loadUser(uid);
    if (entry) return entry.data;
    const imported = await importFromFirestore(uid);
    if (imported) { await writeUser(uid, imported); return imported; }
    return {};
}

// Writes only the top-level fields that changed (`delta`), merged inside Postgres, so updating
// e.g. historyId sends a few bytes instead of the whole profile. `full` is the new profile for
// this process's copy. A field set to undefined is stored as null (= removed).
async function writeUser(uid, full, delta = full) {
    const json = toJson(delta);
    const { rows } = await q(
        `INSERT INTO users (uid, data, rev) VALUES ($1, $2::jsonb, 1)
         ON CONFLICT (uid) DO UPDATE SET data = users.data || EXCLUDED.data, rev = users.rev + 1
         RETURNING rev`,
        [uid, json],
    );
    const known = users.get(uid);
    // If another process changed the row since we read it, reload rather than trust our copy.
    if (known && Number(rows[0].rev) !== known.rev + 1) { await loadUser(uid); }
    else users.set(uid, { data: withNulls(full), rev: Number(rows[0].rev), checkedAt: Date.now() });
    knownUids.add(uid);
}

// Profile changes are read-modify-write: one at a time per user, so two quick updates
// (e.g. a sync and a settings change) never overwrite each other.
function saveUserPatch(uid, patcher) {
    const run = (userLocks.get(uid) || Promise.resolve()).then(async () => {
        const cur = await getUserRaw(uid);
        const next = patcher(cur);
        // Send only what changed (compared by value), plus removals.
        const delta = {};
        for (const k of new Set([...Object.keys(cur), ...Object.keys(next)])) {
            if (JSON.stringify(cur[k]) !== JSON.stringify(next[k])) delta[k] = next[k] === undefined ? null : next[k];
        }
        if (Object.keys(delta).length) await writeUser(uid, next, delta);
        return next;
    });
    userLocks.set(uid, run.catch(() => {}));
    return run;
}

// ---------------------------------------------------------------- gmail account record
async function getGmailRecord(uid) {
    return (await getUserRaw(uid)).gmail || null;
}

async function setGmailRecord(uid, gmail) {
    await saveUserPatch(uid, (cur) => {
        const next = { ...cur };
        if (gmail) next.gmail = gmail;
        else delete next.gmail;
        return next;
    });
}

// ---------------------------------------------------------------- profile
async function getProfile(uid) {
    const data = await getUserRaw(uid);
    return {
        sections: data.sections || null,
        sectionsVersion: data.sectionsVersion || 0,
        persona: data.persona || null,
        senderRules: data.senderRules || {},
        importanceRules: data.importanceRules || {}, // sender email -> 'high' | 'low' (the user's own call)
        setup: data.setup || { state: 'none' },
        subsections: data.subsections || {}, // { sectionId: [{ id, name, description, centroid }] }
        sentTo: data.sentTo || [], // addresses + company domains the user has written to (marketing filter)
        sentToAt: data.sentToAt || 0,
        backfillAt: data.backfillAt || 0,
        lastSyncAt: data.lastSyncAt || 0,
        resolvedAt: data.resolvedAt || 0, // last daily auto-finish check
        scamCheck: data.scamCheck || 0, // version of the one-time scam re-check already run
        historyId: data.historyId || null, // where the last Gmail change check stopped (survives restarts)
        alertPrefs: { important: true, due: true, scam: true, ...(data.alertPrefs || {}) }, // what to alert about
        displayName: data.displayName || '', // for "Good morning, <name>" when the app isn't open
        briefPrefs: { on: true, time: '08:00', ...(data.briefPrefs || {}) }, // morning brief
        briefSentOn: data.briefSentOn || null, // 'YYYY-MM-DD' of the last brief sent
        push: data.push || [], // browser push subscriptions [{ endpoint, keys, addedAt, label }]
        telegram: data.telegram || null, // { chatId, name, linkedAt }
        telegramLink: data.telegramLink || null, // { code, expires } while linking
        dueCheck: data.dueCheck || 0, // version of the one-time due-date repair already run
        noiseCheck: data.noiseCheck || 0, // version of the one-time Noise importance re-check
        reminders: data.reminders || [], // [{ id, text, at, threadId, subject, email, firedAt, doneAt }]
        scheduled: data.scheduled || [], // [{ draftId, sendAt, to, subject }]
        waiting: data.waiting || [], waitingAt: data.waitingAt || 0, waitingDismissed: data.waitingDismissed || [],
    };
}

async function updateProfile(uid, fields) {
    await saveUserPatch(uid, (cur) => ({
        ...cur,
        ...fields,
        senderRules: fields.senderRules ? { ...(cur.senderRules || {}), ...fields.senderRules } : (cur.senderRules || {}),
    }));
}

async function setSenderRule(uid, email, sectionId) {
    await saveUserPatch(uid, (cur) => ({ ...cur, senderRules: { ...(cur.senderRules || {}), [email]: sectionId } }));
}

async function removeSenderRule(uid, email) {
    await saveUserPatch(uid, (cur) => {
        const senderRules = { ...(cur.senderRules || {}) };
        delete senderRules[email];
        return { ...cur, senderRules };
    });
}

// Every user id, kept in memory (the background loops ask every minute). New sign-ups are added
// as their profile is written; a full re-read happens at most every 10 minutes while the app is in use.
const knownUids = new Set();
let uidsLoadedAt = 0;
async function allUserIds() {
    if (!uidsLoadedAt || (Date.now() < activeUntil && Date.now() - uidsLoadedAt > 10 * 60 * 1000)) {
        const { rows } = await q('SELECT uid FROM users');
        for (const r of rows) knownUids.add(r.uid);
        uidsLoadedAt = Date.now();
    }
    return [...knownUids];
}

async function usersInState(state) {
    const { rows } = await q("SELECT uid FROM users WHERE data->'setup'->>'state' = $1", [state]);
    return rows.map((r) => r.uid);
}

// ---------------------------------------------------------------- threads (light copy in memory)
const mail = new Map(); // uid -> { docs: Map(id -> light doc), rev, checkedAt, sorted: array|null }

async function mailOf(uid) {
    let m = mail.get(uid);
    if (!m) {
        const { rows } = await q(`SELECT id, ${LIGHT_SQL} AS d, rev FROM threads WHERE uid = $1`, [uid]);
        m = { docs: new Map(), rev: 0, checkedAt: Date.now(), sorted: null };
        for (const r of rows) { m.docs.set(r.id, crypt.open(r.d)); m.rev = Math.max(m.rev, Number(r.rev)); }
        mail.set(uid, m);
    } else if (shouldCheck(m.checkedAt)) {
        // Pick up rows other processes changed since we last looked (our own writes come back too; harmless).
        m.checkedAt = Date.now();
        const { rows } = await q(`SELECT id, ${LIGHT_SQL} AS d, rev FROM threads WHERE uid = $1 AND rev > $2`, [uid, m.rev]);
        for (const r of rows) { m.docs.set(r.id, crypt.open(r.d)); m.rev = Math.max(m.rev, Number(r.rev)); }
        if (rows.length) {
            m.sorted = null;
            await refreshVectors(uid, rows.map((r) => r.id)); // only the changed mails' embeddings, not all
            if (texts.has(uid)) {
                const { rows: tr } = await q("SELECT id, data->'text' AS text, data->'attachText' AS \"attachText\" FROM threads WHERE uid = $1 AND id = ANY($2::text[])", [uid, rows.map((r) => r.id)]);
                textCacheUpdate(uid, tr.map((r) => ({ id: r.id, ...crypt.open({ text: r.text ?? undefined, attachText: r.attachText ?? undefined }) })));
            }
        }
    }
    return m;
}

// Mail text for search, kept in memory once something asks for it (decrypted once, not per search).
// Freed after TEXT_IDLE_MS without use; kept current by our writes and by the change check.
const TEXT_KEYS = ['text', 'attachText'];
const TEXT_IDLE_MS = 30 * 60 * 1000;
const texts = new Map(); // uid -> { map: Map(id -> { text, attachText }), usedAt }
async function textsOf(uid) {
    let t = texts.get(uid);
    if (!t) {
        const { rows } = await q("SELECT id, data->'text' AS text, data->'attachText' AS \"attachText\" FROM threads WHERE uid = $1", [uid]);
        t = { map: new Map(rows.map((r) => [r.id, crypt.open({ text: r.text ?? undefined, attachText: r.attachText ?? undefined })])), usedAt: Date.now() };
        texts.set(uid, t);
    }
    t.usedAt = Date.now();
    return t.map;
}
function textCacheUpdate(uid, docs) {
    const t = texts.get(uid);
    if (!t) return;
    for (const d of docs) {
        if (!TEXT_KEYS.some((k) => k in d)) continue;
        const cur = t.map.get(d.id) || {};
        t.map.set(d.id, { ...cur, ...Object.fromEntries(TEXT_KEYS.filter((k) => k in d).map((k) => [k, d[k] ?? undefined])) });
    }
}
setInterval(() => { for (const [uid, t] of texts) if (Date.now() - t.usedAt > TEXT_IDLE_MS) texts.delete(uid); }, 5 * 60 * 1000).unref();

const sortedDocs = (m) => (m.sorted ||= [...m.docs.values()].sort((a, b) => (Number(b.date) || 0) - (Number(a.date) || 0)));

function projectFields(doc, fields) {
    if (!fields) return doc;
    const out = { id: doc.id };
    for (const f of fields) if (doc[f] !== undefined) out[f] = doc[f];
    return out;
}

// Full docs (with text and embedding), straight from Postgres.
async function getThreadDocs(uid, ids) {
    const map = new Map();
    if (!ids.length) return map;
    const { rows } = await q(`SELECT id, data, ${EMB_SQL} AS emb FROM threads WHERE uid = $1 AND id = ANY($2::text[])`, [uid, ids]);
    for (const r of rows) map.set(r.id, withEmbedding(crypt.open(r.data), r.emb));
    return map;
}

// Docs from memory (light fields, plus text if asked): no database round trip. For search and Ask.
async function getCachedDocs(uid, ids, { text = false } = {}) {
    const m = await mailOf(uid);
    const t = text ? await textsOf(uid) : null;
    const out = new Map();
    for (const id of ids) {
        const d = m.docs.get(id);
        if (d) out.set(id, t ? { ...d, ...(t.get(id) || {}) } : d);
    }
    return out;
}

// Writes merge into what's stored (same as before: new fields win, the rest is kept).
const MERGED = "(threads.data - 'embedding') || EXCLUDED.data";
const UPSERT = `
    INSERT INTO threads (uid, id, date, in_inbox, from_email, data, embedding, rev)
    SELECT $1, x->>'id', COALESCE((x->>'date')::bigint, 0), COALESCE((x->>'inInbox')::boolean, false),
           COALESCE(x->'from'->>'email', ''), x - 'embedding',
           CASE WHEN jsonb_typeof(x->'embedding') = 'array' THEN (x->'embedding')::text::vector END,
           nextval('thread_rev')
    FROM jsonb_array_elements($2::jsonb) AS x
    ON CONFLICT (uid, id) DO UPDATE SET
        data = ${MERGED},
        embedding = COALESCE(EXCLUDED.embedding, threads.embedding),
        date = COALESCE(((${MERGED})->>'date')::bigint, 0),
        in_inbox = COALESCE(((${MERGED})->>'inInbox')::boolean, false),
        from_email = COALESCE((${MERGED})->'from'->>'email', ''),
        rev = nextval('thread_rev')`;
// The embedding comes from the vector column; older rows may still carry it in the JSON.
const EMB_SQL = "COALESCE(embedding::text, data->>'embedding')";
const withEmbedding = (doc, emb) => (emb ? { ...doc, embedding: JSON.parse(emb) } : doc);
const CHUNK = 100;

async function writeThreadDocs(uid, docs) {
    if (!docs.length) return;
    // The same mail twice in one batch: merge them first (Postgres can't update one row twice in a statement).
    const byId = new Map();
    for (const d of docs) if (d?.id) byId.set(d.id, { ...(byId.get(d.id) || {}), ...d });
    const list = [...byId.values()];
    const m = mail.get(uid);
    try {
        for (let i = 0; i < list.length; i += CHUNK) await q(UPSERT, [uid, toJson(list.slice(i, i + CHUNK).map(crypt.seal))]);
    } catch (err) {
        mail.delete(uid); vectors.delete(uid); texts.delete(uid); // unsure what got written: reload next time
        throw err;
    }
    if (m) {
        for (const d of list) m.docs.set(d.id, { ...(m.docs.get(d.id) || {}), ...withNulls(light(d)) });
        m.sorted = null;
    }
    vectorCacheUpdate(uid, list);
    textCacheUpdate(uid, list);
}

async function patchThreads(uid, ids, fields) {
    if (!ids.length) return;
    try {
        const { embedding, ...rest } = fields;
        await q(
            `UPDATE threads SET
                 data = (data - 'embedding') || $3::jsonb,
                 embedding = COALESCE($4::vector, embedding),
                 date = COALESCE(((data || $3::jsonb)->>'date')::bigint, 0),
                 in_inbox = COALESCE(((data || $3::jsonb)->>'inInbox')::boolean, false),
                 from_email = COALESCE((data || $3::jsonb)->'from'->>'email', ''),
                 rev = nextval('thread_rev')
             WHERE uid = $1 AND id = ANY($2::text[])`,
            [uid, ids, toJson(crypt.seal(rest)), Array.isArray(embedding) ? JSON.stringify(embedding) : null],
        );
    } catch (err) {
        mail.delete(uid); vectors.delete(uid); texts.delete(uid);
        throw err;
    }
    const m = mail.get(uid);
    if (m) {
        const patch = withNulls(light(fields));
        for (const id of ids) if (m.docs.has(id)) m.docs.set(id, { ...m.docs.get(id), ...patch });
        m.sorted = null;
    }
    vectorCacheUpdate(uid, ids.map((id) => ({ id, ...fields })));
    textCacheUpdate(uid, ids.map((id) => ({ id, ...fields })));
}

// Section already given to each sender's mail (current sections version only).
// Used so the AI looks at one mail per automated sender, not all of them.
async function sectionsBySender(uid, emails, version) {
    const want = new Set(emails.filter(Boolean));
    const out = {};
    if (!want.size) return out;
    for (const t of (await mailOf(uid)).docs.values()) {
        const email = t.from?.email;
        if (!want.has(email) || t.classifiedVersion !== version || t.isPerson || !t.category || t.sortedBy === 'keywords') continue;
        if (!out[email] || t.sortedBy === 'user') out[email] = t.category;
    }
    return out;
}

// The user's mail, newest first. Light fields come from memory; embeddings from the vector copy;
// text / attachment text from Postgres (only the fields asked for).
async function listMirror(uid, { fields = null, inboxOnly = true } = {}) {
    const heavy = fields ? fields.filter((f) => HEAVY.includes(f)) : HEAVY;
    const needDb = !fields; // every field: straight from Postgres; otherwise memory (light + text + vectors)
    if (needDb) {
        const keys = fields ? ['id', ...fields] : null;
        const sel = keys ? '(SELECT jsonb_object_agg(key, value) FROM jsonb_each(data) WHERE key = ANY($2::text[]))' : 'data';
        const wantEmb = !fields || fields.includes('embedding');
        const { rows } = await q(
            `SELECT id, ${sel} AS d${wantEmb ? `, ${EMB_SQL} AS emb` : ''} FROM threads WHERE uid = $1 ${inboxOnly ? 'AND in_inbox' : ''} ORDER BY date DESC`,
            keys ? [uid, keys] : [uid],
        );
        return rows.map((r) => withEmbedding({ id: r.id, ...crypt.open(r.d || {}) }, r.emb));
    }
    const m = await mailOf(uid);
    const vec = heavy.includes('embedding') ? await getVectors(uid) : null;
    const txt = heavy.some((f) => TEXT_KEYS.includes(f)) ? await textsOf(uid) : null;
    const out = [];
    for (const d of sortedDocs(m)) {
        if (inboxOnly && !d.inInbox) continue;
        let doc = d;
        if (vec || txt) {
            doc = { ...d };
            if (vec) doc.embedding = vec.get(d.id)?.embedding;
            if (txt) Object.assign(doc, txt.get(d.id));
        }
        out.push(projectFields(doc, fields));
    }
    return out;
}

// ---------------------------------------------------------------- corrections
const correctionCache = new Map();

async function addCorrection(uid, threadId, data) {
    const at = Date.now();
    await q(
        `INSERT INTO corrections (uid, id, at, data) VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (uid, id) DO UPDATE SET at = EXCLUDED.at, data = EXCLUDED.data`,
        [uid, threadId, at, toJson(crypt.seal({ ...data, at }))],
    );
    correctionCache.delete(uid);
}

async function getCorrections(uid) {
    if (!correctionCache.has(uid)) {
        const { rows } = await q('SELECT data FROM corrections WHERE uid = $1 ORDER BY at DESC LIMIT 300', [uid]);
        correctionCache.set(uid, rows.map((r) => crypt.open(r.data)).filter((c) => Array.isArray(c.embedding)));
    }
    return correctionCache.get(uid);
}

// ---------------------------------------------------------------- vectors (embeddings, in memory)
const vectors = new Map(); // uid -> Map(threadId -> { embedding, category, … })

// Embeddings travel in pgvector's binary form (about 3x smaller than text): the network to the
// database is the slow part, not the database. Section/date/etc. come from the light copy.
// pgvector's binary form, base64-encoded: ~2 KB per mail instead of ~4.6 KB as text, and it works with
// normal parameterised queries (the driver's binary mode returns bytea as text when parameters are used).
const VECTOR_BIN_SQL = "SELECT id, encode(vector_send(embedding), 'base64') AS e FROM threads WHERE uid = $1 AND embedding IS NOT NULL";
function readVector(b64) {
    const buf = Buffer.from(b64, 'base64');
    const dim = buf.readUInt16BE(0);
    const out = new Array(dim);
    for (let i = 0; i < dim; i++) out[i] = buf.readFloatBE(4 + i * 4);
    return out;
}
async function loadVectors(uid, ids = null) {
    const m = await mailOf(uid);
    const { rows } = ids
        ? await q(`${VECTOR_BIN_SQL} AND id = ANY($2::text[])`, [uid, ids])
        : await q(VECTOR_BIN_SQL, [uid]);
    const out = new Map();
    for (const r of rows) {
        const d = m.docs.get(r.id) || {};
        const e = { embedding: readVector(r.e) };
        for (const k of VECTOR_KEYS) if (k !== 'embedding' && d[k] !== null && d[k] !== undefined) e[k] = d[k];
        out.set(r.id, e);
    }
    // Rows written before the vector column existed may still carry the embedding in JSON.
    const legacy = await q(`${VECTOR_SQL} AND embedding IS NULL${ids ? ' AND id = ANY($2::text[])' : ''}`, ids ? [uid, ids] : [uid]);
    for (const r of legacy.rows) out.set(r.id, vectorEntry(r));
    return out;
}

async function getVectors(uid) {
    if (!vectors.has(uid)) vectors.set(uid, await loadVectors(uid));
    return vectors.get(uid);
}

const VECTOR_SQL = `SELECT id, COALESCE(embedding::text, data->>'embedding') AS emb, data->'category' AS category, data->'date' AS date,
                           data->'inInbox' AS "inInbox", data->'sortedBy' AS "sortedBy", data->'classifiedVersion' AS "classifiedVersion"
                    FROM threads WHERE uid = $1 AND (embedding IS NOT NULL OR jsonb_typeof(data->'embedding') = 'array')`;
const vectorEntry = (r) => {
    const e = { embedding: JSON.parse(r.emb) };
    for (const k of VECTOR_KEYS) if (k !== 'embedding' && r[k] !== null && r[k] !== undefined) e[k] = r[k];
    return e;
};

async function refreshVectors(uid, ids) {
    const map = vectors.get(uid);
    if (!map || !ids.length) return;
    for (const [id, e] of await loadVectors(uid, ids)) map.set(id, e);
}

function vectorCacheUpdate(uid, docs) {
    const map = vectors.get(uid);
    if (!map) return;
    for (const d of docs) {
        const next = { ...(map.get(d.id) || {}) };
        for (const k of VECTOR_KEYS) if (d[k] !== undefined) next[k] = d[k];
        if (Array.isArray(next.embedding)) map.set(d.id, next);
    }
}

async function deleteUserData(uid) {
    const client = await (await ensureSchema(), db()).connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM threads WHERE uid = $1', [uid]);
        await client.query('DELETE FROM corrections WHERE uid = $1', [uid]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
    mail.delete(uid); vectors.delete(uid); texts.delete(uid); correctionCache.delete(uid);
}

// On server start: load every set-up user's profile and mail list into memory, so nobody's first
// screen waits on the database. (Embeddings load later, only when something needs them.)
async function warmUp() {
    const t = Date.now();
    const uids = await usersInState('done');
    for (const uid of uids) { await getUserRaw(uid); await mailOf(uid); }
    const ready = { users: uids.length, ms: Date.now() - t };
    // Then, without blocking anything: embeddings and mail text (search / Ask), one user at a time.
    (async () => {
        const t2 = Date.now();
        for (const uid of uids) { await getVectors(uid); await textsOf(uid); }
        console.log(`[DB] search data ready for ${uids.length} user(s) in ${Date.now() - t2} ms`);
    })().catch((err) => console.warn('[DB] search warm-up failed:', err.message));
    return ready;
}

// For scripts and tests: close the pool so the process can exit.
async function close() {
    if (pool) { const p = pool; pool = null; await p.end(); }
}

module.exports = {
    getGmailRecord, setGmailRecord, usersInState, sectionsBySender, removeSenderRule, allUserIds,
    getProfile, updateProfile, setSenderRule, getThreadDocs, writeThreadDocs, patchThreads, listMirror,
    addCorrection, getCorrections, getVectors, deleteUserData, ensureSchema, close, toJson, secureUrl, touch, keepFresh, stats, warmUp, getCachedDocs,
};
