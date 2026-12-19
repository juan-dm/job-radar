"""Label the eval listings, and review Claude's labels (build plan step 5).

Run from the repo root:
    python3 evals/label.py                    next listing without a label, dev set first
    python3 evals/label.py --split dev        only the dev set
    python3 evals/label.py --job 6014         label one listing (again)
    python3 evals/label.py --review           check Claude's labels where they disagree with v2
    python3 evals/label.py --review --split test   the same, test set only
    python3 evals/label.py --review --summary counts and progress per set, asks nothing
    python3 evals/label.py --review --list    every disagreement with both answers (after the review)

Reads evals/data/listings.jsonl, written by `npm run eval -- export`
(gitignored: companies wrote the text). Writes evals/data/labels.jsonl
(committed) after every answer. Labelling never shows the model's answers:
labels must be blind. --review reads evals/data/answers-v2.jsonl, written
by `npm run eval -- answers`, and shows the two answers as options 1 and 2
without saying whose is whose until you pick. The rules for each field:
evals/labelling-guide.md. Why Claude labels and Juan reviews:
docs/decisions.md, "Evals: Claude labels, checked by hand where Claude and
v2 disagree". On the dev set a second Claude pass answered the review
questions instead, and Juan checked 10 (evals/claude-review.md). On the
test set the second pass answered them all, with no hand check.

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

from compare import FIELDS, for_review, has_answer, pick_spread, same, stable_order
from compare import value as field_value

GUIDE_VERSION = 2

HERE = Path(__file__).resolve().parent
LISTINGS = HERE / "data" / "listings.jsonl"
LABELS = HERE / "data" / "labels.jsonl"

# --review checks Claude's labels against this prompt version's stored answers,
# written by `npm run eval -- answers` (gitignored).
REVIEW_AGAINST = "v2"
ANSWERS = HERE / "data" / f"answers-{REVIEW_AGAINST}.jsonl"
# Fields where Claude and the model agree that Juan labels blind, to measure the
# mistakes both make (docs/decisions.md, "Evals: Claude labels, …").
SPOT_CHECK_SIZE = 20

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


# The scored fields (compare.FIELDS): how each is asked and read, in labelling and in --review.
FIELD_PARSERS = {
    "level": lambda answer: parse_choice(answer, LEVELS),
    "role_family": lambda answer: parse_choice(answer, ROLE_FAMILIES),
    "cities": lambda answer: parse_list(answer),
    "languages_required": lambda answer: parse_languages(answer),
    "stack": lambda answer: parse_list(answer),
    "grad_years": lambda answer: parse_grad_years(answer),
    "visa_sponsorship": lambda answer: parse_choice(answer, VISA),
}
FIELD_HELP = {
    "level": "level",
    "role_family": "role",
    "cities": "cities",
    "languages_required": "languages",
    "stack": "stack",
    "grad_years": "grad",
    "visa_sponsorship": "visa",
}


def field_question(field: str, hits: dict[str, list[str]]) -> str:
    """The question asked for a field, with the words found in the listing where they help."""
    return {
        "level": "Level        [i]ntern [g]raduate [j]unior [o]ther: ",
        "role_family": "Role family  [s]we [a]i [d]ata [p]roduct [f]de_solutions [g]rowth_gtm [o]ther: ",
        "cities": "Cities       (comma-separated, Enter = none): ",
        "languages_required": f"Languages    {hint(hits['languages'])} (en, de …; Enter = none): ",
        "stack": "Stack        (comma-separated, Enter = none): ",
        "grad_years": f"Grad years   {hint(hits['grad year'])} (2027 or 2026-2028; Enter = not stated): ",
        "visa_sponsorship": f"Visa         {hint(hits['visa'])} [y]es [n]o, Enter = not stated: ",
    }[field]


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


def show_listing(listing: dict, progress: str, colour: bool) -> dict[str, list[str]]:
    """Prints one listing with its words coloured, and returns the words found for each field."""
    text = clean(listing["text"])
    print("\n" + "=" * 80)
    print(f"{progress}  job {listing['job_id']} · {listing['country']} · {listing['split']}")
    if colour:
        print(f"Colours: {legend(colour)}")
    print("=" * 80)
    print(highlight(text, colour))
    print("-" * 80)
    return find_hits(text)


def ask_field(field: str, hits: dict[str, list[str]]):
    """Asks for one scored field, as in labelling."""
    return ask(field_question(field, hits), FIELD_PARSERS[field], FIELD_HELP[field])


def label_listing(listing: dict, progress: str, colour: bool) -> dict | None:
    """Shows one listing, asks for each field, and returns the label, or None to label it again."""
    hits = show_listing(listing, progress, colour)
    print("Type ? for the rule, q to quit without saving this listing.")
    started = time.monotonic()

    level = ask_field("level", hits)
    role = ask_field("role_family", hits)
    cities = ask_field("cities", hits)
    languages = ask_field("languages_required", hits)
    stack = ask_field("stack", hits)
    grad_min, grad_max = ask_field("grad_years", hits)
    visa = ask_field("visa_sponsorship", hits)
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


# --- Review: Juan checks Claude's labels where they disagree with the model ---
#
# Claude's labels (labeller "claude") are compared with REVIEW_AGAINST's answers, field
# by field (compare.py). Three kinds of question:
#   choose: both answered and they disagree. The two answers are shown as options 1 and 2
#           in a fixed random order; whose each was is shown after the pick.
#   blind:  the model has no answer (a failed read). Juan labels the field, then sees
#           Claude's label if his differs.
#   spot:   SPOT_CHECK_SIZE fields where both agree. Juan labels the field blind, then
#           sees the shared answer if his differs. Fixes found here are shared mistakes.
# Choices go in the label: `review` (choose and blind) or `spot_check`, one entry per
# field, each with Claude's original value and its labeller: "juan" from the terminal, or
# "claude-review" from the second Claude pass (evals/claude-review.md). A check of a
# claude-review answer (record_check) sets the checker as labeller ("juan", or "claude-chat"
# for checks relayed from a separate Claude chat) and keeps the review's under `earlier`.

FIELD_NAMES = {
    "level": "Level",
    "role_family": "Role family",
    "cities": "Cities",
    "languages_required": "Languages",
    "stack": "Stack",
    "grad_years": "Grad years",
    "visa_sponsorship": "Visa",
}


def to_json(field: str, field_value_):
    """A field's value as stored in a review entry: grad years as [min, max]."""
    return list(field_value_) if field == "grad_years" else field_value_


