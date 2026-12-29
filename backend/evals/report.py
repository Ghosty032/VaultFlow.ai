"""
Turns recorded runs into tables, and compares two of them.
"""
import numpy as np

# Slowest acceptable times, checked against the slow end (95th percentile)
LIMITS = {"Search time": 200, "Chat, first word": 1500, "Roadmap time": 90_000}


def _count(passed: list[bool]) -> tuple | None:
    return ("count", sum(passed), len(passed)) if passed else None


def _time(values: list[float]) -> tuple | None:
    return ("time", float(np.median(values)), float(np.percentile(values, 95))) if values else None


def summarise(subjects: list[dict]) -> dict[str, tuple]:
    """Add up the results of one or more subjects. Counts are (passed, checked); times are (typical, slow end) in ms."""
    questions = [q for s in subjects for q in s["questions"]]
    with_evidence = [q for q in questions if "rank" in q]
    chats = [(q, q["chat"]) for q in questions if "chat" in q and "error" not in q["chat"]]
    graded = [(q, c["verdict"]) for q, c in chats if c["verdict"]]
    roadmaps = [s["roadmap"] for s in subjects if "roadmap" in s and "error" not in s["roadmap"]]

    def add(key: str) -> tuple | None:
        passed, checked = (sum(r[key][i] for r in roadmaps) for i in (0, 1))
        return ("count", passed, checked) if checked else None

    rows = {
        "Search finds the answer": _count([q["rank"] is not None for q in with_evidence]),
        "Search puts it first": _count([q["first"] for q in with_evidence if "first" in q]),
        "Text sent to the AI": ("size", float(np.median([q["sent_chars"] for q in questions]))) if questions else None,
        "Chat is correct": _count([v == "correct" for q, v in graded if q["answerable"]]),
        "Chat admits it doesn't know": _count([v == "declined" for q, v in graded if not q["answerable"]]),
        "Chat cites its source": _count([c["cites_source"] for q, c in chats if q["answerable"]]),
        "Roadmap has the topics": add("topics"),
        "Roadmap order is right": add("order"),
        "Prerequisites come first": add("prerequisites"),
        "Steps point to real pages": add("pointers"),
        "Search time": _time([q["search_ms"] for q in questions]),
        "Chat, first word": _time([c["first_word_ms"] for _, c in chats]),
        "Chat, full answer": _time([c["total_ms"] for _, c in chats]),
        "Roadmap time": _time([r["seconds"] * 1000 for r in roadmaps]),
    }
    return {name: value for name, value in rows.items() if value}


def _duration(ms: float) -> str:
    return f"{ms:.0f} ms" if ms < 1000 else f"{ms / 1000:.1f} s"


def _show(value: tuple | None) -> str:
    if value is None:
        return "-"
    kind, *numbers = value
    if kind == "count":
        return f"{numbers[0]}/{numbers[1]} ({numbers[0] / numbers[1]:.0%})"
    if kind == "time":
        return f"{_duration(numbers[0])}, slow {_duration(numbers[1])}"
    return f"{numbers[0]:,.0f} chars"


def _table(rows: list[list[str]]) -> str:
    widths = [max(len(row[i]) for row in rows) for i in range(len(rows[0]))]
    lines = ["  ".join(cell.ljust(w) for cell, w in zip(row, widths)).rstrip() for row in rows]
    return "\n".join([lines[0], "-" * len(lines[0]), *lines[1:]])


def show_run(run: dict) -> str:
    """Scores per subject, then everything that needs a look."""
    subjects = run["subjects"]
    columns = [(s["name"], summarise([s])) for s in subjects]
    if len(subjects) > 1:
        columns.append(("All", summarise(subjects)))
    names = list(summarise(subjects))
    out = [_table([["", *(c[0] for c in columns)], *([n, *(_show(c[1].get(n)) for c in columns)] for n in names)])]

    total = summarise(subjects)
    out += [
        f"OVER THE LIMIT: {name} is {_duration(total[name][2])} at the slow end, limit {_duration(limit)}"
        for name, limit in LIMITS.items()
        if name in total and total[name][2] > limit
    ]
    for s in subjects:
        notes = [f"File problem: {p}" for p in s["problems"]]
        for q in s["questions"]:
            if "rank" in q and not q["in_chunks"]:
                notes.append(f"Evidence isn't in any chunk (lost by the parser, or misquoted): {q['question']}")
            elif "rank" in q and q["rank"] is None:
                notes.append(f"Not found by search: {q['question']}")
            chat = q.get("chat", {})
            if "error" in chat:
                notes.append(f"Chat failed, not scored: {q['question']} ({chat['error']})")
            elif chat and chat["verdict"] is None:
                notes.append(f"Couldn't be graded, not scored: {q['question']} ({chat['reason']})")
            elif chat and chat["verdict"] not in ("correct", "declined"):
                notes.append(f"Chat {chat['verdict']}: {q['question']} ({chat['reason']})")
        roadmap = s.get("roadmap", {})
        if "error" in roadmap:
            notes.append(f"Roadmap failed, not scored: {roadmap['error']}")
        notes += [f"Topic missing from the roadmap: {t}" for t in roadmap.get("missing_topics", [])]
        notes += [f"Roadmap order: {w}" for w in roadmap.get("wrong_order", [])]
        if notes:
            out.append(f"{s['name']}\n" + "\n".join(f"  - {n}" for n in notes))
    return "\n\n".join(out)


