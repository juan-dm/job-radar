"""Hand-label the eval listings (build plan step 5).

Run from the repo root:
    python3 evals/label.py              next listing without a label, dev set first
    python3 evals/label.py --split dev  only the dev set
    python3 evals/label.py --job 6014   label one listing (again)

Reads evals/data/listings.jsonl, written by `npm run eval -- export`
(gitignored: companies wrote the text). Writes evals/data/labels.jsonl
(committed) after every listing. It never shows the model's answers: the
labels must be blind. The rules for each field: evals/labelling-guide.md.

Standard library only, so it runs with any Python 3.10 or later, on the
Mac or the PC, without installing anything.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

GUIDE_VERSION = 1

HERE = Path(__file__).resolve().parent
LISTINGS = HERE / "data" / "listings.jsonl"
LABELS = HERE / "data" / "labels.jsonl"

# Shortcut letter → value. The values match job_extractions' columns.
LEVELS = {"i": "intern", "g": "graduate", "j": "junior", "o": "other"}
ROLE_FAMILIES = {
    "s": "swe",
    "a": "ai",
    "d": "data",
    "p": "product",
    "f": "fde_solutions",
    "g": "growth_gtm",
    "o": "other",
}
VISA = {"y": "yes", "n": "no", "": "not_stated"}

# Language names accepted as well as two-letter codes.
LANGUAGE_NAMES = {
    "english": "en",
    "german": "de",
    "french": "fr",
    "spanish": "es",
    "dutch": "nl",
    "italian": "it",
    "portuguese": "pt",
    "polish": "pl",
    "swedish": "sv",
    "norwegian": "no",
    "danish": "da",
}

# Words that usually decide a field, coloured on screen: (field, ANSI colour, pattern).
# Only a help for the eye; the guide's rules decide the label.
HIGHLIGHTS = [
    (
        "level",
        "33",  # yellow
        r"\b(?:intern(?:ship)?s?|graduates?|new grads?|junior|entry[- ]level|working students?|trainees?|senior"
        r"|werkstudent\w*|praktik\w*|stagiaires?|alternance|apprenti\w*|pr[aá]cticas|becari[oa]s?|stagiair\w*"
        r"|\d+\+? ?(?:years|yrs|jahre|ans|años|jaar))\b",
    ),
    (
        "languages",
        "36",  # cyan
        r"\b(?:english|german|french|spanish|dutch|italian|portuguese|deutsch\w*|englisch\w*|franz[öo]sisch\w*"
        r"|anglais|fran[çc]ais|allemand|espagnol|ingl[eé]s|espa[ñn]ol|alem[aá]n|franc[eé]s|engels|nederlands"
        r"|duits|fluent\w*|fluency|native|bilingu\w*|flie[ßs]end\w*|courant|vloeiend|muttersprach\w*|[abc][12])\b",
    ),
    (
        "grad year",
        "35",  # magenta
        r"\b(?:20[2-3]\d|graduat\w*|class of|abschluss\w*|absolvent\w*|dipl[oô]m\w*|titulad\w*|licenciad\w*"
        r"|afgestudeerd\w*|afstude\w*|final[- ]year|penultimate)\b",
    ),
    (
        "visa",
        "31",  # red
        r"\b(?:visas?|sponsor\w*|right to work|work permits?|work authori[sz]ation|eligible to work"
        r"|authori[sz]ed to work|arbeitserlaubnis|aufenthalt\w*|permis de travail|autorisation de travail"
        r"|permiso de trabajo|werkvergunning|citizenship|nationality|relocat\w*)\b",
    ),
]
PATTERNS = [(field, colour, re.compile(pattern, re.IGNORECASE)) for field, colour, pattern in HIGHLIGHTS]

HELP = {
    "level": "intern: still studying (Werkstudent, stage, alternance…). graduate: programme or role for recent "
    "graduates, or an internship only for graduates. junior: ~0–2 years, not graduate-specific. other: more "
    "experience, Ausbildung, talent pools. Several levels → the most junior.",
    "role": "swe, ai (ML, applied/AI scientist), data (analytics, BI, data eng.), product (PM, design), "
    "fde_solutions (solutions/sales/customer engineer, solution consultant; value engineers and implementation "
    "specialists only if they build or configure the product for clients), growth_gtm (sales, SDR, marketing, "
    "customer success, value engineers by default), other (finance, HR, legal, ops, customer support, strategy, founders associate, "
    "hardware). Rules marked [beyond v2] in the guide apply.",
    "cities": "English names (Munich, Cologne). Location line + what the text says about this job. "
    "No 'Remote', countries or regions.",
    "languages": "Two-letter codes (en, de, fr) or names. Required only: fluent, native, C1, 'German speaking'. "
    "Not 'a plus'. The listing's own language alone doesn't count.",
    "stack": "Named tech and job software (Python, AWS, Salesforce, Figma). Not Excel, Google Workspace, Slack, "
    "Notion, LinkedIn, or categories like 'CRM'. Usual names: Salesforce not SFDC.",
    "grad": "2027, or a range 2026-2028. A start year isn't a graduation year. Enter = not stated.",
    "visa": "y: sponsors or open to those who need it. n: must already have the right to work / can't sponsor. "
    "Enter: not stated (relocation alone isn't a visa).",
    "language": "The language the job description is mainly written in.",
}


class Quit(Exception):
    """The labeller typed q: stop without saving the current listing."""


# --- Reading and checking answers (pure functions, tested in test_label.py) ---


def parse_choice(answer: str, choices: dict[str, str]) -> str:
    """A shortcut letter or a full value, case ignored."""
    answer = answer.strip().lower()
    if answer in choices:
        return choices[answer]
    if answer in choices.values():
        return answer
    raise ValueError("type one of: " + ", ".join(f"{key} {value}" for key, value in choices.items() if key))


def parse_list(answer: str) -> list[str]:
    """Comma-separated items, trimmed, repeats removed, order kept. Empty or '-' → []."""
    items: list[str] = []
    for item in answer.split(","):
        item = item.strip()
        if item and item != "-" and item.lower() not in (seen.lower() for seen in items):
            items.append(item)
    return items


def parse_languages(answer: str) -> list[str]:
    """Two-letter codes or language names → lowercase codes."""
    codes: list[str] = []
    for item in parse_list(answer):
        code = LANGUAGE_NAMES.get(item.lower(), item.lower())
        if not re.fullmatch(r"[a-z]{2}", code):
            raise ValueError(f"'{item}' isn't a two-letter code (en, de, fr …) or a known language name")
        if code not in codes:
            codes.append(code)
    return codes


def parse_grad_years(answer: str) -> tuple[int | None, int | None]:
    """'' → not stated; '2027' → 2027 to 2027; '2026-2028' → 2026 to 2028."""
    answer = answer.strip()
    if not answer:
        return (None, None)
    match = re.fullmatch(r"(\d{4})(?:\s*[-–]\s*(\d{4}))?", answer)
    if not match:
        raise ValueError("type a year (2027) or a range (2026-2028), or press Enter")
    low = int(match.group(1))
    high = int(match.group(2) or low)
    if not (2000 <= low <= 2100 and 2000 <= high <= 2100):
        raise ValueError("years must be between 2000 and 2100")
    if low > high:
        raise ValueError("the first year must not be after the second")
    return (low, high)


def parse_listing_language(answer: str, guess: str) -> str:
    """Enter keeps the guess; otherwise a code or a name."""
    if not answer.strip():
        return guess
    codes = parse_languages(answer)
    if len(codes) != 1:
        raise ValueError("type one language")
    return codes[0]


# --- Showing a listing ---


def clean(text: str) -> str:
    """Removes control characters (escape codes included) except newlines and tabs, so listing
    text can't drive the terminal; and invisible direction and zero-width characters, which can
    make text look different from what it is."""
    return re.sub(r"[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]", "", text)


def description_part(text: str) -> str:
    """The description, without the labelled lines above it (the 'Posted:' date would always look like a year)."""
    marker = "\nDescription:\n"
    return text.split(marker, 1)[1] if marker in text else text


def find_hits(text: str) -> dict[str, list[str]]:
    """For each highlighted field, the distinct words found in the description, in order."""
    hits: dict[str, list[str]] = {field: [] for field, _, _ in PATTERNS}
    description = description_part(text)
    for field, _, pattern in PATTERNS:
        for match in pattern.finditer(description):
            word = match.group(0)
            if word.lower() not in (seen.lower() for seen in hits[field]):
                hits[field].append(word)
    return hits


def highlight(text: str, colour: bool) -> str:
    """The text with each field's words coloured. Overlapping matches: the first to start wins."""
    if not colour:
        return text
    spans: list[tuple[int, int, str]] = []
    for _, code, pattern in PATTERNS:
        spans.extend((match.start(), match.end(), code) for match in pattern.finditer(text))
    spans.sort()
    out: list[str] = []
    position = 0
    for start, end, code in spans:
        if start < position:
            continue  # overlaps a span already coloured
        out.append(text[position:start])
        out.append(f"\x1b[1;{code}m{text[start:end]}\x1b[0m")
        position = end
    out.append(text[position:])
    return "".join(out)