def set_value(label: dict, field: str, new_value) -> None:
    if field == "grad_years":
        label["grad_year_min"], label["grad_year_max"] = new_value
    else:
        label[field] = new_value


def claude_value(label: dict, field: str):
    """Claude's value for a field, as labelled, before any review or guide re-check changed it."""
    for kind in ("review", "spot_check", "recheck"):
        entry = label.get(kind, {}).get(field)
        if entry is not None:
            original = entry["claude"]
            return tuple(original) if field == "grad_years" else original
    return field_value(label, field)


def show(field: str, field_value_) -> str:
    """A value as shown on screen."""
    if field == "grad_years":
        low, high = field_value_
        return "not stated" if low is None else (f"{low}" if low == high else f"{low}-{high}")
    if isinstance(field_value_, list):
        return ", ".join(field_value_) if field_value_ else "none"
    return str(field_value_)


def splits_of(labels: dict[int, dict]) -> list[str]:
    """The splits that have labels, dev before test."""
    return sorted({label.get("split") or "?" for label in labels.values()})


def review_plan(labels: dict[int, dict], answers: dict[int, dict], split: str | None = None) -> dict:
    """What --review asks, as (job_id, field) pairs: choose, blind and spot (see above), and
    `agreed`, how many fields agree. Built from Claude's original values, so it doesn't
    change as the review goes on. Stacks are compared with compare.for_review.

    Each split gets its own spot check of SPOT_CHECK_SIZE fields, drawn from that split's
    agreed fields only, so labelling the test set leaves the dev set's questions as they
    were. split: that split's questions only; None: every split's, dev first."""
    plan: dict = {"choose": [], "blind": [], "spot": [], "agreed": 0}
    for one_split in [split] if split else splits_of(labels):
        agreed: list[tuple[int, str]] = []
        for job_id in sorted(labels):
            label = labels[job_id]
            if label.get("labeller") != "claude" or (label.get("split") or "?") != one_split:
                continue
            answer = answers.get(job_id)
            for field in FIELDS:
                if not has_answer(answer):
                    plan["blind"].append((job_id, field))
                elif same(field, for_review(field, claude_value(label, field)), for_review(field, field_value(answer, field))):
                    agreed.append((job_id, field))
                else:
                    plan["choose"].append((job_id, field))
        plan["spot"] += pick_spread(agreed, SPOT_CHECK_SIZE, seed="spot-check")
        plan["agreed"] += len(agreed)
    return plan


def is_done(label: dict, field: str, kind: str) -> bool:
    return field in label.get("spot_check" if kind == "spot" else "review", {})