def _shared(old: dict, new: dict) -> tuple[list[dict], list[dict], int]:
    """Cut two runs down to what both of them measured, so the scores can be compared."""
    before, after, dropped = [], [], 0
    new_subjects = {s["name"]: s for s in new["subjects"]}
    for a in old["subjects"]:
        b = new_subjects.pop(a["name"], None)
        if b is None:
            dropped += len(a["questions"])
            continue
        qa, qb = ({q["question"]: q for q in s["questions"]} for s in (a, b))
        both = [t for t in qa if t in qb]
        dropped += len(qa.keys() ^ qb.keys())
        pair = []
        for s, questions, other in ((a, qa, qb), (b, qb, qa)):
            kept = [{k: v for k, v in questions[t].items() if k != "chat" or "chat" in other[t]} for t in both]
            pair.append({**s, "questions": kept})
        if not ("roadmap" in a and "roadmap" in b):
            pair = [{k: v for k, v in s.items() if k != "roadmap"} for s in pair]
        before.append(pair[0])
        after.append(pair[1])
    dropped += sum(len(s["questions"]) for s in new_subjects.values())
    return before, after, dropped


def _change(old: tuple | None, new: tuple | None) -> str:
    if old is None or new is None:
        return ""
    if old[0] == "count":
        points = round(100 * (new[1] / new[2] - old[1] / old[2]))
        return "same" if points == 0 else f"{'better' if points > 0 else 'WORSE'} {points:+d} points"
    percent = 100 * (new[1] / old[1] - 1) if old[1] else 0
    if abs(percent) < 10:
        return "about the same"
    return f"{percent:+.0f}%"


def compare(old: dict, new: dict) -> str:
    before, after, dropped = _shared(old, new)
    if not before:
        return "These runs have no subjects in common."

    out = []
    for s_old, s_new in [*([([a], [b]) for a, b in zip(before, after)]), *([(before, after)] if len(before) > 1 else [])]:
        a, b = summarise(s_old), summarise(s_new)
        title = s_old[0]["name"] if len(s_old) == 1 else "All"
        rows = [[n, _show(a.get(n)), _show(b.get(n)), _change(a.get(n), b.get(n))] for n in {**a, **b}]
        out.append(_table([[title, "Before", "After", "Change"], *rows]))

    changed = []
    for a, b in zip(before, after):
        for qa, qb in zip(a["questions"], b["questions"]):
            name = f"{a['name']}: {qa['question']}"
            if (qa.get("rank") is None) != (qb.get("rank") is None):
                changed.append(f"{'Search lost' if qb.get('rank') is None else 'Search now finds'}: {name}")
            va, vb = (q.get("chat", {}).get("verdict") for q in (qa, qb))
            if va and vb and va != vb:
                changed.append(f"Chat {va} -> {vb}: {name}")
    if changed:
        out.append("Questions that changed\n" + "\n".join(f"  - {c}" for c in changed))

    settings = [
        f"  - {k}: {old['settings'].get(k)} -> {v}" for k, v in new["settings"].items() if old["settings"].get(k) != v
    ]
    if settings:
        out.append("Settings that changed\n" + "\n".join(settings))
    if dropped:
        out.append(f"{dropped} questions were only in one of the runs and are left out.")
    if any("chat" in q for s in after for q in s["questions"]):
        out.append("The AI words its answers differently each time, so a chat change of a question or two may be chance.")
    return "\n\n".join(out)