def legend(colour: bool) -> str:
    if not colour:
        return ""
    return "  ".join(f"\x1b[1;{code}m{field}\x1b[0m" for field, code, _ in HIGHLIGHTS)


def hint(words: list[str]) -> str:
    if not words:
        return "(no words found)"
    shown = ", ".join(words[:5])
    return f"(found: {shown}{' …' if len(words) > 5 else ''})"


# --- Files ---


def load_jsonl(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as file:
        return [json.loads(line) for line in file if line.strip()]


def load_labels(path: Path) -> dict[int, dict]:
    return {label["job_id"]: label for label in load_jsonl(path)} if path.exists() else {}


def save_labels(path: Path, labels: dict[int, dict]) -> None:
    """All labels, one per line, sorted by job id, so git diffs stay small. Written to a
    temporary file first and then moved into place, so a crash can't leave half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [json.dumps(labels[job_id], ensure_ascii=False) for job_id in sorted(labels)]
    handle, temporary = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(handle, "w", encoding="utf-8", newline="\n") as file:
            file.write("\n".join(lines) + "\n")
        os.replace(temporary, path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)  # don't leave a stray .tmp file behind
        raise


# --- Asking ---


def ask(question: str, parse, help_key: str):
    """Asks until the answer parses. 'q' quits, '?' shows the rule for this field."""
    while True:
        try:
            answer = input(question)
        except EOFError:
            raise Quit from None
        if answer.strip().lower() == "q":
            raise Quit
        if answer.strip() == "?":
            print(f"  {HELP[help_key]}")
            continue
        try:
            return parse(answer)
        except ValueError as problem:
            print(f"  {problem}")


def label_listing(listing: dict, progress: str, colour: bool) -> dict | None:
    """Shows one listing, asks for each field, and returns the label, or None to label it again."""
    text = clean(listing["text"])
    hits = find_hits(text)
    print("\n" + "=" * 80)
    print(f"{progress}  job {listing['job_id']} · {listing['country']} · {listing['split']}")
    if colour:
        print(f"Colours: {legend(colour)}")
    print("=" * 80)
    print(highlight(text, colour))
    print("-" * 80)
    print("Type ? for the rule, q to quit without saving this listing.")
    started = time.monotonic()

    level = ask("Level        [i]ntern [g]raduate [j]unior [o]ther: ", lambda a: parse_choice(a, LEVELS), "level")
    role = ask(
        "Role family  [s]we [a]i [d]ata [p]roduct [f]de_solutions [g]rowth_gtm [o]ther: ",
        lambda a: parse_choice(a, ROLE_FAMILIES),
        "role",
    )
    cities = ask("Cities       (comma-separated, Enter = none): ", parse_list, "cities")
    languages = ask(f"Languages    {hint(hits['languages'])} (en, de …; Enter = none): ", parse_languages, "languages")
    stack = ask("Stack        (comma-separated, Enter = none): ", parse_list, "stack")
    grad_min, grad_max = ask(
        f"Grad years   {hint(hits['grad year'])} (2027 or 2026-2028; Enter = not stated): ", parse_grad_years, "grad"
    )
    visa = ask(f"Visa         {hint(hits['visa'])} [y]es [n]o, Enter = not stated: ", lambda a: parse_choice(a, VISA), "visa")
    guess = listing.get("language_guess", "en")
    language = ask(f"Written in   [{guess}]: ", lambda a: parse_listing_language(a, guess), "language")
    try:
        note = input("Note         (optional): ").strip()
    except EOFError:
        raise Quit from None
    if note.lower() == "q":
        raise Quit
    seconds = round(time.monotonic() - started)

    label = {
        "job_id": listing["job_id"],
        "split": listing["split"],
        "level": level,
        "role_family": role,
        "cities": cities,
        "languages_required": languages,
        "stack": stack,
        "grad_year_min": grad_min,
        "grad_year_max": grad_max,
        "visa_sponsorship": visa,
        "listing_language": language,
        "note": note,
        "labeller": "juan",
        "guide_version": GUIDE_VERSION,
        "seconds": seconds,
        "labelled_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
    }
    grad = "not stated" if grad_min is None else (f"{grad_min}" if grad_min == grad_max else f"{grad_min}-{grad_max}")
    print(
        f"\n  {level} · {role} · cities {cities or '—'} · languages {languages or '—'} · stack {stack or '—'}"
        f"\n  grad {grad} · visa {visa} · written in {language}{' · note: ' + note if note else ''} · {seconds} s"
    )
    while True:
        try:
            choice = input("Enter = save, r = redo, q = quit without saving: ").strip().lower()
        except EOFError:
            raise Quit from None
        if choice == "":
            return label
        if choice == "r":
            return None
        if choice == "q":
            raise Quit


def main() -> int:
    parser = argparse.ArgumentParser(description="Hand-label the eval listings. Rules: evals/labelling-guide.md")
    parser.add_argument("--split", choices=["dev", "test"], help="label only this set")
    parser.add_argument("--job", type=int, help="label this listing, even if it has a label already")
    args = parser.parse_args()

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # Windows consoles default to another encoding
    if os.name == "nt":
        os.system("")  # turns on colour codes in older Windows consoles
    colour = sys.stdout.isatty() and "NO_COLOR" not in os.environ

    if not LISTINGS.exists():
        print(f"{LISTINGS} is missing: run `npm run eval -- export` first.")
        return 1
    listings = load_jsonl(LISTINGS)
    labels = load_labels(LABELS)

    stray = sorted(set(labels) - {listing["job_id"] for listing in listings})
    if stray:
        print(f"Warning: labels for jobs that aren't in the listings file: {stray}")

    if args.job is not None:
        queue = [listing for listing in listings if listing["job_id"] == args.job]
        if not queue:
            print(f"Job {args.job} isn't in {LISTINGS.name}.")
            return 1
    else:
        pool = [listing for listing in listings if args.split in (None, listing["split"])]
        queue = [listing for listing in pool if listing["job_id"] not in labels]
        print(f"{len(pool) - len(queue)} of {len(pool)} listings labelled; {len(queue)} to go.")

    total = len(listings)
    try:
        for listing in queue:
            while True:
                label = label_listing(listing, f"[{len(labels)} of {total} labelled]", colour)
                if label is not None:
                    break
            labels[listing["job_id"]] = label
            save_labels(LABELS, labels)
            print(f"  Saved ({len(labels)} of {total} labelled).")
    except (Quit, KeyboardInterrupt):
        print(f"\nStopped. {len(labels)} of {total} labelled; the listing on screen wasn't saved.")
        return 0
    print("\nNothing left to label" + (f" in the {args.split} set." if args.split else "."))
    return 0


if __name__ == "__main__":
    sys.exit(main())
