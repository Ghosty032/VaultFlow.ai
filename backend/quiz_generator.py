"""
VaultFlow.ai — Quiz Generator
Writes short multiple-choice checks for a roadmap step from the student's own
notes. Every question must quote the notes; ones that don't are thrown away.
"""
import json
import random
import re
from openai import OpenAI

from config import (
    LLM_EXTRA_BODY,
    LLM_TIMEOUT_SECONDS,
    NVIDIA_LLM_MODEL,
    NVIDIA_NIM_API_KEY,
    NVIDIA_NIM_BASE_URL,
)

QUESTIONS_PER_QUIZ = 3
# Ask for spares, since some won't pass the checks
QUESTIONS_TO_REQUEST = 5
ENOUGH_QUESTIONS = 2
MAX_ATTEMPTS = 2
MIN_QUOTE_CHARS = 15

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


QUIZ_PROMPT = """\
Write {count} multiple-choice questions that check whether a student understood "{concept}".

NOTES:
{notes}

Respond with ONLY a valid JSON array. Each element must be:
{{
  "question": "The question",
  "correct": "The one correct answer",
  "wrong": ["Wrong answer", "Wrong answer", "Wrong answer"],
  "quote": "The sentence from the notes that proves the correct answer"
}}

Rules:
- Use ONLY facts stated in the notes. Do not use outside knowledge.
- "quote" MUST be copied word for word from the notes.
- Ask only about {concept}. The student may not have learned the other topics in the notes yet.
- Never mention "the notes" in a question. It must make sense to someone who can't see them.
- Wrong answers must be clearly false according to the notes, but believable, and similar in length to the correct one.
- Each question must test something different.
"""


def _normalise(text: str) -> str:
    """Ignore case, line breaks and typographic punctuation when comparing quotes."""
    text = text.lower().translate(str.maketrans("‘’“”–—", "''\"\"--"))
    return re.sub(r"\s+", " ", text).strip(" .\"'")


def _check_question(raw: dict, notes: list[dict]) -> dict | None:
    """Return a question ready to show, or None if it can't be trusted."""
    if not isinstance(raw, dict):
        return None
    question, correct, wrong, quote = (raw.get(k) for k in ("question", "correct", "wrong", "quote"))
    if not all(isinstance(v, str) and v.strip() for v in (question, correct, quote)) or not isinstance(wrong, list):
        return None

    # The student can't see "the notes" while answering
    if "the notes" in question.lower():
        return None

    options = [correct.strip(), *(w.strip() for w in wrong if isinstance(w, str) and w.strip())]
    if len(options) != 4 or len({_normalise(o) for o in options}) != 4:
        return None

    wanted = _normalise(quote)
    source = next((c for c in notes if wanted in _normalise(c["text_content"])), None)
    if len(wanted) < MIN_QUOTE_CHARS or source is None:
        return None

    random.shuffle(options)
    return {
        "question": question.strip(),
        "options": options,
        "answer": options.index(correct.strip()),
        "quote": quote.strip(),
        "pointer": source["pointer"],
    }


def _read_objects(text: str) -> list[dict]:
    """
    Read every well-formed JSON object in the text. The model sometimes garbles
    one question, which shouldn't cost us the others.
    """
    decoder = json.JSONDecoder()
    found = []
    position = text.find("{")
    while position != -1:
        try:
            value, end = decoder.raw_decode(text, position)
            found.append(value)
        except json.JSONDecodeError:
            end = position + 1
        position = text.find("{", end)
    return found


def _write_questions(concept: str, notes: list[dict]) -> list[dict]:
    notes_text = "\n".join(f"---\n{c['text_content'][:3000]}" for c in notes)
    response = _get_client().chat.completions.create(
        model=NVIDIA_LLM_MODEL,
        extra_body=LLM_EXTRA_BODY,
        messages=[
            {"role": "system", "content": "You are a careful teacher. Always respond with valid JSON only."},
            {
                "role": "user",
                "content": QUIZ_PROMPT.format(count=QUESTIONS_TO_REQUEST, concept=concept, notes=notes_text),
            },
        ],
        temperature=0.3,
        max_tokens=2500,
    )
    written = _read_objects(response.choices[0].message.content or "")
    return [q for q in (_check_question(w, notes) for w in written) if q]


def generate_quiz(concept: str, notes: list[dict]) -> list[dict]:
    """Write up to QUESTIONS_PER_QUIZ checked questions about a concept from the given chunks."""
    questions: dict[str, dict] = {}
    for _ in range(MAX_ATTEMPTS):
        for q in _write_questions(concept, notes):
            questions.setdefault(_normalise(q["quote"]), q)  # one question per fact
        if len(questions) >= ENOUGH_QUESTIONS:
            break
    return list(questions.values())[:QUESTIONS_PER_QUIZ]
