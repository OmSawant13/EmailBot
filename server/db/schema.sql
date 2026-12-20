-- EmailBot schema (Neon Postgres). Idempotent: safe to run again. Applied over the DIRECT
-- connection (DATABASE_URL_UNPOOLED) by `npm run db:migrate` and on server start.
--   users        one row per signed-in user: profile, Gmail link (refresh token encrypted), settings
--   threads      the user's mirrored mail: summary, text, embedding, section, task, importance…
--   corrections  mails the user moved by hand (examples for the sorter)
-- rev columns: a change counter, so each server process can pick up rows other processes
-- (e.g. the MCP server) changed, without re-reading everything.

-- pgvector: mail embeddings live in a compact vector column (~1.5 KB) instead of JSON text (~7.7 KB).
CREATE EXTENSION IF NOT EXISTS vector;

CREATE SEQUENCE IF NOT EXISTS thread_rev;

CREATE TABLE IF NOT EXISTS users (
    uid  TEXT PRIMARY KEY,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    rev  BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS threads (
    uid        TEXT NOT NULL,
    id         TEXT NOT NULL,
    date       BIGINT NOT NULL DEFAULT 0,
    in_inbox   BOOLEAN NOT NULL DEFAULT false,
    from_email TEXT NOT NULL DEFAULT '',
    data       JSONB NOT NULL,
    rev        BIGINT NOT NULL DEFAULT nextval('thread_rev'),
    PRIMARY KEY (uid, id)
);
CREATE INDEX IF NOT EXISTS idx_threads_inbox  ON threads (uid, in_inbox, date DESC);
CREATE INDEX IF NOT EXISTS idx_threads_sender ON threads (uid, from_email);
CREATE INDEX IF NOT EXISTS idx_threads_rev    ON threads (uid, rev);
ALTER TABLE threads ADD COLUMN IF NOT EXISTS embedding vector(384); -- multilingual-e5-small

CREATE TABLE IF NOT EXISTS corrections (
    uid  TEXT NOT NULL,
    id   TEXT NOT NULL,
    at   BIGINT NOT NULL,
    data JSONB NOT NULL,
    PRIMARY KEY (uid, id)
);
CREATE INDEX IF NOT EXISTS idx_corrections_at ON corrections (uid, at DESC);

-- The app connects as a least-privilege role (emailbot_app: read/write rows only; it can't create,
-- alter, drop or truncate tables). Schema changes run as the owner over DATABASE_URL_UNPOOLED.
-- Keep the role's access in step with the tables above (no-op if the role doesn't exist).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'emailbot_app') THEN
        GRANT USAGE ON SCHEMA public TO emailbot_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON users, threads, corrections TO emailbot_app;
        GRANT USAGE, SELECT ON SEQUENCE thread_rev TO emailbot_app;
    END IF;
END $$;
