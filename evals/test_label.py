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


def claude_label(job_id, **fields):
    label = {
        "job_id": job_id,
        "split": "dev",
        "level": "intern",
        "role_family": "swe",
        "cities": ["Berlin"],
        "languages_required": ["en"],
        "stack": ["Python"],
        "grad_year_min": None,
        "grad_year_max": None,
        "visa_sponsorship": "not_stated",
        "labeller": "claude",
    }
    label.update(fields)
    return label


def answer_like(label, **fields):
    answer = {key: label[key] for key in label if key not in ("split", "labeller")}
    answer["error"] = None
    answer.update(fields)
    return answer


class ReviewPlan(unittest.TestCase):
    def test_disagreements_failed_reads_and_spot_check(self):
        labels = {1: claude_label(1), 2: claude_label(2), 3: claude_label(3), 4: claude_label(4, labeller="juan")}
        answers = {
            1: answer_like(labels[1], level="junior", stack=["Python", "Excel", "LinkedIn"]),  # Excel etc. ignored
            2: {"job_id": 2, "error": "bad start date"},
            # job 3: no answer row at all
        }
        plan = label.review_plan(labels, answers)
        self.assertEqual(plan["choose"], [(1, "level")])
        self.assertEqual(plan["blind"], [(2, field) for field in label.FIELDS] + [(3, field) for field in label.FIELDS])
        self.assertEqual(plan["agreed"], 6)  # job 1's other fields; job 4 is Juan's own label
        self.assertEqual(len(plan["spot"]), 6)

    def test_each_split_has_its_own_plan_and_spot_check(self):
        dev = {job: claude_label(job) for job in range(1, 6)}
        answers = {job: answer_like(dev[job]) for job in dev}
        answers[1]["level"] = "junior"
        before = label.review_plan(dev, answers, "dev")
        test = {job: claude_label(job, split="test") for job in range(6, 12)}
        answers |= {job: answer_like(test[job]) for job in test}
        answers[6]["role_family"] = "data"
        both = dev | test
        self.assertEqual(label.review_plan(both, answers, "dev"), before)  # test labels change nothing in dev
        test_plan = label.review_plan(both, answers, "test")
        self.assertEqual(test_plan["choose"], [(6, "role_family")])
        self.assertEqual(len(test_plan["spot"]), label.SPOT_CHECK_SIZE)
        self.assertTrue(all(job in test for job, _ in test_plan["spot"]))
        whole = label.review_plan(both, answers)
        self.assertEqual(whole["choose"], before["choose"] + test_plan["choose"])
        self.assertEqual(whole["spot"], before["spot"] + test_plan["spot"])
        self.assertEqual(whole["agreed"], before["agreed"] + test_plan["agreed"])
        self.assertEqual(label.splits_of(both), ["dev", "test"])

    def test_plan_uses_claudes_original_values_after_a_review(self):
        labels = {1: claude_label(1)}
        answers = {1: answer_like(labels[1], level="junior")}
        label.record_choice(labels[1], "level", "v2", "junior")
        self.assertEqual(labels[1]["level"], "junior")
        self.assertEqual(label.review_plan(labels, answers)["choose"], [(1, "level")])
        self.assertTrue(label.is_done(labels[1], "level", "choose"))


class GuideRecheck(unittest.TestCase):
    def test_plan_ignores_a_value_changed_by_a_guide_recheck(self):
        labels = {1: claude_label(1, stack=["Cloudflare"], recheck={"stack": {"claude": ["Python"]}})}
        answers = {1: answer_like(claude_label(1))}
        self.assertEqual(label.claude_value(labels[1], "stack"), ["Python"])
        self.assertNotIn((1, "stack"), label.review_plan(labels, answers)["choose"])


class Recording(unittest.TestCase):
    def test_choice_keeps_claudes_value_and_who_picked(self):
        entry = claude_label(1)
        label.record_choice(entry, "grad_years", "own", (None, None), own=(2026, 2027))
        self.assertEqual((entry["grad_year_min"], entry["grad_year_max"]), (2026, 2027))
        review = entry["review"]["grad_years"]
        self.assertEqual((review["labeller"], review["picked"]), ("juan", "own"))
        self.assertEqual((review["claude"], review["v2"]), ([None, None], [None, None]))
        self.assertEqual(entry["labeller"], "claude")  # the row stays Claude's; the field records Juan

    def test_spot_check_kept_own_is_a_shared_mistake(self):
        labels = {1: claude_label(1)}
        label.record_blind(labels[1], "cities", "spot", ["Munich"], kept_blind=True)
        self.assertEqual(labels[1]["cities"], ["Munich"])
        self.assertEqual(labels[1]["spot_check"]["cities"]["claude"], ["Berlin"])
        plan = {"spot": [(1, "cities"), (1, "level")]}
        self.assertEqual(label.spot_mistakes(labels, plan), (1, [(1, "cities")]))

    def test_blind_for_a_failed_read_goes_in_review(self):
        entry = claude_label(1)
        label.record_blind(entry, "level", "blind", "intern", kept_blind=False)
        self.assertEqual(entry["review"]["level"]["picked"], "claude")
        self.assertIsNone(entry["review"]["level"]["v2"])
        self.assertNotIn("spot_check", entry)


