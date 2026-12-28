"""
VaultFlow.ai — PostgreSQL Database Client
Connection pool plus helper functions for users, sessions, items, chunks and roadmaps.
"""
import json
from datetime import datetime
from pathlib import Path

import asyncpg
import numpy as np

from config import DATABASE_URL

_pool: asyncpg.Pool | None = None

# Everything except the embedding, which is binary and only needed for search
CHUNK_COLUMNS = (
    "c.chunk_id, c.item_id, c.source_ref, c.source_type, c.pointer, "
    "c.text_content, c.heading_level, c.sequence_index"
)


async def _init_connection(conn: asyncpg.Connection) -> None:
    """Return UUIDs as strings and JSONB as Python objects."""
    await conn.set_type_codec("uuid", schema="pg_catalog", encoder=str, decoder=str)
    await conn.set_type_codec("jsonb", schema="pg_catalog", encoder=json.dumps, decoder=json.loads)


async def connect() -> None:
    """Open the connection pool and make sure the tables exist."""
    global _pool
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not set. Add it to backend/.env (see backend/.env.example).")
    _pool = await asyncpg.create_pool(DATABASE_URL, init=_init_connection, min_size=1)
    await _pool.execute((Path(__file__).parent / "schema.sql").read_text(encoding="utf-8"))


async def disconnect() -> None:
    global _pool
    if _pool:
        await _pool.close()
        _pool = None


def _db() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError("Database is not connected.")
    return _pool


# ---------------------------------------------------------------------------
# Users and login tokens
# ---------------------------------------------------------------------------

async def upsert_user(google_sub: str, email: str | None, name: str | None, picture: str | None) -> dict:
    """Create the user on first sign-in, or refresh their profile."""
    row = await _db().fetchrow(
        """
        INSERT INTO users (google_sub, email, name, picture) VALUES ($1, $2, $3, $4)
        ON CONFLICT (google_sub) DO UPDATE
            SET email = EXCLUDED.email, name = EXCLUDED.name, picture = EXCLUDED.picture
        RETURNING id, email, name, picture
        """,
        google_sub, email, name, picture,
    )
    return dict(row)


async def store_login_token(token_hash: str, user_id: str, expires_at: datetime) -> None:
    """Save a login token, clearing out expired ones."""
    await _db().execute("DELETE FROM login_tokens WHERE expires_at < now()")
    await _db().execute(
        "INSERT INTO login_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
        token_hash, user_id, expires_at,
    )


async def get_user_by_token(token_hash: str) -> dict | None:
    row = await _db().fetchrow(
        """
        SELECT u.id, u.email, u.name, u.picture
        FROM login_tokens t JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = $1 AND t.expires_at > now()
        """,
        token_hash,
    )
    return dict(row) if row else None


async def delete_login_token(token_hash: str) -> None:
    await _db().execute("DELETE FROM login_tokens WHERE token_hash = $1", token_hash)


# ---------------------------------------------------------------------------
# Sessions and items
# ---------------------------------------------------------------------------

async def create_session(user_id: str | None = None) -> dict:
    """Create a new session and return its row."""
    return dict(await _db().fetchrow("INSERT INTO sessions (user_id) VALUES ($1) RETURNING *", user_id))


async def create_item(
    session_id: str,
    item_type: str,
    original_name: str,
    file_type: str | None = None,
    drive_file_id: str | None = None,
) -> dict:
    """Insert an item row and return it."""
    row = await _db().fetchrow(
        """
        INSERT INTO items (session_id, item_type, original_name, file_type, drive_file_id)
        VALUES ($1, $2, $3, $4, $5) RETURNING *
        """,
        session_id, item_type, original_name, file_type, drive_file_id,
    )
    return dict(row)


async def update_item_status(item_id: str, status: str, error_message: str | None = None) -> None:
    """Update an item's processing status."""
    await _db().execute(
        "UPDATE items SET status = $2, error_message = COALESCE($3, error_message) WHERE id = $1",
        item_id, status, error_message,
    )


async def get_session_items(session_id: str) -> list[dict]:
    """Get all items for a session."""
    rows = await _db().fetch("SELECT * FROM items WHERE session_id = $1 ORDER BY submitted_at", session_id)
    return [dict(r) for r in rows]


async def get_item(item_id: str) -> dict | None:
    """Get a single item by ID."""
    row = await _db().fetchrow("SELECT * FROM items WHERE id = $1", item_id)
    return dict(row) if row else None


# ---------------------------------------------------------------------------
# NIR chunks and embeddings
# ---------------------------------------------------------------------------

