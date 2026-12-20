// Local SQLite store (per signed-in user), backed by server/.data/store.sqlite:
//   users       profile: gmail link, sections, senderRules, setup state
//   threads     mirror of inbox threads: summary, text, embedding, section, action flag
//   corrections mails the user moved by hand (few-shot examples for the sorter)
//
// Why local SQLite instead of hitting Firestore on every view/sync:
//   listMirror() scans hundreds of thread docs on every Today/Section/Sync call, which
//   exhausts Firebase Spark's 50k/day Firestore read quota across open tabs. Local SQLite
//   is instant (<1 ms), has no quota limits, persists across restarts, and is shared with
//   server/mcp.js via WAL mode. If a user isn't in SQLite yet and Firestore has quota, we
//   hydrate their user doc once from Firestore.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { db: firestoreDb } = require('../config/firebase');

const DATA_DIR = path.join(__dirname, '..', '.data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const sqlite = new DatabaseSync(path.join(DATA_DIR, 'store.sqlite'));
// Wait (instead of failing) when another process is writing, BEFORE anything that needs a lock;
// otherwise a restart during a write crashes with "database is locked".
sqlite.exec('PRAGMA busy_timeout = 10000;');
sqlite.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS users (
        uid TEXT PRIMARY KEY,
        data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS threads (
        uid TEXT NOT NULL,
        id TEXT NOT NULL,
        date INTEGER NOT NULL DEFAULT 0,
        in_inbox INTEGER NOT NULL DEFAULT 0,
        from_email TEXT NOT NULL DEFAULT '',
        data TEXT NOT NULL,
        PRIMARY KEY (uid, id)
    );
    CREATE INDEX IF NOT EXISTS idx_threads_inbox ON threads (uid, in_inbox, date DESC);
    CREATE INDEX IF NOT EXISTS idx_threads_sender ON threads (uid, from_email);

    CREATE TABLE IF NOT EXISTS corrections (
        uid TEXT NOT NULL,
        id TEXT NOT NULL,
        at INTEGER NOT NULL,
        data TEXT NOT NULL,
        PRIMARY KEY (uid, id)
    );
    CREATE INDEX IF NOT EXISTS idx_corrections_at ON corrections (uid, at DESC);
`);

const stmtGetUser = sqlite.prepare('SELECT data FROM users WHERE uid = ?');
const stmtPutUser = sqlite.prepare('INSERT OR REPLACE INTO users (uid, data) VALUES (?, ?)');
const stmtAllUsers = sqlite.prepare('SELECT uid, data FROM users');

const stmtGetThread = sqlite.prepare('SELECT data FROM threads WHERE uid = ? AND id = ?');
const stmtPutThread = sqlite.prepare(
    'INSERT OR REPLACE INTO threads (uid, id, date, in_inbox, from_email, data) VALUES (?, ?, ?, ?, ?, ?)',
);
const stmtThreadsBySender = sqlite.prepare('SELECT data FROM threads WHERE uid = ? AND from_email = ?');
const stmtListInbox = sqlite.prepare('SELECT data FROM threads WHERE uid = ? AND in_inbox = 1 ORDER BY date DESC');
const stmtListAll = sqlite.prepare('SELECT data FROM threads WHERE uid = ? ORDER BY date DESC');
const stmtDeleteThreads = sqlite.prepare('DELETE FROM threads WHERE uid = ?');

const stmtPutCorrection = sqlite.prepare('INSERT OR REPLACE INTO corrections (uid, id, at, data) VALUES (?, ?, ?, ?)');
const stmtGetCorrections = sqlite.prepare('SELECT data FROM corrections WHERE uid = ? ORDER BY at DESC LIMIT 300');
const stmtDeleteCorrections = sqlite.prepare('DELETE FROM corrections WHERE uid = ?');

function inTransaction(fn) {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
        const res = fn();
        sqlite.exec('COMMIT');
        return res;
    } catch (err) {
        try { sqlite.exec('ROLLBACK'); } catch { /* ignore */ }
        throw err;
    }
}

// One-time best-effort Firestore hydration when a user has no local row yet.
let firestorePausedUntil = 0;
async function getUserRaw(uid) {
    const row = stmtGetUser.get(uid);
    if (row) return JSON.parse(row.data);

    // One-time import from the old Firestore store, only when asked (FIRESTORE_IMPORT=1).
    // Off by default: otherwise a reset or "Delete my data" would quietly bring old data back.
    if (process.env.FIRESTORE_IMPORT === '1' && firestoreDb && Date.now() > firestorePausedUntil) {
        try {
            const snap = await firestoreDb.collection('users').doc(uid).get();
            if (snap.exists) {
                const raw = snap.data() || {};
                const senderRules = {};
                for (const [k, v] of Object.entries(raw.senderRules || {})) senderRules[k.replace(/%2E/g, '.')] = v;
                const hydrated = {
                    gmail: raw.gmail?.refreshToken ? {
                        email: raw.gmail.email,
                        refreshToken: raw.gmail.refreshToken,
                        scope: raw.gmail.scope || '',
                        connectedAt: Date.now(),
                    } : undefined,
                    sections: raw.sections || null,
                    sectionsVersion: raw.sectionsVersion || 0,
                    persona: raw.persona || null,
                    senderRules,
                    setup: raw.setup || { state: 'none' },
                };
                stmtPutUser.run(uid, JSON.stringify(hydrated));
                return hydrated;
            }
        } catch (err) {
            // Quota exhausted or offline: pause Firestore checks and continue purely locally.
            firestorePausedUntil = Date.now() + 15 * 60 * 1000;
        }
    }
    return {};
}

async function saveUserPatch(uid, patcher) {
    const cur = await getUserRaw(uid);
    const next = patcher(cur);
    stmtPutUser.run(uid, JSON.stringify(next));
    return next;
}

// ---------------------------------------------------------------- gmail account record
async function getGmailRecord(uid) {
    const data = await getUserRaw(uid);
    return data.gmail || null;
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
        scamCheck: data.scamCheck || 0,
        historyId: data.historyId || null, // where the last Gmail change check stopped (survives restarts)
        alertPrefs: { important: true, due: true, scam: true, ...(data.alertPrefs || {}) }, // what to alert about
        displayName: data.displayName || '', // for "Good morning, <name>" when the app isn't open
        briefPrefs: { on: true, time: '08:00', ...(data.briefPrefs || {}) }, // morning brief
        briefSentOn: data.briefSentOn || null, // 'YYYY-MM-DD' of the last brief sent
        push: data.push || [], // browser push subscriptions [{ endpoint, keys, addedAt, label }]
        telegram: data.telegram || null, // { chatId, name, linkedAt }
        telegramLink: data.telegramLink || null, // { code, expires } while linking // version of the one-time scam re-check already run
        dueCheck: data.dueCheck || 0,
        noiseCheck: data.noiseCheck || 0, // version of the one-time Noise importance re-check // version of the one-time due-date repair already run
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
    await saveUserPatch(uid, (cur) => ({
        ...cur,
        senderRules: { ...(cur.senderRules || {}), [email]: sectionId },
    }));
}

async function removeSenderRule(uid, email) {
    await saveUserPatch(uid, (cur) => {
        const senderRules = { ...(cur.senderRules || {}) };
        delete senderRules[email];
        return { ...cur, senderRules };
    });
}

function allUserIds() {
    return stmtAllUsers.all().map((r) => r.uid);
}

async function usersInState(state) {
    const out = [];
    for (const row of stmtAllUsers.all()) {
        try {
            const data = JSON.parse(row.data);
            if (data.setup?.state === state) out.push(row.uid);
        } catch { /* ignore */ }
    }
    return out;
}

// ---------------------------------------------------------------- threads mirror
async function getThreadDocs(uid, ids) {
    const map = new Map();
    for (const id of ids) {
        const row = stmtGetThread.get(uid, id);
        if (row) map.set(id, JSON.parse(row.data));
    }
    return map;
}

function upsertThread(uid, d) {
    const existingRow = stmtGetThread.get(uid, d.id);
    const merged = existingRow ? { ...JSON.parse(existingRow.data), ...d } : { ...d };
    stmtPutThread.run(
        uid,
        merged.id,
        Number(merged.date) || 0,
        merged.inInbox ? 1 : 0,
        String(merged.from?.email || ''),
        JSON.stringify(merged),
    );
    return merged;
}

async function writeThreadDocs(uid, docs) {
    if (!docs.length) return;
    const mergedDocs = inTransaction(() => docs.map((d) => upsertThread(uid, d)));
    vectorCacheUpdate(uid, mergedDocs);
}

// Section already given to each sender's mail (current sections version only).
// Used so the AI looks at one mail per automated sender, not all of them.
async function sectionsBySender(uid, emails, version) {
    const out = {};
    const list = [...new Set(emails.filter(Boolean))];
    for (const email of list) {
        for (const row of stmtThreadsBySender.all(uid, email)) {
            const t = JSON.parse(row.data);
            if (t.classifiedVersion !== version || t.isPerson || !t.category || t.sortedBy === 'keywords') continue;
            if (!out[email] || t.sortedBy === 'user') out[email] = t.category;
        }
    }
    return out;
}

async function patchThreads(uid, ids, fields) {
    if (!ids.length) return;
    const mergedDocs = inTransaction(() => ids.map((id) => upsertThread(uid, { id, ...fields })));
    vectorCacheUpdate(uid, mergedDocs);
}

function projectFields(doc, fields) {
    if (!fields) return doc;
    const out = { id: doc.id };
    for (const f of fields) {
        if (doc[f] !== undefined) out[f] = doc[f];
    }
    return out;
}

async function listMirror(uid, { fields = null, inboxOnly = true } = {}) {
    const rows = inboxOnly ? stmtListInbox.all(uid) : stmtListAll.all(uid);
    return rows.map((r) => projectFields(JSON.parse(r.data), fields));
}

// ---------------------------------------------------------------- corrections
const correctionCache = new Map();

async function addCorrection(uid, threadId, data) {
    const at = Date.now();
    stmtPutCorrection.run(uid, threadId, at, JSON.stringify({ ...data, at }));
    correctionCache.delete(uid);
}

async function getCorrections(uid) {
    if (!correctionCache.has(uid)) {
        const rows = stmtGetCorrections.all(uid);
        correctionCache.set(uid, rows.map((r) => JSON.parse(r.data)).filter((c) => Array.isArray(c.embedding)));
    }
    return correctionCache.get(uid);
}

// ---------------------------------------------------------------- vector cache
const VECTOR_KEYS = ['embedding', 'category', 'date', 'inInbox', 'sortedBy', 'classifiedVersion'];
const vectorCache = new Map(); // uid -> Map(threadId -> vector summary)

async function getVectors(uid) {
    if (!vectorCache.has(uid)) {
        const map = new Map();
        for (const row of stmtListAll.all(uid)) {
            const d = JSON.parse(row.data);
            if (Array.isArray(d.embedding)) {
                const entry = {};
                for (const k of VECTOR_KEYS) if (d[k] !== undefined) entry[k] = d[k];
                map.set(d.id, entry);
            }
        }
        vectorCache.set(uid, map);
    }
    return vectorCache.get(uid);
}

function vectorCacheUpdate(uid, docs) {
    const map = vectorCache.get(uid);
    if (!map) return;
    for (const d of docs) {
        const prev = map.get(d.id) || {};
        const next = { ...prev };
        for (const k of VECTOR_KEYS) if (d[k] !== undefined) next[k] = d[k];
        if (Array.isArray(next.embedding)) map.set(d.id, next);
    }
}

async function deleteUserData(uid) {
    inTransaction(() => {
        stmtDeleteThreads.run(uid);
        stmtDeleteCorrections.run(uid);
    });
    vectorCache.delete(uid);
    correctionCache.delete(uid);
}

module.exports = {
    getGmailRecord, setGmailRecord, usersInState, sectionsBySender, removeSenderRule, allUserIds,
    getProfile, updateProfile, setSenderRule, getThreadDocs, writeThreadDocs, patchThreads, listMirror,
    addCorrection, getCorrections, getVectors, deleteUserData,
};