def claude_first(job_id: int, field: str) -> bool:
    """Whether Claude's answer is option 1: fixed per field, about half the time."""
    return int(stable_order("option-order", job_id, field), 16) % 2 == 0


def parse_pick(answer: str, field: str):
    """'1' or '2' → that option, as ('1' or '2', None). Anything else is Juan's own answer,
    read as in labelling, as ('own', value); '-' means none or not stated."""
    answer = answer.strip()
    if answer in ("1", "2"):
        return answer, None
    if not answer:
        raise ValueError("type 1 or 2, or your own answer (- for none)")
    return "own", FIELD_PARSERS[field]("" if answer == "-" else answer)


def now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def why(reason: str | None, confidence: str | None) -> dict:
    """The claude-review pass's reason and confidence, for its entries; Juan's have neither."""
    return {key: value for key, value in (("reason", reason), ("confidence", confidence)) if value is not None}


def record_choice(label: dict, field: str, picked: str, model_answer, own=None,
                  labeller: str = "juan", reason: str | None = None, confidence: str | None = None) -> None:
    """Saves the pick for a disagreement: picked is 'claude', REVIEW_AGAINST or 'own'. The
    saved value is the one shown (compare.for_review); the entry keeps Claude's as labelled."""
    original = claude_value(label, field)
    final = {"claude": for_review(field, original), REVIEW_AGAINST: model_answer, "own": own}[picked]
    set_value(label, field, final)
    label.setdefault("review", {})[field] = {
        "labeller": labeller,
        "picked": picked,
        "claude": to_json(field, original),
        REVIEW_AGAINST: to_json(field, model_answer),
        **({"own": to_json(field, own)} if picked == "own" else {}),
        **why(reason, confidence),
        "reviewed_at": now(),
    }


def record_blind(label: dict, field: str, kind: str, blind, kept_blind: bool,
                 labeller: str = "juan", reason: str | None = None, confidence: str | None = None) -> None:
    """Saves a field labelled blind. kind 'blind' (the model had no answer) goes in `review`;
    'spot' in `spot_check`. kept_blind: the blind value replaces Claude's."""
    original = claude_value(label, field)
    entry = {"labeller": labeller, "claude": to_json(field, original), "blind": to_json(field, blind), **why(reason, confidence)}
    if kind == "spot":
        entry.update({"kept": "blind" if kept_blind else "shared", "checked_at": now()})
        label.setdefault("spot_check", {})[field] = entry
    else:
        entry.update({"picked": "blind" if kept_blind else "claude", REVIEW_AGAINST: None, "reviewed_at": now()})
        label.setdefault("review", {})[field] = entry
    set_value(label, field, blind if kept_blind else original)


def record_check(label: dict, field: str, kind: str, picked: str, own=None, labeller: str = "juan") -> None:
    """Saves a check of an answer the claude-review pass gave. picked is one of that
    question's options: for choose 'claude' or REVIEW_AGAINST, for blind 'blind' or 'claude',
    for spot 'blind' or 'shared'; or 'own' with the checker's value. The entry's labeller
    becomes the checker and the review's own pick moves under `earlier`."""
    entry = label["spot_check" if kind == "spot" else "review"][field]
    if kind != "spot" and (entry[REVIEW_AGAINST] is None) != (kind == "blind"):
        raise ValueError(f"{field} is a {'blind' if entry[REVIEW_AGAINST] is None else 'choose'} question, not {kind}")
    if picked == "own" and own is None:
        raise ValueError("picked 'own' needs the value")
    key = "kept" if kind == "spot" else "picked"
    original = claude_value(label, field)
    if picked == "own":
        final = own
    elif picked == "blind":
        final = entry["blind"]
    elif picked == REVIEW_AGAINST:
        final = entry[REVIEW_AGAINST]
    else:  # 'claude' or 'shared': Claude's value, as shown in that question
        final = for_review(field, original) if kind == "choose" else original
    final = tuple(final) if field == "grad_years" else final
    earlier = {name: entry.pop(name) for name in ("labeller", key, "own", "reason", "confidence", "reviewed_at", "checked_at") if name in entry}
    entry.update({"labeller": labeller, key: picked, **({"own": to_json(field, own)} if picked == "own" else {}),
                  "earlier": earlier, "checked_at": now()})
    set_value(label, field, final)


