"""
VaultFlow.ai — Concept Extractor
Uses an LLM (via NVIDIA NIM) to extract concepts and prerequisite
relationships from NIR chunks.
"""
import json
from openai import OpenAI

import embeddings
from config import LLM_EXTRA_BODY, LLM_TIMEOUT_SECONDS, NVIDIA_NIM_API_KEY, NVIDIA_NIM_BASE_URL, NVIDIA_LLM_MODEL

_client: OpenAI | None = None


def _get_client() -> OpenAI:
    global _client
    if _client is None:
        _client = OpenAI(
            api_key=NVIDIA_NIM_API_KEY,
            base_url=NVIDIA_NIM_BASE_URL,
            timeout=LLM_TIMEOUT_SECONDS,
            max_retries=1,
        )
    return _client


def clean_pointer(pointer: str) -> str:
    """Drop the brackets the prompts put around pointers, which the LLM often copies."""
    if isinstance(pointer, str) and pointer.startswith("[") and pointer.endswith("]"):
        return pointer[1:-1]
    return pointer


def _clean_concepts(concepts: list[dict]) -> list[dict]:
    for c in concepts:
        if isinstance(c, dict) and isinstance(c.get("pointers"), list):
            c["pointers"] = [clean_pointer(p) for p in c["pointers"]]
    return concepts


CONCEPT_EXTRACTION_PROMPT = """\
You are an expert academic curriculum designer. Analyze the following study material chunks and extract the key CONCEPTS that a student needs to learn.

For each concept, determine:
1. The concept name (clear, concise academic term)
2. Which chunk(s) it appears in (by pointer)
3. What other concepts it requires as prerequisites
4. A brief description (1-2 sentences)

MATERIAL CHUNKS:
{chunks_text}

Respond with ONLY a valid JSON array. Each element must be:
{{
  "concept": "Concept Name",
  "pointers": ["pointer1", "pointer2"],
  "prerequisites": ["Prerequisite Concept 1", "Prerequisite Concept 2"],
  "description": "Brief description of what this concept covers."
}}

Rules:
- Extract 5-20 concepts depending on material complexity.
- Prerequisites must reference OTHER concepts in your list (use exact names).
- Foundational concepts with no prerequisites should have an empty array [].
- Order concepts from foundational to advanced.
- Be specific — "Linear Regression" not "Math".
"""


def extract_concepts(chunks: list[dict], max_chunks: int = 40) -> list[dict]:
    """
    Given a list of NIR chunk dicts, use the LLM to extract
    concepts and their prerequisite relationships.
    """
    client = _get_client()

    # Build the chunks text for the prompt (limit to max_chunks)
    selected = chunks[:max_chunks]
    chunks_text = ""
    for c in selected:
        pointer = c.get("pointer", "unknown")
        text = c.get("text_content", "")
        # Truncate very long chunks
        if len(text) > 800:
            text = text[:800] + "…"
        chunks_text += f"\n---\n[{pointer}]\n{text}\n"

    prompt = CONCEPT_EXTRACTION_PROMPT.format(chunks_text=chunks_text)

    response = client.chat.completions.create(
        model=NVIDIA_LLM_MODEL,
        extra_body=LLM_EXTRA_BODY,
        messages=[
            {"role": "system", "content": "You are an expert academic curriculum designer. Always respond with valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        temperature=0.3,
        max_tokens=4000,
    )

    raw = response.choices[0].message.content or ""

    # Parse JSON from the response (handle markdown code blocks)
    raw = raw.strip()
    if raw.startswith("```"):
        # Remove markdown code fences
        lines = raw.split("\n")
        raw = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
        raw = raw.strip()

    try:
        concepts = json.loads(raw)
        if isinstance(concepts, list):
            return _clean_concepts(concepts)
    except json.JSONDecodeError:
        # Try to find JSON array in the response
        start = raw.find("[")
        end = raw.rfind("]")
        if start >= 0 and end > start:
            try:
                concepts = json.loads(raw[start : end + 1])
                if isinstance(concepts, list):
                    return _clean_concepts(concepts)
            except json.JSONDecodeError:
                pass

    return []


PREREQUISITE_REFINEMENT_PROMPT = """\
You are an expert at identifying learning prerequisites. Given these concepts and their initial prerequisite guesses, refine the prerequisite relationships.

CONCEPTS:
{concepts_json}

SIMILAR CHUNK PAIRS (concepts that appear in semantically similar content):
{similarity_hints}

Refine the prerequisites by:
1. Removing incorrect prerequisites (concept A doesn't actually require B).
2. Adding missing prerequisites you can infer from the content.
3. Ensuring no circular dependencies (A→B→C→A is invalid).
4. Ensuring foundational concepts have empty prerequisite arrays.

Respond with ONLY a valid JSON array in the same format:
[{{"concept": "...", "prerequisites": ["..."], "description": "..."}}]
"""


def refine_prerequisites(
    concepts: list[dict],
    similarity_hints: list[dict] | None = None,
) -> list[dict]:
    """
    Use the LLM to refine prerequisite relationships,
    incorporating semantic similarity hints.
    """
    client = _get_client()

    concepts_json = json.dumps(concepts, indent=2)
    hints_text = ""
    if similarity_hints:
        for hint in similarity_hints[:20]:  # Limit hints
            hints_text += f"- \"{hint['concept_a']}\" is semantically related to \"{hint['concept_b']}\" (similarity: {hint['score']:.2f})\n"
    else:
        hints_text = "No similarity data available."

    prompt = PREREQUISITE_REFINEMENT_PROMPT.format(
        concepts_json=concepts_json,
        similarity_hints=hints_text,
    )

    response = client.chat.completions.create(
        model=NVIDIA_LLM_MODEL,
        extra_body=LLM_EXTRA_BODY,
        messages=[
            {"role": "system", "content": "You are an expert academic curriculum designer. Always respond with valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        temperature=0.2,
        max_tokens=4000,
    )

    raw = response.choices[0].message.content or ""
    raw = raw.strip()
    if raw.startswith("```"):
        lines = raw.split("\n")
        raw = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
        raw = raw.strip()

    try:
        refined = json.loads(raw)
        if isinstance(refined, list):
            return _clean_concepts(refined)
    except json.JSONDecodeError:
        start = raw.find("[")
        end = raw.rfind("]")
        if start >= 0 and end > start:
            try:
                refined = json.loads(raw[start : end + 1])
                if isinstance(refined, list):
                    return _clean_concepts(refined)
            except json.JSONDecodeError:
                pass

    # Fallback: return original concepts unchanged
    return concepts


def build_concepts(chunks: list[dict]) -> list[dict]:
    """Extract the concepts and work out their prerequisites. Empty if the LLM found none."""
    concepts = extract_concepts(chunks)
    if not concepts:
        return []
    try:
        hints = embeddings.similarity_hints([c["concept"] for c in concepts])
    except Exception as e:
        print(f"Continuing without similarity hints: {e}")
        hints = []
    return refine_prerequisites(concepts, hints)
