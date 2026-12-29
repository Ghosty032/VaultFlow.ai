"""
Command line for the evals. Run from the backend folder:
    python -m evals run
    python -m evals compare
"""
import argparse
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import embeddings
from config import CHAT_CHUNKS, EMBED_MODEL, NVIDIA_LLM_MODEL
from evals import dataset, measure, report, scoring

HERE = Path(__file__).parent
RESULTS = HERE / "results"


def _git(*args: str) -> str:
    try:
        return subprocess.run(["git", *args], cwd=HERE, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def run(args: argparse.Namespace) -> None:
    folders = dataset.find_subjects(args.data, args.subject, args.held_out)
    if not folders:
        raise SystemExit(f"No subjects to run in {args.data}. Each needs a folder with a {dataset.QUESTIONS_FILE}.")
    embeddings.generate_query_embedding("Load the model before timing it")

    subjects = []
    for folder in folders:
        print(f"{folder.name}: reading files", flush=True)
        subject = dataset.load_subject(folder)
        questions = subject.questions[: args.limit]
        if not subject.chunks:
            print(f"{folder.name}: skipped, nothing in it could be read. {' '.join(subject.problems)}")
            continue
        result = {
            "name": subject.name,
            "problems": subject.problems,
            "chunks": measure.describe_chunks(subject),
            "questions": [],
        }
        for i, question in enumerate(questions, start=1):
            result["questions"].append(measure.run_question(subject, question, "chat" in args.parts))
            if "chat" in args.parts:
                print(f"{folder.name}: question {i} of {len(questions)}", flush=True)
        if "roadmap" in args.parts:
            print(f"{folder.name}: building a roadmap", flush=True)
            result["roadmap"] = measure.run_roadmap(subject)
        subjects.append(result)
    if not subjects:
        raise SystemExit("Nothing was measured.")

    now = datetime.now()
    record = {
        "when": now.isoformat(timespec="seconds"),
        "label": args.label,
        "data": str(args.data.resolve()),
        "settings": {
            "commit": _git("rev-parse", "--short", "HEAD") + (" + uncommitted changes" if _git("status", "--porcelain") else ""),
            "chat model": NVIDIA_LLM_MODEL,
            "judge model": scoring.JUDGE_MODEL,
            "search model": EMBED_MODEL,
            "chunks per answer": CHAT_CHUNKS,
            "chunks": sum(s["chunks"]["count"] for s in subjects),
            "typical chunk size": sorted(s["chunks"]["typical_chars"] for s in subjects)[len(subjects) // 2],
        },
        "subjects": subjects,
    }
    RESULTS.mkdir(exist_ok=True)
    name = "_".join(filter(None, [now.strftime("%Y-%m-%d_%H%M%S"), measure.safe_name(args.label)]))
    path = RESULTS / f"{name}.json"
    path.write_text(json.dumps(record, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"\n{report.show_run(record)}\n")
    for s in subjects:
        c = s["chunks"]
        speed = f", {c['embed_seconds'] / c['embedded']:.2f} s each to prepare" if c["embedded"] else ""
        print(f"{s['name']}: {c['count']} chunks, typically {c['typical_chars']} characters, longest {c['longest_chars']}{speed}")
    print(f"Saved as {path.name}")


def _load(name: str) -> dict:
    path = RESULTS / (name if name.endswith(".json") else f"{name}.json")
    if not path.exists():
        raise SystemExit(f"No saved run called {name}. Look in {RESULTS}.")
    return json.loads(path.read_text(encoding="utf-8"))


def compare(args: argparse.Namespace) -> None:
    if len(args.runs) == 2:
        names = args.runs
    elif args.runs:
        raise SystemExit("Give two runs to compare, or none for the last two.")
    else:
        saved = sorted(p.name for p in RESULTS.glob("*.json"))
        latest = _load(saved[-1]) if saved else {}
        names = [n for n in saved if _load(n)["data"] == latest["data"]][-2:]
        if len(names) < 2:
            raise SystemExit("There aren't two saved runs on the same data yet.")
    print(f"Before: {names[0]}\nAfter:  {names[1]}\n")
    print(report.compare(*map(_load, names)))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(prog="python -m evals", description="Score search, chat and roadmaps.")
    commands = parser.add_subparsers(required=True)

    r = commands.add_parser("run", help="measure the current code and save the scores")
    r.add_argument("--data", type=Path, default=HERE / "sample", help="folder with one folder per subject")
    r.add_argument(
        "--parts", nargs="+", choices=["search", "chat", "roadmap"], default=["search"],
        help="search is free and quick, and always runs; chat and roadmap send text to the AI service",
    )
    r.add_argument("--subject", nargs="+", help="only these subjects")
    r.add_argument("--held-out", action="store_true", help="only the subjects kept aside for a final check")
    r.add_argument("--limit", type=int, help="only the first few questions of each subject")
    r.add_argument("--label", default="", help="a few words on what you changed")
    r.set_defaults(func=run)

    c = commands.add_parser("compare", help="compare two saved runs, by default the last two on the same data")
    c.add_argument("runs", nargs="*")
    c.set_defaults(func=compare)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
