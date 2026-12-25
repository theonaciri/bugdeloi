import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import bench


class Bench(unittest.TestCase):
    def setUp(self):
        self.commit, self.cases = bench.fixtures()

    def cli(self, *args):
        return subprocess.run([sys.executable, str(bench.ROOT / "bench.py"), *args],
                              capture_output=True, text=True, check=False)

    def test_full_historical_index_and_snapshot_pin(self):
        counts, rows = bench.load_index()
        self.assertEqual(counts["prs"], 370)
        self.assertEqual(counts["records"], 1942)
        self.assertEqual(counts["sha256"], "debd882cd7c1fee046a4f2eae1f2c67bf2bc61b1bed32b04dbf8bea82457ceb2")
        self.assertEqual([row["record"] for row in rows], list(range(1, 1943)))
        self.assertEqual(set(rows[0]), {"record", "pr", "legi", "finding"})

    def test_index_keeps_empty_rows_multiline_and_multiple_articles(self):
        data = ('PR historique;LEGIARTI;ID du constat;texte\n'
                '#5;LEGIARTI000000000001 / LEGIARTI000000000002;R1;"note\nà ne pas importer"\n'
                '#6;;;autre\n').encode("utf-8-sig")
        with tempfile.TemporaryDirectory() as d:
            src = Path(d, "audit.csv")
            src.write_bytes(data)
            result = self.cli("index", str(src))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), [
            f"# sha256={bench.digest(data)} rows=2 prs=2",
            "5\tLEGIARTI000000000001,LEGIARTI000000000002\tR1", "6\t-\t-",
        ])

    def test_index_rejects_free_text_in_finding_id(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d, "audit.csv")
            path.write_text("PR historique;LEGIARTI;ID du constat\n#5;;texte libre à ne pas importer\n")
            result = self.cli("index", str(path))
            self.assertEqual(result.returncode, 2)
            self.assertEqual(result.stdout, "")

    def test_pinned_source_checks_quote_and_version(self):
        case = self.cases["C001"]
        header = f"Source [LEGI {case['legi']}](https://example.test), version applicable du {case['versionDate']}."
        fiche = f"# Article\n\n{header}\n\n> {case['source']}\n\n## Analyse"
        bench.verify_source_text(case, fiche)
        with self.assertRaises(ValueError):
            bench.verify_source_text(case, fiche.replace(case["versionDate"], "2015-01-01"))
        with self.assertRaises(ValueError):
            bench.verify_source_text(case, fiche.replace("> " + case["source"], "> Autre texte") + "\n\n> " + case["source"])

    def test_score_rejects_duplicate_or_empty_lot(self):
        for ids in ([], ["C001", "C001"]):
            with self.assertRaises(ValueError):
                bench.score(ids, {}, self.cases)

    def test_lookup_paginates_without_dropping_matches(self):
        a = json.loads(self.cli("find", "--pr", "872", "--limit", "1").stdout)
        b = json.loads(self.cli("find", "--pr", "872", "--limit", "1", "--offset", "1").stdout)
        self.assertGreater(a["count"], 1)
        self.assertEqual(a["nextOffset"], 1)
        self.assertNotEqual(a["hits"][0]["record"], b["hits"][0]["record"])
        self.assertIn("C004", a["cases"])
        self.assertEqual(self.cli("find", "--pr", "872", "--limit", "9").returncode, 2)

    def test_every_fixture_can_run_in_one_small_packet_without_answers(self):
        for key in self.cases:
            with self.subTest(key=key):
                result = self.cli("packet", key)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertLessEqual(len(result.stdout.encode()), 6000)
                [case] = json.loads(result.stdout)["cas"]
                self.assertEqual(set(case), {"id", "legi", "version", "texte", "questions"})
                self.assertTrue(all(set(q) == {"id", "question"} for q in case["questions"]))
                self.assertNotIn("github.com", result.stdout)

    def test_packet_fails_closed_without_partial_output(self):
        for args in (("C001", "C001"), ("C001", "C002", "C003", "C004"),
                     ("C001", "--bytes", "100"), ("C999",)):
            result = self.cli("packet", *args)
            self.assertEqual(result.returncode, 2)
            self.assertEqual(result.stdout, "")
        payload = bench.packet(["C003"], 6000, self.cases)
        size = len(payload.encode()) + 1
        self.assertEqual(bench.packet(["C003"], size, self.cases), payload)
        with self.assertRaises(ValueError):
            bench.packet(["C003"], size - 1, self.cases)

    def test_score_fails_wrong_type_and_does_not_ignore_missing(self):
        scored = bench.score(["C001", "C015"], {"C001": {"Q1": False, "Q2": 1}}, self.cases)
        self.assertEqual((scored["invariant"]["correct"], scored["invariant"]["total"],
                          scored["invariant"]["missing"], scored["invariant"]["casesAllCorrect"]), (1, 3, 1, 0))
        self.assertEqual(scored["qualification"]["missing"], 3)
        with self.assertRaises(ValueError):
            bench.score(["C001"], {"C001": {"Q99": True}}, self.cases)

    def test_score_controls_distinguish_correct_from_blanket_no(self):
        ids = list(self.cases)
        golden = {key: {q["id"]: q["expected"] for q in self.cases[key]["questions"]} for key in ids}
        blanket_no = {key: dict.fromkeys(golden[key], False) for key in ids}
        for group in bench.score(ids, golden, self.cases).values():
            self.assertEqual(group["correct"], group["total"])
            self.assertEqual(group["casesAllCorrect"], group["cases"])
        for group in bench.score(ids, blanket_no, self.cases).values():
            self.assertLess(group["correct"], group["total"])
            self.assertLess(group["casesAllCorrect"], group["cases"])

    def test_duplicate_submissions_fail_closed(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d, "answers.json")
            path.write_text('{"C001":{"Q1":false,"Q1":true}}')
            result = self.cli("score", str(path), "C001")
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, "")


if __name__ == "__main__":
    unittest.main()
