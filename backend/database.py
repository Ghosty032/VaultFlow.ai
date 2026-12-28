"""
VaultFlow.ai — Supabase Database Client
Provides helper functions for sessions, items, and NIR chunks.
"""
import httpx
from config import SUPABASE_URL, SUPABASE_SERVICE_KEY

def get_headers(token: str | None = None) -> dict:
    """Returns headers with either a user token or the service key."""
    auth_val = f"Bearer {token}" if token else f"Bearer {SUPABASE_SERVICE_KEY}"
    return {
        "apikey": SUPABASE_SERVICE_KEY,
        "Authorization": auth_val,
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

BASE = f"{SUPABASE_URL}/rest/v1"


async def get_verified_user_id(token: str) -> str | None:
    """Ask Supabase Auth who a token belongs to. Returns None if it rejects the token."""
    async with httpx.AsyncClient() as client:
        resp = await client.get(f"{SUPABASE_URL}/auth/v1/user", headers=get_headers(token))
        if resp.status_code in (401, 403):
            return None
        resp.raise_for_status()
        return resp.json().get("id")


async def create_session(user_id: str | None = None, auth_token: str | None = None) -> dict:
    """Create a new session and return its row."""
    payload = {"user_id": user_id} if user_id else {}
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{BASE}/sessions", 
            headers=get_headers(auth_token), 
            json=payload
        )
        resp.raise_for_status()
        return resp.json()[0]


async def create_item(
    session_id: str,
    item_type: str,
    original_name: str,
    file_type: str | None = None,
    drive_file_id: str | None = None,
    auth_token: str | None = None,
) -> dict:
    """Insert an item row and return it."""
    payload = {
        "session_id": session_id,
        "item_type": item_type,
        "original_name": original_name,
        "file_type": file_type,
        "drive_file_id": drive_file_id,
    }
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{BASE}/items", 
            headers=get_headers(auth_token), 
            json=payload
        )
        resp.raise_for_status()
        return resp.json()[0]


async def update_item_status(item_id: str, status: str, error_message: str | None = None) -> None:
    """Update an item's processing status."""
    payload: dict = {"status": status}
    if error_message:
        payload["error_message"] = error_message
    async with httpx.AsyncClient() as client:
        resp = await client.patch(
            f"{BASE}/items?id=eq.{item_id}",
            headers=get_headers(),
            json=payload,
        )
        resp.raise_for_status()


async def insert_nir_chunks(chunks: list[dict]) -> None:
    """Bulk-insert NIR chunks."""
    if not chunks:
        return
    async with httpx.AsyncClient() as client:
        resp = await client.post(f"{BASE}/nir_chunks", headers=get_headers(), json=chunks)
        resp.raise_for_status()


async def get_session_items(session_id: str) -> list[dict]:
    """Get all items for a session."""
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{BASE}/items?session_id=eq.{session_id}&order=submitted_at.asc",
            headers=get_headers(),
        )
        resp.raise_for_status()
        return resp.json()


async def get_item(item_id: str) -> dict | None:
    """Get a single item by ID."""
    async with httpx.AsyncClient() as client:
        resp = await client.get(f"{BASE}/items?id=eq.{item_id}", headers=get_headers())
        resp.raise_for_status()
        rows = resp.json()
        return rows[0] if rows else None


async def get_session_nir_chunks(session_id: str) -> list[dict]:
    """Get all NIR chunks for a session (via item join)."""
    async with httpx.AsyncClient() as client:
        # First get item IDs for this session
        items = await get_session_items(session_id)
        item_ids = [item["id"] for item in items]
        if not item_ids:
            return []
        # Fetch all chunks for those items
        ids_filter = ",".join(item_ids)
        resp = await client.get(
            f"{BASE}/nir_chunks?item_id=in.({ids_filter})&order=sequence_index.asc",
            headers=get_headers(),
        )
        resp.raise_for_status()
        return resp.json()


# ---------------------------------------------------------------------------
# Vector / Embedding operations
# ---------------------------------------------------------------------------

async def update_chunk_embedding(chunk_id: str, embedding: list[float]) -> None:
    """Store an embedding vector for a single NIR chunk."""
    # pgvector expects the vector as a string like '[0.1, 0.2, ...]'
    vec_str = f"[{','.join(str(v) for v in embedding)}]"
    async with httpx.AsyncClient() as client:
        resp = await client.patch(
            f"{BASE}/nir_chunks?chunk_id=eq.{chunk_id}",
            headers=get_headers(),
            json={"embedding": vec_str},
        )
        resp.raise_for_status()


