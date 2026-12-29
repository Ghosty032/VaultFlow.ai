"""
VaultFlow.ai — Embeddings Module
Generates vector embeddings for NIR chunks with a small open model that runs
on this machine. The model is downloaded once, on first use.
Everything here is CPU-bound: call it from a worker thread in async code.
"""
from functools import lru_cache
from pathlib import Path
from threading import Lock

import numpy as np
from fastembed import TextEmbedding

from config import EMBED_MODEL

# FastEmbed's default is the system temp folder, which gets cleared
MODEL_CACHE_DIR = Path.home() / ".cache" / "vaultflow" / "models"


_model: TextEmbedding | None = None
_model_lock = Lock()


def _get_model() -> TextEmbedding:
    """Load the model once, even if several threads ask at the same time."""
    global _model
    with _model_lock:
        if _model is None:
            _model = TextEmbedding(EMBED_MODEL, cache_dir=str(MODEL_CACHE_DIR))
        return _model


def generate_embeddings_batch(texts: list[str], batch_size: int = 10) -> list[list[float]]:
    """
    Generate embeddings for a batch of texts, in order.
    """
    # The model reads 512 tokens at most, about 2,000 characters
    truncated = [t[:2000] for t in texts]
    return [vec.tolist() for vec in _get_model().embed(truncated, batch_size=batch_size)]


@lru_cache(maxsize=1024)
def generate_query_embedding(query: str) -> list[float]:
    """Generate an embedding for a search query or concept name."""
    return next(iter(_get_model().query_embed(query[:500]))).tolist()


def similarity_hints(concepts: list[str], threshold: float = 0.7) -> list[dict]:
    """Return the pairs of concept names whose meanings are close."""
    vectors = np.array(generate_embeddings_batch(concepts))
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    scores = vectors @ vectors.T
    return [
        {"concept_a": concepts[i], "concept_b": concepts[j], "score": float(scores[i, j])}
        for i, j in zip(*np.triu_indices(len(concepts), k=1))
        if scores[i, j] > threshold
    ]
