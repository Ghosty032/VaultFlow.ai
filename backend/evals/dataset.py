"""
Loads the subjects to test: one folder each, holding study files and a questions.json.
"""
import hashlib
import json
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

import embeddings
import parsers
from config import ALLOWED_EXTENSIONS, EMBED_MODEL

QUESTIONS_FILE = "questions.json"
# Exam papers would hand search the questions and their answers
NOT_STUDY_MATERIAL = {"past-papers"}
CACHE_DIR = Path(__file__).parent / "results" / "cache"


@dataclass
class Question:
    text: str
    answer: str | None  # None if the notes don't cover it, so the app should say so
    evidence: list[str]  # quotes from the notes that hold the answer
    source: str


@dataclass
class Subject:
    name: str
    questions: list[Question]
    topics: list[str]
    order: list[tuple[str, str]]
    chunks: list[dict] = field(default_factory=list)  # as the database returns them
    problems: list[str] = field(default_factory=list)
    embedded: int = 0  # chunks embedded now rather than read from the cache
    embed_seconds: float = 0.0


def find_subjects(data: Path, names: list[str] | None, held_out: bool) -> list[Path]:
    """List the subject folders to run. Held-out subjects run on their own, only when asked for."""
    folders = sorted(p.parent for p in data.glob(f"*/{QUESTIONS_FILE}"))
    if names:
        unknown = set(names) - {p.name for p in folders}
        if unknown:
            raise SystemExit(f"No {QUESTIONS_FILE} for: {', '.join(sorted(unknown))}")
        return [p for p in folders if p.name in names]
    return [p for p in folders if bool(_read(p).get("held_out")) == held_out]


def _read(folder: Path) -> dict:
    try:
        return json.loads((folder / QUESTIONS_FILE).read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        raise SystemExit(f"{folder / QUESTIONS_FILE} isn't valid JSON: {e}") from e


def load_subject(folder: Path) -> Subject:
    """Parse and embed a subject's files the way an upload would."""
    raw = _read(folder)
    subject = Subject(
        name=folder.name,
        questions=[_question(q, folder) for q in raw.get("questions", [])],
        topics=raw.get("topics", []),
        order=[tuple(pair) for pair in raw.get("order", [])],
    )

    for path in sorted(folder.rglob("*")):
        relative = path.relative_to(folder)
        if not path.is_file() or path.name == QUESTIONS_FILE or NOT_STUDY_MATERIAL & set(relative.parts):
            continue
        extension = path.suffix.lstrip(".").lower()
        if extension not in ALLOWED_EXTENSIONS:
            subject.problems.append(f"{relative}: .{extension} files can't be read")
            continue
        try:
            chunks = parsers.parse_file(path.read_bytes(), path.name, extension, str(relative))
        except Exception as e:
            subject.problems.append(f"{relative}: {e}")
            continue
        if not chunks:
            subject.problems.append(f"{relative}: no readable text")
        subject.chunks += chunks

    _embed(subject)
    return subject


def _question(raw: dict, folder: Path) -> Question:
    evidence = raw.get("evidence") or []
    if isinstance(evidence, str):
        evidence = [evidence]
    question = Question(raw["question"], raw.get("answer"), evidence, raw.get("source", "unknown"))
    if question.answer and not evidence:
        raise SystemExit(f"{folder.name}: \"{question.text}\" has an answer but no evidence from the notes.")
    return question


def _embed(subject: Subject) -> None:
    """Embed the chunks, reusing vectors from earlier runs. Changing embeddings.py or the model starts afresh."""
    code = Path(embeddings.__file__).read_bytes()
    version = hashlib.sha256(EMBED_MODEL.encode() + code).hexdigest()[:16]
    cache_file = CACHE_DIR / f"{version}.npz"
    cache = dict(np.load(cache_file)) if cache_file.exists() else {}

    keys = [hashlib.sha256(c["text_content"].encode()).hexdigest() for c in subject.chunks]
    missing = {k: c["text_content"] for k, c in zip(keys, subject.chunks) if k not in cache}
    if missing:
        embeddings.generate_query_embedding("Load the model before timing it")
        start = time.perf_counter()
        vectors = embeddings.generate_embeddings_batch(list(missing.values()))
        subject.embed_seconds = time.perf_counter() - start
        subject.embedded = len(missing)
        cache.update(zip(missing, np.asarray(vectors, dtype=np.float32)))
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        np.savez(cache_file, **cache)

    for key, chunk in zip(keys, subject.chunks):
        chunk["embedding"] = cache[key].tobytes()
