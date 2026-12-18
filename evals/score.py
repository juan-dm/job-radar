"""Score a prompt's stored answers against the eval labels (build plan step 5).

Run from the repo root:
    python3 evals/score.py                  prompt v2 on the dev set
    python3 evals/score.py --split test     the test set (only for versions that ship)
    python3 evals/score.py --prompt v3      another prompt's answers (answers-v3.jsonl)

Reads evals/data/labels.jsonl (committed) and evals/data/answers-<prompt>.jsonl,
written by `npm run eval -- answers` (gitignored). Writes
evals/results/<prompt>-<split>.md (committed): the score table and every miss.

The comparison rules are compare.py's, the same ones label.py --review uses, with
one difference: the stack isn't filtered here, so items the guide says don't count
(Excel, LinkedIn, "CRM") count against the model. A listing the model failed to
read is wrong on every field, since production fails on it too. Why:
docs/decisions.md, "Evals: scoring rules".

Standard library only, like label.py.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from compare import FIELDS, LIST_FIELDS, canonical, has_answer, same
from compare import value as field_value
from label import FIELD_NAMES, load_jsonl, show

HERE = Path(__file__).resolve().parent
LABELS = HERE / "data" / "labels.jsonl"
RESULTS = HERE / "results"
# Build plan step 5's bar for the two fields the site's pages are built on.
TARGET = 0.90
TARGET_FIELDS = ("level", "role_family")


def items(field: str, field_value_) -> set[str]:
    return {canonical(field, item) for item in field_value_ or []}


def score(labels: list[dict], answers: dict[int, dict]) -> dict[str, dict]:
    """Per field: correct and n; misses as (job_id, label value, answer value or None for a
    failed read); correct and n per listing language; and for list fields the item counts
    behind precision and recall (shared, in labels, in answers)."""
    result = {
        field: {"correct": 0, "n": 0, "misses": [], "by_language": {}, "shared": 0, "in_labels": 0, "in_answers": 0}
        for field in FIELDS
    }
    for label in labels:
        answer = answers.get(label["job_id"])
        read = has_answer(answer)
        language = label.get("listing_language") or "?"
        for field in FIELDS:
            entry = result[field]
            expected = field_value(label, field)
            got = field_value(answer, field) if read else None
            right = read and same(field, expected, got)
            entry["n"] += 1
            entry["correct"] += right
            counts = entry["by_language"].setdefault(language, [0, 0])
            counts[0] += right
            counts[1] += 1
            if not right:
                entry["misses"].append((label["job_id"], expected, got))
            if field in LIST_FIELDS:
                want, have = items(field, expected), items(field, got)
                entry["shared"] += len(want & have)
                entry["in_labels"] += len(want)
                entry["in_answers"] += len(have)
    return result


def tidy(field: str, field_value_) -> str:
    """A value for the results file: model answers are free text, so each item is put on one
    line and cut at 60 characters, keeping the file's layout and any stray text short."""
    def one(text) -> str:
        text = " ".join(str(text).split())
        return text if len(text) <= 60 else text[:59] + "…"
    if isinstance(field_value_, list):
        return show(field, [one(item) for item in field_value_])
    return one(show(field, field_value_))


def percent(part: int, whole: int) -> str:
    return "–" if whole == 0 else f"{round(100 * part / whole)}%"


def render(result: dict[str, dict], prompt: str, split: str, labels: list[dict]) -> str:
    """The results file: how it was made, the table, the target, then every miss."""
    n = len(labels)
    guides = sorted({label.get("guide_version") for label in labels}, key=str)
    failed = [job for job, _, got in result[FIELDS[0]]["misses"] if got is None]
    languages = sorted(result[FIELDS[0]]["by_language"], key=lambda lang: (-result[FIELDS[0]]["by_language"][lang][1], lang))
    lines = [
        f"# Prompt {prompt} on the {split} set",
        "",
        f"`python3 evals/score.py --prompt {prompt} --split {split}`: {n} labels (`evals/data/labels.jsonl`, guide "
        f"version {', '.join(map(str, guides))}) against {prompt}'s stored answers. Comparison rules: `evals/compare.py`. "
        "The stack isn't filtered: items the guide leaves out count against the model. "
        + (f"Failed reads, wrong on every field: job {', '.join(map(str, failed))}." if failed else "No failed reads."),
        "",
        "Accuracy is the share of listings where the whole field matches the label. For the list fields, "
        "precision is the share of the model's items that are in the label, and recall the share of the "
        "label's items the model found. A failed read adds the label's items to recall's count and none to precision's.",
        "",
        "| Field | Accuracy | Precision | Recall | " + " | ".join(f"{lang} ({result[FIELDS[0]]['by_language'][lang][1]})" for lang in languages) + " |",
        "|---|---|---|---|" + "---|" * len(languages),
    ]
    for field in FIELDS:
        entry = result[field]
        listed = field in LIST_FIELDS
        precision = f"{percent(entry['shared'], entry['in_answers'])} ({entry['shared']}/{entry['in_answers']})" if listed else ""
        recall = f"{percent(entry['shared'], entry['in_labels'])} ({entry['shared']}/{entry['in_labels']})" if listed else ""
        by_language = " | ".join(percent(*entry["by_language"].get(lang, [0, 0])) for lang in languages)
        lines.append(
            f"| {FIELD_NAMES[field]} | {percent(entry['correct'], entry['n'])} ({entry['correct']}/{entry['n']}) "
            f"| {precision} | {recall} | {by_language} |"
        )
    met = [field for field in TARGET_FIELDS if result[field]["n"] and result[field]["correct"] / result[field]["n"] >= TARGET]
    lines += [
        "",
        f"Target (build plan): at least {round(100 * TARGET)}% on level and role family. "
        + ("Met." if len(met) == len(TARGET_FIELDS) else f"Met on: {', '.join(FIELD_NAMES[f] for f in met) or 'neither'}."),
        "",
        "## Misses",
        "",
        f"Label, then {prompt}'s answer.",
    ]
    for field in FIELDS:
        misses = result[field]["misses"]
        lines += ["", f"### {FIELD_NAMES[field]} ({len(misses)})", ""]
        if not misses:
            lines.append("None.")
        for job, expected, got in misses:
            answer = "failed read" if got is None else tidy(field, got)
            lines.append(f"- job {job}: {tidy(field, expected)} · {answer}")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Score a prompt's stored answers against the eval labels.")
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--prompt", default="v2", help="prompt version whose answers to score (default v2)")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    answers_file = HERE / "data" / f"answers-{args.prompt}.jsonl"
    if not answers_file.exists():
        print(f"{answers_file} is missing: run `npm run eval -- answers` first.")
        return 1
    labels = sorted((label for label in load_jsonl(LABELS) if label.get("split") == args.split), key=lambda label: label["job_id"])
    if not labels:
        print(f"No labels for the {args.split} set yet.")
        return 1
    answers = {answer["job_id"]: answer for answer in load_jsonl(answers_file)}

    text = render(score(labels, answers), args.prompt, args.split, labels)
    RESULTS.mkdir(exist_ok=True)
    out = RESULTS / f"{args.prompt}-{args.split}.md"
    with open(out, "w", encoding="utf-8", newline="\n") as file:  # the same bytes on the Mac and the PC
        file.write(text)
    print(text.split("\n## Misses")[0].rstrip())
    print(f"\nWrote {out.relative_to(HERE.parent)}, with every miss.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
