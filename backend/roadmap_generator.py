"""
VaultFlow.ai — Roadmap Generator
Uses an LLM (via NVIDIA NIM) to produce a sequenced learning roadmap
from NIR chunks + concept graph data.
"""
import json
from openai import OpenAI

from concept_extractor import clean_pointer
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


def _clean_steps(steps: list[dict]) -> list[dict]:
    for s in steps:
        if isinstance(s, dict) and "pointer" in s:
            s["pointer"] = clean_pointer(s["pointer"])
    return steps


ROADMAP_PROMPT = """\
You are an expert academic curriculum designer. Given the following concept graph and source material chunks, create a SEQUENCED LEARNING ROADMAP.

CONCEPT GRAPH (nodes = concepts, edges = prerequisites):
{graph_json}

SOURCE MATERIAL CHUNKS (with pointers):
{chunks_text}

Create a step-by-step roadmap where a student progresses from foundational to advanced concepts. Each step MUST include:
1. "step" — ordinal number (1, 2, 3…)
2. "concept" — the concept name (MUST match a concept from the graph)
3. "pointer" — the source material pointer (MUST be copied exactly from the chunks above, NEVER invent a pointer)
4. "summary" — 2-3 sentences explaining what the student learns and why it precedes the next step
5. "requires" — array of concept names this step depends on (prerequisites)
6. "prerequisite_for" — array of concept names that depend on this step
7. "estimated_minutes" — estimated study time in minutes (5-60)
8. "difficulty" — one of: "beginner", "intermediate", "advanced"

Rules:
- Follow the topological order from the concept graph.
- Every concept from the graph MUST appear as exactly one step.
- Pointers MUST be copied verbatim from the source materials — NEVER generate new ones.
- If a concept spans multiple pointers, pick the most representative one.
- Keep summaries engaging and student-friendly.

Respond with ONLY a valid JSON array of step objects.
"""


def generate_roadmap(
    graph_data: dict, chunks: list[dict], max_chunks: int = 40
) -> list[dict]:
    """
    Generate a sequenced learning roadmap from concept graph + NIR chunks.
    Returns a list of roadmap step dicts.
    """
    client = _get_client()

    graph_json = json.dumps({
        "concepts": [
            {"name": n.get("id", ""), "description": n.get("description", "")}
            for n in graph_data.get("nodes", [])
        ],
        "edges": graph_data.get("edges", []),
        "topological_order": graph_data.get("topological_order", []),
    }, indent=2)

    selected = chunks[:max_chunks]
    chunks_text = ""
    for c in selected:
        pointer = c.get("pointer", "unknown")
        text = c.get("text_content", "")
        if len(text) > 600:
            text = text[:600] + "…"
        chunks_text += f"\n---\n[{pointer}]\n{text}\n"

    prompt = ROADMAP_PROMPT.format(graph_json=graph_json, chunks_text=chunks_text)

    response = client.chat.completions.create(
        model=NVIDIA_LLM_MODEL,
        extra_body=LLM_EXTRA_BODY,
        messages=[
            {"role": "system", "content": "You are an expert academic curriculum designer. Always respond with valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        temperature=0.3,
        max_tokens=6000,
    )

    raw = response.choices[0].message.content or ""
    raw = raw.strip()

    # Strip markdown code fences
    if raw.startswith("```"):
        lines = raw.split("\n")
        raw = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
        raw = raw.strip()

    try:
        steps = json.loads(raw)
        if isinstance(steps, list):
            return _clean_steps(steps)
    except json.JSONDecodeError:
        start = raw.find("[")
        end = raw.rfind("]")
        if start >= 0 and end > start:
            try:
                steps = json.loads(raw[start : end + 1])
                if isinstance(steps, list):
                    return _clean_steps(steps)
            except json.JSONDecodeError:
                pass

    return []
