"""
Runs the app's search, chat and roadmap code on a subject and records what happened.
"""
import json
import re
import time

import concept_extractor
import embeddings
import graph_builder
import qa_agent
import roadmap_generator
from config import CHAT_CHUNKS
from database import rank_chunks
from evals import scoring
from evals.dataset import Question, Subject
from evals.pace import wait_turn


def _ms_since(start: float) -> float:
    return round((time.perf_counter() - start) * 1000, 1)


def run_question(subject: Subject, question: Question, with_chat: bool) -> dict:
    """Search for a question, and optionally answer it from what was found."""
    embeddings.generate_query_embedding.cache_clear()
    start = time.perf_counter()
    results = rank_chunks(subject.chunks, embeddings.generate_query_embedding(question.text), CHAT_CHUNKS)
    record = {
        "question": question.text,
        "source": question.source,
        "answerable": question.answer is not None,
        "search_ms": _ms_since(start),
        "sent_chars": sum(len(r["text_content"]) for r in results),
        "found": [r["pointer"] for r in results],
    }
    if question.evidence:
        record["rank"] = scoring.evidence_rank(results, question.evidence)
        record["first"] = record["rank"] is not None and record["rank"] <= len(question.evidence)
        everything = [c["text_content"] for c in subject.chunks]
        # If no chunk has it, better ranking can't help: the parser lost it or the quote is wrong
        record["in_chunks"] = all(scoring.contains(everything, quote) for quote in question.evidence)
    if with_chat:
        record["chat"] = _chat(question, results, record["search_ms"])
    return record


def _chat(question: Question, results: list[dict], search_ms: float) -> dict:
    wait_turn()
    start = time.perf_counter()
    first_ms, answer = None, ""
    try:
        for event in qa_agent.answer_question_stream(question.text, results):
            if event.startswith("data: {"):
                first_ms = first_ms or _ms_since(start)
                answer += json.loads(event[6:])["token"]
    except Exception as e:
        return {"error": f"{type(e).__name__}: {e}"}
    if not answer.strip():
        return {"error": "The answer was empty."}

    total_ms = _ms_since(start)
    verdict, reason = scoring.grade_answer(question.text, question.answer, answer)
    return {
        "answer": answer,
        "verdict": verdict,
        "reason": reason,
        "cites_source": any(r["pointer"] in answer for r in results),
        "first_word_ms": round(search_ms + first_ms, 1),
        "total_ms": round(search_ms + total_ms, 1),
    }


def run_roadmap(subject: Subject) -> dict:
    """Build a roadmap the way the app does, without saving it."""
    chunks = [{k: v for k, v in c.items() if k != "embedding"} for c in subject.chunks]
    wait_turn()
    start = time.perf_counter()
    try:
        concepts = concept_extractor.build_concepts(chunks)
        if not concepts:
            return {"error": "No concepts were found."}
        graph = graph_builder.get_graph_data(graph_builder.build_graph(concepts))
        steps = [s for s in roadmap_generator.generate_roadmap(graph, chunks) if isinstance(s, dict)]
        if not steps:
            return {"error": "No roadmap was written."}
    except Exception as e:
        return {"error": f"{type(e).__name__}: {e}"}
    seconds = round(time.perf_counter() - start, 1)
    return {
        "seconds": seconds,
        "steps": [{k: s.get(k) for k in ("concept", "pointer", "requires")} for s in steps],
        **scoring.check_roadmap(steps, chunks, subject.topics, subject.order),
    }


def describe_chunks(subject: Subject) -> dict:
    sizes = sorted(len(c["text_content"]) for c in subject.chunks)
    return {
        "count": len(sizes),
        "typical_chars": sizes[len(sizes) // 2] if sizes else 0,
        "longest_chars": sizes[-1] if sizes else 0,
        "embedded": subject.embedded,
        "embed_seconds": round(subject.embed_seconds, 2),
    }


def safe_name(text: str) -> str:
    return re.sub(r"[^\w-]+", "-", text).strip("-")[:40]
