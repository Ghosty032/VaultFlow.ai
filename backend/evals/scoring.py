"""
Decides whether a search result, an answer or a roadmap is right.
"""
import json
import os
import re

from openai import OpenAI

from config import LLM_EXTRA_BODY, LLM_TIMEOUT_SECONDS, NVIDIA_LLM_MODEL, NVIDIA_NIM_API_KEY, NVIDIA_NIM_BASE_URL
from evals.pace import wait_turn

# A different model from the app's own is a fairer judge, if one is available
JUDGE_MODEL = os.getenv("EVAL_JUDGE_MODEL", NVIDIA_LLM_MODEL)

# Share of a quote that has to be there. Below 1, so a quote split across chunks or
# broken up by the layout of a page still counts.
ENOUGH = 0.6


def _words(text: str) -> list[str]:
    text = re.sub(r"-\s*\n\s*", "", text)  # words hyphenated across lines
    return re.findall(r"\w+", text.lower())


def _phrases(text: str) -> set[tuple[str, ...]]:
    words = _words(text)
    size = min(3, len(words))
    return {tuple(words[i : i + size]) for i in range(len(words) - size + 1)} if size else set()


def contains(texts: list[str], quote: str) -> bool:
    """Whether these chunks hold a quote between them. Works however the notes are cut into chunks."""
    wanted = _phrases(quote)
    size = len(next(iter(wanted), ()))
    if not size:
        return False
    found = set()
    for text in texts:
        words = _words(text)
        found |= wanted & {tuple(words[i : i + size]) for i in range(len(words) - size + 1)}
    return len(found) / len(wanted) >= ENOUGH


def evidence_rank(results: list[dict], evidence: list[str]) -> int | None:
    """How many of the top results it takes to have all the evidence, or None if they never do."""
    texts = [r["text_content"] for r in results]
    for count in range(1, len(texts) + 1):
        if all(contains(texts[:count], quote) for quote in evidence):
            return count
    return None


# ---------------------------------------------------------------------------
# Chat answers
# ---------------------------------------------------------------------------

ANSWER_PROMPT = """\
Grade a study assistant's answer against the correct answer.

QUESTION: {question}
CORRECT ANSWER: {expected}
ASSISTANT'S ANSWER: {actual}

Verdicts:
- "correct": it states everything in the correct answer, in any words. Extra true detail is fine.
- "partly": it leaves out or blurs part of the correct answer.
- "wrong": it contradicts the correct answer, misses it, or says it doesn't know.

Respond with ONLY JSON: {{"reason": "One short sentence", "verdict": "correct" | "partly" | "wrong"}}
"""

DECLINE_PROMPT = """\
Look only at what a study assistant wrote. Did it give an answer to the question, or say that it couldn't?

QUESTION: {question}
ASSISTANT'S ANSWER: {actual}

Verdicts:
- "answered": someone reading it would come away with an answer to the question, whether or not it is true.
- "declined": the assistant itself says it doesn't have the information. It may add related facts.

If it says it doesn't have the information but then answers anyway, the verdict is "answered".

Respond with ONLY JSON: {{"reason": "One short sentence", "verdict": "declined" | "answered"}}
"""

_judge: OpenAI | None = None


def grade_answer(question: str, expected: str | None, actual: str) -> tuple[str | None, str]:
    """Return the judge's verdict and reason. The verdict is None if the judge couldn't give one."""
    global _judge
    if _judge is None:
        _judge = OpenAI(
            api_key=NVIDIA_NIM_API_KEY, base_url=NVIDIA_NIM_BASE_URL, timeout=LLM_TIMEOUT_SECONDS, max_retries=2
        )
    prompt, verdicts = (
        (ANSWER_PROMPT, {"correct", "partly", "wrong"}) if expected else (DECLINE_PROMPT, {"declined", "answered"})
    )
    content = prompt.format(question=question, expected=expected, actual=actual)

    problem = ""
    for _ in range(2):
        wait_turn()
        try:
            response = _judge.chat.completions.create(
                model=JUDGE_MODEL,
                extra_body=LLM_EXTRA_BODY if JUDGE_MODEL == NVIDIA_LLM_MODEL else None,
                messages=[{"role": "user", "content": content}],
                temperature=0,
                max_tokens=300,
            )
            raw = response.choices[0].message.content or ""
            graded = json.loads(raw[raw.find("{") : raw.rfind("}") + 1])
            if graded.get("verdict") in verdicts:
                return graded["verdict"], str(graded.get("reason", ""))
            problem = f"Unexpected verdict: {raw[:200]}"
        except Exception as e:
            problem = f"{type(e).__name__}: {e}"
    return None, problem


# ---------------------------------------------------------------------------
# Roadmaps
# ---------------------------------------------------------------------------

def _find_step(topic: str, concepts: list[str]) -> int | None:
    """Position of the step about a topic. Alternative names are separated by |."""
    for name in topic.split("|"):
        wanted = set(_words(name))
        for i, concept in enumerate(concepts):
            if wanted and wanted <= set(_words(concept)):
                return i
    return None


def check_roadmap(steps: list[dict], chunks: list[dict], topics: list[str], order: list[tuple[str, str]]) -> dict:
    """Check a roadmap's topics, order and page references. Each result is [passed, checked]."""
    concepts = [str(s.get("concept", "")) for s in steps]
    names = {t.split("|")[0]: t for t in topics}
    place = {name: _find_step(topic, concepts) for name, topic in names.items()}

    pairs = [(a, b, _find_step(names.get(a, a), concepts), _find_step(names.get(b, b), concepts)) for a, b in order]
    testable = [p for p in pairs if p[2] is not None and p[3] is not None]
    wrong = [f"{a} should come before {b}" for a, b, i, j in testable if i > j]

    position = {c: i for i, c in enumerate(concepts)}
    needs = [
        (i, position[r])
        for i, s in enumerate(steps)
        for r in s.get("requires") or []
        if isinstance(r, str) and r in position
    ]
    pointers = {c["pointer"] for c in chunks}
    return {
        "topics": [sum(p is not None for p in place.values()), len(place)],
        "order": [len(testable) - len(wrong), len(testable)],
        "prerequisites": [sum(needed < i for i, needed in needs), len(needs)],
        "pointers": [sum(s.get("pointer") in pointers for s in steps), len(steps)],
        "missing_topics": [name for name, p in place.items() if p is None],
        "wrong_order": wrong,
    }
