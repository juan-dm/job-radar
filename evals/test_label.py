"""Tests for evals/label.py. Run from the repo root: python3 -m unittest discover evals"""

import json
import tempfile
import unittest
from pathlib import Path

import label


class ParseChoice(unittest.TestCase):
    def test_shortcut_or_full_value_case_ignored(self):
        self.assertEqual(label.parse_choice("i", label.LEVELS), "intern")
        self.assertEqual(label.parse_choice(" G ", label.LEVELS), "graduate")
        self.assertEqual(label.parse_choice("growth_gtm", label.ROLE_FAMILIES), "growth_gtm")

    def test_unknown_or_empty_is_refused(self):
        with self.assertRaises(ValueError):
            label.parse_choice("x", label.LEVELS)
        with self.assertRaises(ValueError):
            label.parse_choice("", label.LEVELS)

    def test_visa_enter_means_not_stated(self):
        self.assertEqual(label.parse_choice("", label.VISA), "not_stated")
        self.assertEqual(label.parse_choice("n", label.VISA), "no")


class ParseList(unittest.TestCase):
    def test_trimmed_repeats_removed_order_kept(self):
        self.assertEqual(label.parse_list(" Python, AWS ,python, , SQL"), ["Python", "AWS", "SQL"])

    def test_empty_or_dash_is_none(self):
        self.assertEqual(label.parse_list(""), [])
        self.assertEqual(label.parse_list("-"), [])


class ParseLanguages(unittest.TestCase):
    def test_codes_and_names(self):
        self.assertEqual(label.parse_languages("EN, german, de"), ["en", "de"])

    def test_not_a_language(self):
        with self.assertRaises(ValueError):
            label.parse_languages("english, klingon")


class ParseGradYears(unittest.TestCase):
    def test_one_year_or_a_range(self):
        self.assertEqual(label.parse_grad_years(""), (None, None))
        self.assertEqual(label.parse_grad_years("2027"), (2027, 2027))
        self.assertEqual(label.parse_grad_years("2026-2028"), (2026, 2028))
        self.assertEqual(label.parse_grad_years("2026 – 2027"), (2026, 2027))

    def test_refused(self):
        for answer in ["27", "2028-2026", "1999", "next year"]:
            with self.assertRaises(ValueError, msg=answer):
                label.parse_grad_years(answer)


class ParseListingLanguage(unittest.TestCase):
    def test_enter_keeps_the_guess(self):
        self.assertEqual(label.parse_listing_language("", "de"), "de")
        self.assertEqual(label.parse_listing_language("fr", "de"), "fr")

    def test_only_one(self):
        with self.assertRaises(ValueError):
            label.parse_listing_language("en, de", "en")


LISTING = (
    "Title: Software Engineer Intern\nCompany: Example\nPosted: 2026-12-10\n\nDescription:\n"
    "You are graduating in 2027. Fluent English required. We can't sponsor visas."
)


class Hits(unittest.TestCase):
    def test_words_found_in_the_description_only(self):
        hits = label.find_hits(LISTING)
        self.assertEqual(hits["grad year"], ["graduating", "2027"])  # not 2026 from the Posted line
        self.assertEqual(hits["languages"], ["Fluent", "English"])
        self.assertEqual(hits["visa"], ["sponsor", "visas"])

    def test_nothing_found(self):
        hits = label.find_hits("Title: Sales Manager\n\nDescription:\nSell things to people.")
        self.assertEqual(hits["grad year"], [])
        self.assertEqual(label.hint(hits["visa"]), "(no words found)")


class Showing(unittest.TestCase):
    def test_control_characters_removed_newlines_kept(self):
        self.assertEqual(label.clean("a\x1b[31mb\x07\nc\td"), "a[31mb\nc\td")

    def test_direction_and_zero_width_characters_removed(self):
        self.assertEqual(label.clean("ab\u202edc\u200bx"), "abdcx")

    def test_highlight_without_colour_changes_nothing(self):
        self.assertEqual(label.highlight(LISTING, colour=False), LISTING)

    def test_highlight_wraps_matches_and_keeps_the_text(self):
        coloured = label.highlight("Intern, fluent German, visa", colour=True)
        self.assertIn("\x1b[1;33mIntern\x1b[0m", coloured)
        self.assertIn("\x1b[1;36mGerman\x1b[0m", coloured)
        self.assertEqual(label.re.sub(r"\x1b\[[0-9;]*m", "", coloured), "Intern, fluent German, visa")


class Files(unittest.TestCase):
    def test_save_then_load_sorted_utf8(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "labels.jsonl"
            labels = {9: {"job_id": 9, "cities": ["Düsseldorf"]}, 3: {"job_id": 3, "cities": ["Málaga"]}}
            label.save_labels(path, labels)
            lines = path.read_text(encoding="utf-8").splitlines()
            self.assertEqual([json.loads(line)["job_id"] for line in lines], [3, 9])
            self.assertIn("Málaga", lines[0])  # written as is, not as \u escapes
            self.assertEqual(label.load_labels(path), labels)
            self.assertEqual(list(Path(folder).glob("*.tmp")), [])

    def test_no_labels_file_yet(self):
        self.assertEqual(label.load_labels(Path("does-not-exist.jsonl")), {})


if __name__ == "__main__":
    unittest.main()