def ask_choice(label: dict, field: str, model_answer) -> bool:
    """Asks Juan to pick between Claude's label and the model's answer, or type his own.
    Returns False if he skipped."""
    job_id = label["job_id"]
    mine = for_review(field, claude_value(label, field))
    theirs = for_review(field, model_answer)
    first_is_claude = claude_first(job_id, field)
    options = {"1": "claude", "2": REVIEW_AGAINST} if first_is_claude else {"1": REVIEW_AGAINST, "2": "claude"}
    shown = {"claude": mine, REVIEW_AGAINST: theirs}
    print(f"\n{FIELD_NAMES[field]}: two answers")
    print(f"  [1] {show(field, shown[options['1']])}")
    print(f"  [2] {show(field, shown[options['2']])}")
    while True:
        try:
            answer = input("Type 1 or 2, or your own answer (- for none). ? rule, skip, q quit: ")
        except EOFError:
            raise Quit from None
        if answer.strip().lower() == "q":
            raise Quit
        if answer.strip().lower() == "skip":
            return False
        if answer.strip() == "?":
            print(f"  {HELP[FIELD_HELP[field]]}")
            continue
        try:
            pick, own = parse_pick(answer, field)
        except ValueError as problem:
            print(f"  {problem}")
            continue
        picked = options[pick] if pick in options else "own"
        record_choice(label, field, picked, theirs, own)
        who = {"claude": "Claude's label", REVIEW_AGAINST: f"{REVIEW_AGAINST}'s answer"}
        print(f"  Saved: {show(field, field_value(label, field))}. [1] was {who[options['1']]}, [2] was {who[options['2']]}.")
        return True


def ask_blind(label: dict, field: str, kind: str, hits: dict[str, list[str]]) -> None:
    """Asks Juan to label a field without seeing any answer, then compares."""
    print(f"\n{FIELD_NAMES[field]}: label it yourself")
    juan = ask_field(field, hits)
    reference = claude_value(label, field)
    if same(field, for_review(field, juan), for_review(field, reference)):
        record_blind(label, field, kind, juan, kept_blind=False)
        print("  Same as Claude's label. Saved." if kind == "blind" else "  Same as the shared answer. Saved.")
        return
    who = "Claude's label" if kind == "blind" else f"Claude and {REVIEW_AGAINST} both said"
    print(f"  {who}: {show(field, reference)}")
    while True:
        try:
            choice = input("Enter = keep yours, t = take that one, q = quit: ").strip().lower()
        except EOFError:
            raise Quit from None
        if choice == "q":
            raise Quit
        if choice in ("", "t"):
            record_blind(label, field, kind, juan, kept_blind=choice == "")
            print(f"  Saved: {show(field, field_value(label, field))}.")
            return


def spot_mistakes(labels: dict[int, dict], plan: dict) -> tuple[int, list[tuple[int, str]]]:
    """Spot-checked fields done so far, and those where the shared answer was replaced:
    mistakes Claude and the model shared."""
    done = [(job_id, field) for job_id, field in plan["spot"] if is_done(labels[job_id], field, "spot")]
    mistakes = [(job_id, field) for job_id, field in done if labels[job_id]["spot_check"][field]["kept"] != "shared"]
    return len(done), mistakes


def summary(listings: dict[int, dict], labels: dict[int, dict], answers: dict[int, dict], with_values: bool,
            split: str) -> str:
    """One split's plan and progress, as text. with_values shows both answers for each
    disagreement, and whose each is: look at it only after the review, or it stops being blind."""
    plan = review_plan(labels, answers, split)
    claude = sum(1 for label in labels.values() if label.get("labeller") == "claude" and (label.get("split") or "?") == split)
    lines = [
        f"{split.capitalize()} set. Claude's labels: {claude}. Checked against prompt {REVIEW_AGAINST}'s answers ({ANSWERS.name}); "
        "stacks compared without the guide's \"doesn't count\" items.",
        "",
        f"Disagreements: {len(plan['choose'])} fields in {len({job for job, _ in plan['choose']})} listings.",
    ]
    for field in FIELDS:
        jobs = [job for job, name in plan["choose"] if name == field]
        lines.append(f"  {field:<20}{len(jobs):>3}   {', '.join(map(str, jobs))}")
    no_answer = sorted({job for job, _ in plan["blind"]})
    if no_answer:
        lines.append(f"No {REVIEW_AGAINST} answer: jobs {', '.join(map(str, no_answer))} ({len(plan['blind'])} fields, labelled blind).")
    lines.append(f"Spot check: {len(plan['spot'])} of the {plan['agreed']} fields where both agree, labelled blind.")

    asks = [("choose", pair) for pair in plan["choose"]] + [("blind", pair) for pair in plan["blind"]]
    asks += [("spot", pair) for pair in plan["spot"]]
    done = sum(1 for kind, (job, field) in asks if is_done(labels[job], field, kind))
    lines.append(f"\nQuestions in --review: {len(asks)}; answered so far: {done}.")
    by_whom: dict[str, int] = {}
    for kind, (job, field) in asks:
        if is_done(labels[job], field, kind):
            entry = labels[job]["spot_check" if kind == "spot" else "review"][field]
            by_whom[entry["labeller"]] = by_whom.get(entry["labeller"], 0) + 1
    if by_whom:
        lines.append("Answered by: " + ", ".join(f"{who} {count}" for who, count in sorted(by_whom.items())) + ".")
    spot_done, mistakes = spot_mistakes(labels, plan)
    found = ", ".join(f"job {job} {field}" for job, field in mistakes) or "none"
    lines.append(f"Spot check: {spot_done} of {len(plan['spot'])} checked; mistakes both made: {len(mistakes)} ({found}).")

    if with_values:
        lines.append("\nEach disagreement (Claude | " + REVIEW_AGAINST + "):")
        for job, field in plan["choose"]:
            label, listing = labels[job], listings.get(job, {})
            entry = label.get("review", {}).get(field)
            outcome = f"  → {entry['labeller']}: {entry['picked']}" if entry else ""
            lines.append(
                f"  job {job} · {listing.get('company', '?')} · {listing.get('title', '?')[:50]} · {field}: "
                f"{show(field, for_review(field, claude_value(label, field)))} | "
                f"{show(field, for_review(field, field_value(answers[job], field)))}{outcome}"
            )
    return "\n".join(lines)