async def insert_nir_chunks(chunks: list[dict]) -> None:
    """Bulk-insert NIR chunks."""
    await _db().executemany(
        """
        INSERT INTO nir_chunks
            (chunk_id, item_id, source_ref, source_type, pointer, text_content, heading_level, sequence_index)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        """,
        [
            (
                c["chunk_id"], c["item_id"], c["source_ref"], c["source_type"], c["pointer"],
                c["text_content"].replace("\x00", ""),  # PostgreSQL text can't hold NUL, which some PDFs contain
                c["heading_level"], c["sequence_index"],
            )
            for c in chunks
        ],
    )


async def get_session_nir_chunks(session_id: str) -> list[dict]:
    """Get all NIR chunks for a session (via item join)."""
    rows = await _db().fetch(
        f"""
        SELECT {CHUNK_COLUMNS} FROM nir_chunks c JOIN items i ON i.id = c.item_id
        WHERE i.session_id = $1 ORDER BY c.sequence_index, i.submitted_at
        """,
        session_id,
    )
    return [dict(r) for r in rows]


async def get_chunks_without_embeddings(item_id: str) -> list[dict]:
    """Get all NIR chunks for an item that don't have embeddings yet."""
    rows = await _db().fetch(
        f"SELECT {CHUNK_COLUMNS} FROM nir_chunks c WHERE c.item_id = $1 AND c.embedding IS NULL ORDER BY c.sequence_index",
        item_id,
    )
    return [dict(r) for r in rows]


async def update_chunk_embedding(chunk_id: str, embedding: list[float]) -> None:
    """Store an embedding vector for a single NIR chunk."""
    await _db().execute(
        "UPDATE nir_chunks SET embedding = $2 WHERE chunk_id = $1",
        chunk_id, np.asarray(embedding, dtype=np.float32).tobytes(),
    )


async def semantic_search(session_id: str, query_embedding: list[float], top_n: int = 10) -> list[dict]:
    """
    Return the session's chunks most similar to the query, best first.
    Compared here rather than in SQL so PostgreSQL doesn't need the pgvector
    extension; a session is at most a few thousand chunks.
    """
    rows = await _db().fetch(
        f"""
        SELECT {CHUNK_COLUMNS}, c.embedding FROM nir_chunks c JOIN items i ON i.id = c.item_id
        WHERE i.session_id = $1 AND c.embedding IS NOT NULL
        """,
        session_id,
    )
    if not rows:
        return []

    vectors = np.stack([np.frombuffer(r["embedding"], dtype=np.float32) for r in rows])
    query = np.asarray(query_embedding, dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=1) * np.linalg.norm(query)
    scores = vectors @ query / np.where(norms == 0, 1, norms)

    results = []
    for i in np.argsort(-scores)[:top_n]:
        chunk = dict(rows[i])
        del chunk["embedding"]
        results.append({**chunk, "similarity": float(scores[i])})
    return results


# ---------------------------------------------------------------------------
# Concept graphs
# ---------------------------------------------------------------------------

async def insert_concept_edges(session_id: str, edges: list[dict], concepts: list[dict]) -> None:
    """Store the concept graph for a session, replacing any earlier one."""
    await _db().execute(
        """
        INSERT INTO concept_graphs (session_id, concepts, edges) VALUES ($1, $2, $3)
        ON CONFLICT (session_id) DO UPDATE SET concepts = EXCLUDED.concepts, edges = EXCLUDED.edges
        """,
        session_id, concepts, edges,
    )


async def get_concept_graph(session_id: str) -> dict | None:
    """Retrieve the stored concept graph for a session."""
    row = await _db().fetchrow("SELECT concepts, edges FROM concept_graphs WHERE session_id = $1", session_id)
    return dict(row) if row else None


# ---------------------------------------------------------------------------
# Roadmaps
# ---------------------------------------------------------------------------

async def store_roadmap(session_id: str, steps: list[dict], user_id: str | None = None) -> None:
    """Persist a generated roadmap."""
    await _db().execute(
        "INSERT INTO roadmaps (session_id, user_id, steps) VALUES ($1, $2, $3)",
        session_id, user_id, steps,
    )


async def get_roadmap(session_id: str) -> list[dict] | None:
    """Retrieve the steps of a session's most recent roadmap."""
    return await _db().fetchval(
        "SELECT steps FROM roadmaps WHERE session_id = $1 ORDER BY created_at DESC LIMIT 1", session_id
    )


async def get_user_roadmaps(user_id: str) -> list[dict]:
    """Retrieve all of a user's roadmaps, newest first."""
    rows = await _db().fetch(
        "SELECT id, session_id, steps, created_at FROM roadmaps WHERE user_id = $1 ORDER BY created_at DESC",
        user_id,
    )
    return [dict(r) for r in rows]
