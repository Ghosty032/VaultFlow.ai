"""
VaultFlow.ai — Embeddings Module
Generates vector embeddings for NIR chunks with a small open model that runs
on this machine. The model is downloaded once, on first use.
"""
from functools import lru_cache
from pathlib import Path

from fastembed import TextEmbedding

from config import EMBED_MODEL

# FastEmbed's default is the system temp folder, which gets cleared
MODEL_CACHE_DIR = Path.home() / ".cache" / "vaultflow" / "models"


@lru_cache(maxsize=1)
def _get_model() -> TextEmbedding:
    return TextEmbedding(EMBED_MODEL, cache_dir=str(MODEL_CACHE_DIR))


def generate_embeddings_batch(texts: list[str], batch_size: int = 10) -> list[list[float]]:
    """
    Generate embeddings for a batch of texts, in order.
    CPU-bound: call it from a worker thread in async code.
    """
    # The model reads 512 tokens at most, about 2,000 characters
    truncated = [t[:2000] for t in texts]
    return [vec.tolist() for vec in _get_model().embed(truncated, batch_size=batch_size)]


@lru_cache(maxsize=1024)
def generate_query_embedding(query: str) -> list[float]:
    """Generate an embedding for a search query or concept name."""
    return next(iter(_get_model().query_embed(query[:500]))).tolist()
