"""Score a prompt's stored answers against the eval labels (build plan step 5).

Run from the repo root:
    python3 evals/score.py                  prompt v2 on the dev set
    python3 evals/score.py --split test     the test set (only for versions that ship)
    python3 evals/score.py --prompt v3      another prompt's answers (answers-v3.jsonl)

Reads evals/data/labels.jsonl (committed), evals/data/answers-<prompt>.jsonl,
written by `npm run eval -- answers`, and evals/data/listings.jsonl for each
listing's country, written by `npm run eval -- export` (both gitignored). Writes
evals/results/<prompt>-<split>.md (committed): the score table, the same split
by listing language and by country, and every miss.

The comparison rules are compare.py's, the same ones label.py --review uses, with
one difference: the stack isn't filtered here, so items the guide says don't count
(Excel, LinkedIn, "CRM") count against the model. A listing the model failed to
read is wrong on every field, since production fails on it too. Group scores
always show their counts, and a group under MIN_GROUP listings is marked too
small to compare. Why: docs/decisions.md, "Evals: scoring rules" and "Evals:
the test set".

Standard library only, like label.py.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from compare import FIELDS, LIST_FIELDS, canonical, has_answer, same
from compare import value as field_value
from label import FIELD_NAMES, LISTINGS, load_jsonl, show

HERE = Path(__file__).resolve().parent
LABELS = HERE / "data" / "labels.jsonl"
RESULTS = HERE / "results"
# Build plan step 5's bar for the two fields the site's pages are built on.
TARGET = 0.90
TARGET_FIELDS = ("level", "role_family")
# Group scores: by the language the listing is written in, and by its country.
GROUPS = ("language", "country")
# Under this many listings a group is too small to compare: one listing moves its score
# by more than 5 points.
MIN_GROUP = 20


def items(field: str, field_value_) -> set[str]:
    return {canonical(field, item) for item in field_value_ or []}


def score(labels: list[dict], answers: dict[int, dict], countries: dict[int, str] | None = None) -> dict[str, dict]:
    """Per field: correct and n; misses as (job_id, label value, answer value or None for a
    failed read); correct and n per group (`by`: listing language, and country from
    `countries`, job id → country); and for list fields the item counts behind precision
    and recall (shared, in labels, in answers)."""
    countries = countries or {}
    result = {
        field: {"correct": 0, "n": 0, "misses": [], "by": {group: {} for group in GROUPS},
                "shared": 0, "in_labels": 0, "in_answers": 0}
        for field in FIELDS
    }
    for label in labels:
        answer = answers.get(label["job_id"])
        read = has_answer(answer)
        groups = {"language": label.get("listing_language") or "?", "country": countries.get(label["job_id"]) or "?"}
        for field in FIELDS:
            entry = result[field]
            expected = field_value(label, field)
            got = field_value(answer, field) if read else None
            right = read and same(field, expected, got)
            entry["n"] += 1
            entry["correct"] += right
            for group, name in groups.items():
                counts = entry["by"][group].setdefault(name, [0, 0])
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


def group_table(result: dict[str, dict], group: str) -> list[str]:
    """One group's table: a column per group member, largest first, each headed with its
    listing count and marked when it's under MIN_GROUP; each cell accuracy with its counts."""
    sizes = {name: counts[1] for name, counts in result[FIELDS[0]]["by"][group].items()}
    names = sorted(sizes, key=lambda name: (-sizes[name], name))
    heads = [f"{name} ({sizes[name]}{', too small' if sizes[name] < MIN_GROUP else ''})" for name in names]
    lines = ["| Field | " + " | ".join(heads) + " |", "|---|" + "---|" * len(names)]
    for field in FIELDS:
        cells = [result[field]["by"][group][name] for name in names]
        lines.append(f"| {FIELD_NAMES[field]} | " + " | ".join(f"{percent(right, n)} ({right}/{n})" for right, n in cells) + " |")
    return lines