class ClaudeReviewAndJuansCheck(unittest.TestCase):
    def test_review_pass_records_its_labeller_and_reason(self):
        entry = claude_label(1)
        label.record_choice(entry, "level", "v2", "junior", labeller="claude-review", reason='"2+ years"', confidence="high")
        review = entry["review"]["level"]
        self.assertEqual((review["labeller"], review["reason"], review["confidence"]), ("claude-review", '"2+ years"', "high"))
        juans = claude_label(2)
        label.record_choice(juans, "level", "v2", "junior")  # from the terminal: no reason asked
        self.assertNotIn("reason", juans["review"]["level"])

    def test_juan_overrules_a_pick(self):
        entry = claude_label(1)
        label.record_choice(entry, "level", "v2", "junior", labeller="claude-review", reason="r", confidence="low")
        label.record_check(entry, "level", "choose", "claude")
        review = entry["review"]["level"]
        self.assertEqual(entry["level"], "intern")
        self.assertEqual((review["labeller"], review["picked"]), ("juan", "claude"))
        self.assertEqual(review["earlier"]["labeller"], "claude-review")
        self.assertEqual(review["earlier"]["picked"], "v2")
        self.assertNotIn("reason", review)  # the review's reason moved under earlier

    def test_juan_agrees_with_a_blind_spot_answer(self):
        labels = {1: claude_label(1)}
        label.record_blind(labels[1], "grad_years", "spot", (2026, 2027), kept_blind=True, labeller="claude-review")
        label.record_check(labels[1], "grad_years", "spot", "blind")
        self.assertEqual((labels[1]["grad_year_min"], labels[1]["grad_year_max"]), (2026, 2027))
        self.assertEqual(label.spot_mistakes(labels, {"spot": [(1, "grad_years")]}), (1, [(1, "grad_years")]))

    def test_juan_takes_the_shared_answer_back(self):
        labels = {1: claude_label(1)}
        label.record_blind(labels[1], "cities", "spot", ["Munich"], kept_blind=True, labeller="claude-review")
        label.record_check(labels[1], "cities", "spot", "shared")
        self.assertEqual(labels[1]["cities"], ["Berlin"])
        self.assertEqual(label.spot_mistakes(labels, {"spot": [(1, "cities")]}), (1, []))

    def test_check_relayed_from_another_chat(self):
        entry = claude_label(1, role_family="ai")
        label.record_choice(entry, "role_family", "claude", "swe", labeller="claude-review", reason="r", confidence="low")
        label.record_check(entry, "role_family", "choose", "claude", labeller="claude-chat")
        review = entry["review"]["role_family"]
        self.assertEqual((review["labeller"], review["earlier"]["labeller"]), ("claude-chat", "claude-review"))
        self.assertEqual(entry["role_family"], "ai")

    def test_check_takes_v2_or_claudes_stack_as_shown(self):
        entry = claude_label(1, stack=["Python", "Excel"])
        label.record_choice(entry, "stack", "v2", ["SQL"], labeller="claude-review")
        label.record_check(entry, "stack", "choose", "claude")
        self.assertEqual(entry["stack"], ["Python"])  # Excel left out, as the question showed it
        label.record_check(entry, "stack", "choose", "v2")
        self.assertEqual(entry["stack"], ["SQL"])

    def test_check_refuses_the_wrong_kind_or_a_missing_value(self):
        entry = claude_label(1)
        label.record_blind(entry, "level", "blind", "junior", kept_blind=True, labeller="claude-review")
        with self.assertRaises(ValueError):
            label.record_check(entry, "level", "choose", "claude")
        with self.assertRaises(ValueError):
            label.record_check(entry, "level", "blind", "own")
        label.record_check(entry, "level", "blind", "claude")
        self.assertEqual(entry["level"], "intern")

    def test_juan_types_his_own(self):
        entry = claude_label(1)
        label.record_blind(entry, "stack", "blind", ["Go"], kept_blind=True, labeller="claude-review")
        label.record_check(entry, "stack", "blind", "own", own=["Rust"])
        self.assertEqual(entry["stack"], ["Rust"])
        self.assertEqual(entry["review"]["stack"]["own"], ["Rust"])


class ClaudePickSavesStackAsShown(unittest.TestCase):
    def test_doesnt_count_items_left_out_but_kept_in_the_entry(self):
        entry = claude_label(1, stack=["Python", "Excel"])
        label.record_choice(entry, "stack", "claude", ["Python", "SQL"])
        self.assertEqual(entry["stack"], ["Python"])
        self.assertEqual(entry["review"]["stack"]["claude"], ["Python", "Excel"])


class ParsePick(unittest.TestCase):
    def test_options_own_answers_and_none(self):
        self.assertEqual(label.parse_pick(" 2 ", "level"), ("2", None))
        self.assertEqual(label.parse_pick("g", "role_family"), ("own", "growth_gtm"))
        self.assertEqual(label.parse_pick("-", "stack"), ("own", []))
        self.assertEqual(label.parse_pick("-", "visa_sponsorship"), ("own", "not_stated"))
        self.assertEqual(label.parse_pick("2026-2027", "grad_years"), ("own", (2026, 2027)))

    def test_refused(self):
        for answer, field in [("", "level"), ("-", "level"), ("x", "role_family")]:
            with self.assertRaises(ValueError, msg=answer):
                label.parse_pick(answer, field)


class OptionOrder(unittest.TestCase):
    def test_fixed_and_mixed(self):
        orders = [label.claude_first(job, field) for job in range(40) for field in label.FIELDS]
        self.assertEqual(orders, [label.claude_first(job, field) for job in range(40) for field in label.FIELDS])
        self.assertTrue(0.35 < sum(orders) / len(orders) < 0.65)


class Show(unittest.TestCase):
    def test_values_on_screen(self):
        self.assertEqual(label.show("grad_years", (None, None)), "not stated")
        self.assertEqual(label.show("grad_years", (2027, 2027)), "2027")
        self.assertEqual(label.show("stack", []), "none")
        self.assertEqual(label.show("cities", ["Paris", "Lyon"]), "Paris, Lyon")


if __name__ == "__main__":
    unittest.main()
