"""Tests for evals/compare.py. Run from the repo root: python3 -m unittest discover evals"""

import unittest

import compare


class Fold(unittest.TestCase):
    def test_case_accents_and_spaces(self):
        self.assertEqual(compare.fold("  München "), "munchen")
        self.assertEqual(compare.fold("Málaga"), "malaga")
        self.assertEqual(compare.fold("Den   Haag"), "den haag")


class Same(unittest.TestCase):
    def test_cities_by_usual_name_in_any_order(self):
        self.assertTrue(compare.same("cities", ["München", "Köln"], ["cologne", "Munich"]))
        self.assertTrue(compare.same("cities", ["Den Haag"], ["The Hague"]))
        self.assertFalse(compare.same("cities", ["Paris"], ["Paris", "Boulogne-Billancourt"]))

    def test_stack_by_usual_name(self):
        self.assertTrue(compare.same("stack", ["SFDC", "GCP", "Postgres"], ["Salesforce", "Google Cloud", "PostgreSQL"]))
        self.assertFalse(compare.same("stack", ["Python"], ["Python", "SQL"]))

    def test_empty_lists_and_none(self):
        self.assertTrue(compare.same("languages_required", [], None))
        self.assertFalse(compare.same("languages_required", ["en"], []))

    def test_grad_years_as_a_pair(self):
        self.assertTrue(compare.same("grad_years", (2027, 2027), [2027, 2027]))
        self.assertTrue(compare.same("grad_years", (None, None), (None, None)))
        self.assertFalse(compare.same("grad_years", (2026, 2027), (2027, 2027)))

    def test_single_values_exact(self):
        self.assertTrue(compare.same("level", "intern", "intern"))
        self.assertFalse(compare.same("visa_sponsorship", "no", "not_stated"))


class ForReview(unittest.TestCase):
    def test_stack_without_the_guides_doesnt_count_items(self):
        self.assertEqual(
            compare.for_review("stack", ["Salesforce", "Excel", "LinkedIn", "CRM", "Google Workspace"]), ["Salesforce"]
        )

    def test_sales_navigator_stays(self):
        self.assertEqual(compare.for_review("stack", ["LinkedIn Sales Navigator"]), ["LinkedIn Sales Navigator"])

    def test_other_fields_unchanged(self):
        self.assertEqual(compare.for_review("cities", ["Excel"]), ["Excel"])


class Value(unittest.TestCase):
    def test_grad_years_from_two_columns(self):
        self.assertEqual(compare.value({"grad_year_min": 2026, "grad_year_max": 2028}, "grad_years"), (2026, 2028))
        self.assertEqual(compare.value({"level": "junior"}, "level"), "junior")


class HasAnswer(unittest.TestCase):
    def test_missing_or_failed(self):
        self.assertFalse(compare.has_answer(None))
        self.assertFalse(compare.has_answer({"error": "bad start date"}))
        self.assertTrue(compare.has_answer({"error": None, "level": "intern"}))


class PickSpread(unittest.TestCase):
    POOL = [(job, field) for job in range(1, 11) for field in compare.FIELDS]

    def test_spread_over_the_fields(self):
        picked = compare.pick_spread(self.POOL, 20, seed="s")
        self.assertEqual(len(picked), 20)
        counts = {field: sum(1 for _, name in picked if name == field) for field in compare.FIELDS}
        self.assertEqual(sorted(counts.values()), [2, 3, 3, 3, 3, 3, 3])
        self.assertEqual(counts["visa_sponsorship"], 2)  # last in FIELDS order, so the one with 2

    def test_same_pick_every_time_and_sorted(self):
        first = compare.pick_spread(self.POOL, 20, seed="s")
        self.assertEqual(first, compare.pick_spread(list(reversed(self.POOL)), 20, seed="s"))
        self.assertEqual(first, sorted(first, key=lambda pair: (pair[0], compare.FIELDS.index(pair[1]))))
        self.assertNotEqual(first, compare.pick_spread(self.POOL, 20, seed="other"))

    def test_a_field_that_runs_out_is_passed_over(self):
        pool = [(1, "level"), (2, "level"), (3, "level"), (1, "stack")]
        self.assertEqual(len(compare.pick_spread(pool, 20, seed="s")), 4)
        picked = compare.pick_spread(pool, 2, seed="s")
        self.assertEqual(sorted(field for _, field in picked), ["level", "stack"])


if __name__ == "__main__":
    unittest.main()