async def get_chunks_without_embeddings(item_id: str) -> list[dict]:
    """Get all NIR chunks for an item that don't have embeddings yet."""
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{BASE}/nir_chunks?item_id=eq.{item_id}&embedding=is.null&order=sequence_index.asc",
            headers=get_headers(),
        )
        resp.raise_for_status()
        return resp.json()


async def semantic_search(
    session_id: str, query_embedding: list[float], top_n: int = 10
) -> list[dict]:
    """
    Perform cosine similarity search across a session's NIR chunks.
    Calls a Supabase RPC function for vector similarity.
    """
    # Get item IDs for the session
    items = await get_session_items(session_id)
    item_ids = [item["id"] for item in items]
    if not item_ids:
        return []

    vec_str = f"[{','.join(str(v) for v in query_embedding)}]"
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{SUPABASE_URL}/rest/v1/rpc/match_nir_chunks",
            headers=get_headers(),
            json={
                "query_embedding": vec_str,
                "match_count": top_n,
                "session_item_ids": item_ids,
            },
        )
        resp.raise_for_status()
        return resp.json()


# ---------------------------------------------------------------------------
# Concept Graph operations
# ---------------------------------------------------------------------------

async def insert_concept_edges(
    session_id: str, edges: list[dict], concepts: list[dict]
) -> None:
    """Store the concept graph for a session."""
    import json as _json

    payload = {
        "session_id": session_id,
        "concepts": _json.dumps(concepts),
        "edges": _json.dumps(edges),
    }
    async with httpx.AsyncClient() as client:
        # Upsert: delete old graph if exists, insert new
        await client.delete(
            f"{BASE}/concept_graphs?session_id=eq.{session_id}",
            headers=get_headers(),
        )
        resp = await client.post(
            f"{BASE}/concept_graphs",
            headers=get_headers(),
            json=payload,
        )
        resp.raise_for_status()


async def get_concept_graph(session_id: str) -> dict | None:
    """Retrieve the stored concept graph for a session."""
    import json as _json

    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{BASE}/concept_graphs?session_id=eq.{session_id}",
            headers=get_headers(),
        )
        resp.raise_for_status()
        rows = resp.json()
        if not rows:
            return None
        row = rows[0]
        return {
            "concepts": _json.loads(row["concepts"]) if isinstance(row["concepts"], str) else row["concepts"],
            "edges": _json.loads(row["edges"]) if isinstance(row["edges"], str) else row["edges"],
        }


# ---------------------------------------------------------------------------
# Roadmap operations
# ---------------------------------------------------------------------------

async def store_roadmap(session_id: str, steps: list[dict], user_id: str | None = None, auth_token: str | None = None) -> None:
    """Persist a generated roadmap as JSONB."""
    payload = {
        "session_id": session_id,
        "steps": steps,
        "user_id": user_id
    }
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{BASE}/roadmaps",
            headers=get_headers(auth_token),
            json=payload,
        )
        resp.raise_for_status()


def _parse_steps(raw: list | str | None) -> list[dict]:
    """Return roadmap steps as a list, whether stored as JSONB or a JSON string."""
    import json as _json

    return (_json.loads(raw) if isinstance(raw, str) else raw) or []


def _newest_first(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda r: r.get("created_at") or "", reverse=True)


async def get_roadmap(session_id: str) -> list[dict] | None:
    """Retrieve the steps of a session's most recent roadmap."""
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{BASE}/roadmaps?session_id=eq.{session_id}",
            headers=get_headers(),
        )
        resp.raise_for_status()
        rows = resp.json()
        if not rows:
            return None
        return _parse_steps(_newest_first(rows)[0].get("steps"))


async def get_user_roadmaps(user_id: str, auth_token: str | None = None) -> list[dict]:
    """Retrieve all of a user's roadmaps, newest first. user_id must already be verified."""
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{BASE}/roadmaps",
            params={"user_id": f"eq.{user_id}"},
            headers=get_headers(auth_token),
        )
        resp.raise_for_status()
        return [{**row, "steps": _parse_steps(row.get("steps"))} for row in _newest_first(resp.json())]
