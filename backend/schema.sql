-- VaultFlow.ai schema. Applied automatically when the API starts; safe to run repeatedly.

CREATE TABLE IF NOT EXISTS users (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    google_sub  TEXT NOT NULL UNIQUE,   -- Google's stable account ID
    email       TEXT,
    name        TEXT,
    picture     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only a hash of each login token is stored, so a database leak can't be used to sign in.
CREATE TABLE IF NOT EXISTS login_tokens (
    token_hash  TEXT PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at  TIMESTAMPTZ NOT NULL
);

-- A study session: one batch of uploaded materials. user_id is null for anonymous use.
CREATE TABLE IF NOT EXISTS sessions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    claim_hash  TEXT,                    -- hash of the key that lets an anonymous session's maker add it to an account
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS items (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id     UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    item_type      TEXT NOT NULL,       -- file | youtube | webpage | google_drive
    original_name  TEXT,                -- filename or URL
    file_type      TEXT,
    drive_file_id  TEXT,
    status         TEXT NOT NULL DEFAULT 'pending',
    error_message  TEXT,
    done_at        TIMESTAMPTZ,
    submitted_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_items_session_id ON items(session_id);

CREATE TABLE IF NOT EXISTS nir_chunks (
    chunk_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id         UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    source_ref      TEXT NOT NULL,
    source_type     TEXT NOT NULL,
    pointer         TEXT NOT NULL,
    text_content    TEXT NOT NULL,
    heading_level   SMALLINT,
    sequence_index  INTEGER NOT NULL,
    embedding       BYTEA               -- float32 vector; compared in database.semantic_search
);
CREATE INDEX IF NOT EXISTS idx_nir_chunks_item_id ON nir_chunks(item_id);

CREATE TABLE IF NOT EXISTS concept_graphs (
    session_id  UUID PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
    concepts    JSONB NOT NULL,
    edges       JSONB NOT NULL,
    materials_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS roadmaps (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id  UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    steps       JSONB NOT NULL,
    materials_at TIMESTAMPTZ,            -- newest items.done_at when this was built; differs once files are added
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_roadmaps_session_id ON roadmaps(session_id);
CREATE INDEX IF NOT EXISTS idx_roadmaps_user_id ON roadmaps(user_id);

-- Quick checks, written once per step and kept until the materials change
CREATE TABLE IF NOT EXISTS quizzes (
    session_id    UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    concept       TEXT NOT NULL,
    questions     JSONB NOT NULL,
    materials_at  TIMESTAMPTZ,
    PRIMARY KEY (session_id, concept)
);

-- One row per step, so two devices saving at once can't undo each other's steps
CREATE TABLE IF NOT EXISTS step_progress (
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id   UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    concept      TEXT NOT NULL,
    learned_at   TIMESTAMPTZ,            -- null if marked as not learned
    score_right  SMALLINT,               -- best quick check result
    score_total  SMALLINT,
    PRIMARY KEY (user_id, session_id, concept)
);

-- Columns added after the first release
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS claim_hash TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS done_at TIMESTAMPTZ;
ALTER TABLE concept_graphs ADD COLUMN IF NOT EXISTS materials_at TIMESTAMPTZ;
ALTER TABLE roadmaps ADD COLUMN IF NOT EXISTS materials_at TIMESTAMPTZ;
