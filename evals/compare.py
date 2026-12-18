"""Comparing a label with a model's answer, field by field (build plan step 5).

label.py --review uses it to find where Claude's labels and the model
disagree; score.py will use the same rules to score the model. Standard
library only, like label.py.

A label and an answer are dicts with job_extractions' column names. The
two graduation years are compared as one field, `grad_years`.
"""

from __future__ import annotations

import hashlib
import unicodedata

# The scored fields, in the order label.py asks them.
FIELDS = ["level", "role_family", "cities", "languages_required", "stack", "grad_years", "visa_sponsorship"]
LIST_FIELDS = {"cities", "languages_required", "stack"}

# Other names for the same city, after fold(). The guide asks for the usual English name.
CITY_NAMES = {
    "munchen": "munich",
    "koln": "cologne",
    "nurnberg": "nuremberg",
    "hannover": "hanover",
    "frankfurt am main": "frankfurt",
    "den haag": "the hague",
    "'s-gravenhage": "the hague",
    "sevilla": "seville",
    "wien": "vienna",
    "praha": "prague",
    "lisboa": "lisbon",
    "milano": "milan",
    "roma": "rome",
    "torino": "turin",
    "bruxelles": "brussels",
    "brussel": "brussels",
    "geneve": "geneva",
    "warszawa": "warsaw",
    "krakow": "krakow",
}

# Other names for the same technology, after fold(). The guide's "usual names".
STACK_NAMES = {
    "sfdc": "salesforce",
    "salesforce crm": "salesforce",
    "gcp": "google cloud",
    "google cloud platform": "google cloud",
    "postgres": "postgresql",
    "microsoft azure": "azure",
    "amazon web services": "aws",
    "k8s": "kubernetes",
    "golang": "go",
    "js": "javascript",
    "ts": "typescript",
    "node": "node.js",
    "nodejs": "node.js",
    "reactjs": "react",
    "react.js": "react",
    "vuejs": "vue",
    "vue.js": "vue",
    "microsoft sql server": "sql server",
    "ms sql server": "sql server",
    "google bigquery": "bigquery",
    "apache spark": "spark",
    "apache kafka": "kafka",
    "apache airflow": "airflow",
    "hubspot crm": "hubspot",
}

# The guide's "doesn't count" list for stack, after fold(): office and chat tools, social
# networks used as channels, and categories. Prompt v2 allowed them, so they're taken out
# of both sides before label.py --review compares stacks, so the review shows only real
# doubts. score.py doesn't take them out: there they count against the model.
NOT_STACK = {
    "excel",
    "microsoft excel",
    "word",
    "microsoft word",
    "powerpoint",
    "microsoft powerpoint",
    "microsoft office",
    "ms office",
    "office 365",
    "microsoft 365",
    "outlook",
    "google workspace",
    "g suite",
    "gsuite",
    "google sheets",
    "google docs",
    "google slides",
    "slack",
    "teams",
    "microsoft teams",
    "zoom",
    "notion",
    "linkedin",
    "instagram",
    "tiktok",
    "facebook",
    "twitter",
    "x",
    "youtube",
    "crm",
    "erp",
    "ai tools",
    "cloud",
    "bi tools",
}


def fold(text: str) -> str:
    """Lowercase, accents removed, spaces collapsed: 'München ' → 'munchen'."""
    decomposed = unicodedata.normalize("NFKD", text)
    plain = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(plain.lower().split())


def canonical(field: str, item: str) -> str:
    """One list item in the form compared: folded, then its usual name."""
    folded = fold(item)
    if field == "cities":
        return CITY_NAMES.get(folded, folded)
    if field == "stack":
        return STACK_NAMES.get(folded, folded)
    return folded


def value(record: dict, field: str):
    """A field's value from a label or an answer. grad_years → (min, max)."""
    if field == "grad_years":
        return (record.get("grad_year_min"), record.get("grad_year_max"))
    return record.get(field)


def same(field: str, first, second) -> bool:
    """Whether two values of a field mean the same. Lists: the same items in any order,
    after canonical(). Other fields: equal."""
    if field in LIST_FIELDS:
        return {canonical(field, item) for item in first or []} == {canonical(field, item) for item in second or []}
    if field == "grad_years":
        return tuple(first) == tuple(second)
    return first == second


def for_review(field: str, field_value):
    """The value as label.py --review compares and shows it: stack without NOT_STACK items."""
    if field == "stack":
        return [item for item in field_value or [] if canonical("stack", item) not in NOT_STACK]
    return field_value


def has_answer(answer: dict | None) -> bool:
    """False when the model gave no usable answer for the listing (no row, or a failed read)."""
    return answer is not None and not answer.get("error")


def stable_order(*parts: object) -> str:
    """A fixed pseudo-random sort key: the same on every machine and every run."""
    return hashlib.sha256(":".join(str(part) for part in parts).encode()).hexdigest()


def pick_spread(pool: list[tuple[int, str]], size: int, seed: str) -> list[tuple[int, str]]:
    """Picks `size` (job_id, field) pairs from `pool`, spread over the fields: one from each
    field in turn, in FIELDS order, each field's pairs in a fixed random order. A field that
    runs out is passed over. Returned sorted by job id, then field."""
    by_field: dict[str, list[tuple[int, str]]] = {field: [] for field in FIELDS}
    for job_id, field in pool:
        by_field[field].append((job_id, field))
    for pairs in by_field.values():
        pairs.sort(key=lambda pair: stable_order(seed, *pair))
    picked: list[tuple[int, str]] = []
    turn = 0
    while len(picked) < size and any(turn < len(pairs) for pairs in by_field.values()):
        for field in FIELDS:
            if turn < len(by_field[field]) and len(picked) < size:
                picked.append(by_field[field][turn])
        turn += 1
    return sorted(picked, key=lambda pair: (pair[0], FIELDS.index(pair[1])))
