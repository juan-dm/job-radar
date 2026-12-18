"""Tests for score.py. Run: python3 -m unittest discover evals"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import score  # noqa: E402


def label(job_id, language="en", **fields):
    record = {
        "job_id": job_id,
        "split": "dev",
        "level": "intern",
        "role_family": "swe",
        "cities": ["Munich"],
        "languages_required": ["en"],
        "stack": ["Python", "SQL"],
        "grad_year_min": None,
        "grad_year_max": None,
        "visa_sponsorship": "not_stated",
        "listing_language": language,
        "guide_version": 2,
    }
    record.update(fields)
    return record


def answer(record, **fields):
    copy = {key: record[key] for key in record if key not in ("split", "listing_language", "guide_version")}
    copy["error"] = None
    copy.update(fields)
    return copy


class Accuracy(unittest.TestCase):
    def test_right_wrong_and_names_that_mean_the_same(self):
        labels = [label(1), label(2)]
        answers = {1: answer(labels[0], cities=["München"]), 2: answer(labels[1], level="junior")}
        result = score.score(labels, answers)
        self.assertEqual((result["cities"]["correct"], result["cities"]["n"]), (2, 2))
        self.assertEqual((result["level"]["correct"], result["level"]["misses"]), (1, [(2, "intern", "junior")]))

    def test_failed_or_missing_read_is_wrong_on_every_field(self):
        labels = [label(1), label(2)]
        answers = {1: {"job_id": 1, "error": "bad start date"}}  # job 2 has no answer row
        result = score.score(labels, answers)
        for field in score.FIELDS:
            self.assertEqual(result[field]["correct"], 0, field)
            self.assertEqual([got for _, _, got in result[field]["misses"]], [None, None])

    def test_stack_items_the_guide_leaves_out_count_against_the_model(self):
        labels = [label(1)]
        result = score.score(labels, {1: answer(labels[0], stack=["Python", "SQL", "Excel"])})
        self.assertEqual(result["stack"]["correct"], 0)

    def test_grad_years_are_one_field(self):
        labels = [label(1, grad_year_min=2027, grad_year_max=2027)]
        result = score.score(labels, {1: answer(labels[0], grad_year_max=2028)})
        self.assertEqual(result["grad_years"]["misses"], [(1, (2027, 2027), (2027, 2028))])


class PrecisionAndRecall(unittest.TestCase):
    def test_item_counts(self):
        labels = [label(1, stack=["Python", "SQL", "Docker"]), label(2, stack=[])]
        answers = {1: answer(labels[0], stack=["python", "Excel"]), 2: answer(labels[1], stack=["Jira"])}
        stack = score.score(labels, answers)["stack"]
        self.assertEqual((stack["shared"], stack["in_answers"], stack["in_labels"]), (1, 3, 3))

    def test_a_failed_read_finds_none_of_the_labels_items(self):
        labels = [label(1)]
        stack = score.score(labels, {1: {"job_id": 1, "error": "x"}})["stack"]
        self.assertEqual((stack["shared"], stack["in_answers"], stack["in_labels"]), (0, 0, 2))


class ByGroup(unittest.TestCase):
    def test_split_by_listing_language_and_country(self):
        labels = [label(1, "en"), label(2, "de"), label(3, "de")]
        answers = {1: answer(labels[0]), 2: answer(labels[1], level="other"), 3: answer(labels[2])}
        by = score.score(labels, answers, {1: "GB", 2: "DE", 3: "FR"})["level"]["by"]
        self.assertEqual(by["language"], {"en": [1, 1], "de": [1, 2]})
        self.assertEqual(by["country"], {"GB": [1, 1], "DE": [0, 1], "FR": [1, 1]})

    def test_no_country_known(self):
        labels = [label(1)]
        self.assertEqual(score.score(labels, {1: answer(labels[0])})["level"]["by"]["country"], {"?": [1, 1]})

    def test_counts_in_every_cell_and_small_groups_marked(self):
        labels = [label(job, "en") for job in range(1, 21)] + [label(21, "de")]
        answers = {job: answer(labels[job - 1]) for job in range(1, 21)} | {21: {"job_id": 21, "error": "x"}}
        countries = {job: "DE" for job in range(1, 22)}
        lines = score.group_table(score.score(labels, answers, countries), "language")
        self.assertEqual(lines[0], "| Field | en (20) | de (1, too small) |")  # 20 is enough
        self.assertEqual(lines[2], "| Level | 100% (20/20) | 0% (0/1) |")
        self.assertEqual(score.group_table(score.score(labels, answers, countries), "country")[0], "| Field | DE (21) |")


class Render(unittest.TestCase):
    def test_table_target_and_misses(self):
        labels = [label(1, "en"), label(2, "de")]
        answers = {1: answer(labels[0]), 2: {"job_id": 2, "error": "x"}}
        text = score.render(score.score(labels, answers, {1: "GB", 2: "DE"}), "v2", "dev", labels)
        self.assertIn("| Field | Accuracy | Precision | Recall |\n", text)
        self.assertIn("| Level | 50% (1/2) |  |  |\n", text)
        self.assertIn("| Stack | 50% (1/2) | 100% (2/2) | 50% (2/4) |\n", text)
        self.assertIn("| Field | de (1, too small) | en (1, too small) |", text)  # equal counts: alphabetical
        self.assertIn("| Level | 0% (0/1) | 100% (1/1) |", text)
        self.assertIn("| Field | DE (1, too small) | GB (1, too small) |", text)
        self.assertIn("Failed reads, wrong on every field: job 2.", text)
        self.assertIn("Met on: neither.", text)
        self.assertIn("- job 2: intern · failed read", text)
        self.assertEqual(score.percent(0, 0), "–")

    def test_target_met_and_a_label_without_language(self):
        labels = [label(1, language=None)]
        text = score.render(score.score(labels, {1: answer(labels[0])}), "v2", "dev", labels)
        self.assertIn("| ? (1, too small) |", text)
        self.assertIn("level and role family. Met.", text)

    def test_long_or_multiline_answers_are_kept_short(self):
        self.assertEqual(score.tidy("stack", ["Python", "a\nb"]), "Python, a b")
        self.assertEqual(len(score.tidy("level", "x" * 100)), 60)


class Missing(unittest.TestCase):
    def test_an_answer_with_no_list_counts_as_empty(self):
        labels = [label(1, stack=[])]
        result = score.score(labels, {1: answer(labels[0], stack=None)})
        self.assertEqual(result["stack"]["correct"], 1)


if __name__ == "__main__":
    unittest.main()