def run_review(listings: list[dict], labels: dict[int, dict], answers: dict[int, dict], colour: bool,
               split: str | None = None) -> int:
    """Asks every open review question (in one split, or all), listing by listing, saving after each answer."""
    plan = review_plan(labels, answers, split)
    pending: dict[int, list[tuple[str, str]]] = {}
    total = len(plan["choose"]) + len(plan["blind"]) + len(plan["spot"])
    done = 0
    for kind in ("choose", "blind", "spot"):
        for job_id, field in plan[kind]:
            if is_done(labels[job_id], field, kind):
                done += 1
            else:
                pending.setdefault(job_id, []).append((field, kind))
    for fields in pending.values():
        # Blind questions first: a pick's "[1] was Claude's label" mustn't be on screen before them.
        fields.sort(key=lambda item: (item[1] == "choose", FIELDS.index(item[0])))
    print(f"{done} of {total} review questions answered; {total - done} to go.")
    try:
        for listing in listings:
            job_id = listing["job_id"]
            if job_id not in pending:
                continue
            hits = show_listing(listing, f"[review: {done} of {total} answered]", colour)
            print("Type ? for the rule, q to quit. Every answer is saved as soon as you give it.")
            for field, kind in pending[job_id]:
                label = labels[job_id]
                if kind == "choose":
                    if not ask_choice(label, field, field_value(answers[job_id], field)):
                        continue
                else:
                    ask_blind(label, field, kind, hits)
                save_labels(LABELS, labels)
                done += 1
    except (Quit, KeyboardInterrupt):
        print(f"\nStopped. {done} of {total} answered; everything answered is saved.")
        return 0
    print(f"\nReview done: {done} of {total} answered" + (" (skipped ones come back next time)." if done < total else "."))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Label the eval listings, or review Claude's labels. Rules: evals/labelling-guide.md")
    parser.add_argument("--split", choices=["dev", "dev2", "test"], help="label, or with --review check, only this set")
    parser.add_argument("--job", type=int, help="label this listing, even if it has a label already")
    parser.add_argument("--review", action="store_true", help=f"check Claude's labels where they disagree with {REVIEW_AGAINST}")
    parser.add_argument("--summary", action="store_true", help="with --review: counts and progress, asks nothing")
    parser.add_argument("--list", action="store_true", help="with --review: every disagreement with both answers (after the review)")
    args = parser.parse_args()
    if (args.summary or args.list) and not args.review:
        parser.error("--summary and --list go with --review")
    if args.review and args.job is not None:
        parser.error("--review goes by set (--split), not by job")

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

    if args.review:
        if not ANSWERS.exists():
            print(f"{ANSWERS} is missing: run `npm run eval -- answers` first.")
            return 1
        answers = {answer["job_id"]: answer for answer in load_jsonl(ANSWERS)}
        labels = {job_id: label for job_id, label in labels.items() if job_id not in stray}
        if args.summary or args.list:
            by_id = {listing["job_id"]: listing for listing in listings}
            splits = [args.split] if args.split else splits_of(labels)
            print("\n\n".join(summary(by_id, labels, answers, args.list, split) for split in splits))
            return 0
        return run_review(listings, labels, answers, colour, args.split)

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
