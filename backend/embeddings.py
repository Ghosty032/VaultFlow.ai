"""
VaultFlow.ai — Embeddings Module (NVIDIA NIM)
Generates vector embeddings for NIR chunks using NVIDIA NIM's
OpenAI-compatible API and stores them in Supabase pgvector.
"""
import asyncio
from openai import OpenAI

from config import NVIDIA_NIM_API_KEY, NVIDIA_NIM_BASE_URL, NVIDIA_EMBED_MODEL

# NVIDIA NIM uses the OpenAI-compatible client
_client: OpenAI | None = None


def _get_client() -> OpenAI:
    """Lazy-init the NIM client."""
    global _client
    if _client is None:
        _client = OpenAI(
            api_key=NVIDIA_NIM_API_KEY,
            base_url=NVIDIA_NIM_BASE_URL,
        )
    return _client


def generate_embedding(text: str) -> list[float]:
    """
    Generate a single embedding vector for the given text.
    Returns a list of floats (1024-dim for nv-embedqa-e5-v5).
    """
    client = _get_client()

    # Truncate to avoid token limits (~512 tokens for most embed models)
    truncated = text[:2000] if len(text) > 2000 else text

    response = client.embeddings.create(
        model=NVIDIA_EMBED_MODEL,
        input=truncated,
        encoding_format="float",
        extra_body={"input_type": "passage", "truncate": "END"},
    )
    return response.data[0].embedding


def generate_embeddings_batch(texts: list[str], batch_size: int = 10) -> list[list[float]]:
    """
    Generate embeddings for a batch of texts.
    NVIDIA NIM supports batch input — we chunk to stay within limits.
    """
    client = _get_client()
    all_embeddings: list[list[float]] = []

    for i in range(0, len(texts), batch_size):
        batch = texts[i : i + batch_size]
        # Truncate each text
        batch = [t[:2000] if len(t) > 2000 else t for t in batch]

        response = client.embeddings.create(
            model=NVIDIA_EMBED_MODEL,
            input=batch,
            encoding_format="float",
            extra_body={"input_type": "passage", "truncate": "END"},
        )
        # Sort by index to maintain order
        sorted_data = sorted(response.data, key=lambda x: x.index)
        all_embeddings.extend([d.embedding for d in sorted_data])

    return all_embeddings


def generate_query_embedding(query: str) -> list[float]:
    """
    Generate an embedding for a search query.
    Uses 'query' input_type for better retrieval performance.
    """
    client = _get_client()
    truncated = query[:500] if len(query) > 500 else query

    response = client.embeddings.create(
        model=NVIDIA_EMBED_MODEL,
        input=truncated,
        encoding_format="float",
        extra_body={"input_type": "query", "truncate": "END"},
    )
    return response.data[0].embedding