def render(result: dict[str, dict], prompt: str, split: str, labels: list[dict]) -> str:
    """The results file: how it was made, the table, the target, the group tables, then every miss."""
    n = len(labels)
    guides = sorted({label.get("guide_version") for label in labels}, key=str)
    failed = [job for job, _, got in result[FIELDS[0]]["misses"] if got is None]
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
        "| Field | Accuracy | Precision | Recall |",
        "|---|---|---|---|",
    ]
    for field in FIELDS:
        entry = result[field]
        listed = field in LIST_FIELDS
        precision = f"{percent(entry['shared'], entry['in_answers'])} ({entry['shared']}/{entry['in_answers']})" if listed else ""
        recall = f"{percent(entry['shared'], entry['in_labels'])} ({entry['shared']}/{entry['in_labels']})" if listed else ""
        lines.append(
            f"| {FIELD_NAMES[field]} | {percent(entry['correct'], entry['n'])} ({entry['correct']}/{entry['n']}) "
            f"| {precision} | {recall} |"
        )
    met = [field for field in TARGET_FIELDS if result[field]["n"] and result[field]["correct"] / result[field]["n"] >= TARGET]
    lines += [
        "",
        f"Target (build plan): at least {round(100 * TARGET)}% on level and role family. "
        + ("Met." if len(met) == len(TARGET_FIELDS) else f"Met on: {', '.join(FIELD_NAMES[f] for f in met) or 'neither'}.")
        + ("" if split == "test" else " A dev set is for comparing prompts: the target counts on the test set."),
        "",
        "## By listing language and by country",
        "",
        "Accuracy per group, with listings right / listings in the group. The language is the one the listing "
        f"is written in (the label's); the country is the listing's in the sample. A group under {MIN_GROUP} "
        "listings is marked \"too small\": one listing moves its score by more than 5 points, so it can't be "
        "compared with the other groups or between prompts.",
        "",
        "### By listing language",
        "",
        *group_table(result, "language"),
        "",
        "### By country",
        "",
        *group_table(result, "country"),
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
    parser.add_argument("--split", choices=["dev", "dev2", "test"], default="dev")
    parser.add_argument("--prompt", default="v2", help="prompt version whose answers to score (default v2)")
    parser.add_argument("--answers", type=Path, help="score this answers file instead of answers-<prompt>.jsonl")
    parser.add_argument("--out", type=Path, help="write the results file here instead of evals/results/")
    parser.add_argument("--sample", action="store_true",
                        help="score only the labels that have an answer in the file (the CI check reads a sample)")
    parser.add_argument("--min-score", type=float, help="exit 1 if level or role family scores below this (0 to 1)")
    parser.add_argument("--min-answered", type=int, default=0,
                        help="exit 1 if fewer listings than this have an answer (with --sample)")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    answers_file = args.answers or HERE / "data" / f"answers-{args.prompt}.jsonl"
    if not answers_file.exists():
        print(f"{answers_file} is missing: run `npm run eval -- answers` first.")
        return 1
    labels = sorted((label for label in load_jsonl(LABELS) if label.get("split") == args.split), key=lambda label: label["job_id"])
    if not labels:
        print(f"No labels for the {args.split} set yet.")
        return 1
    answers = {answer["job_id"]: answer for answer in load_jsonl(answers_file)}
    if args.sample:
        labels = [label for label in labels if label["job_id"] in answers]
    if len(labels) < args.min_answered:
        print(f"Only {len(labels)} listings have an answer; at least {args.min_answered} are needed.")
        return 1
    if not LISTINGS.exists():
        print(f"{LISTINGS} is missing (each listing's country): run `npm run eval -- export` first.")
        return 1
    countries = {listing["job_id"]: listing["country"] for listing in load_jsonl(LISTINGS)}

    scored = score(labels, answers, countries)
    text = render(scored, args.prompt, args.split, labels)
    out = args.out or RESULTS / f"{args.prompt}-{args.split}.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as file:  # the same bytes on the Mac and the PC
        file.write(text)
    print(text.split("\n## Misses")[0].rstrip())
    print(f"\nWrote {out}, with every miss.")
    if args.min_score is not None:
        low = [f"{field} {scored[field]['correct']}/{scored[field]['n']}" for field in TARGET_FIELDS
               if scored[field]["correct"] < args.min_score * scored[field]["n"]]
        if low:
            print(f"Below the minimum of {args.min_score:.0%}: {', '.join(low)}.")
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
