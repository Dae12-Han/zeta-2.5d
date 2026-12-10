"""Exercise scope inventory against disposable local clones; never create commits."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_scope as guard


class ScopeChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="scope-guard-test-")
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.repo = self.directory / "repo"
        source = (
            os.environ.get("SCOPE_GUARD_TEST_SOURCE")
            or subprocess.check_output(
                ["git", "rev-parse", "--show-toplevel"], text=True
            ).strip()
        )
        self.git_external(
            "clone", "--shared", "--no-checkout", "--quiet", source, str(self.repo)
        )
        self.git("sparse-checkout", "set", "--no-cone", "/README.md")
        self.git("switch", "--detach", "--quiet", "HEAD")
        self.git("update-ref", "refs/heads/scope-base", "HEAD")

    def git_external(self, *args):
        return subprocess.check_output(["git", *args], stderr=subprocess.PIPE)

    def git(self, *args):
        return self.git_external("-C", str(self.repo), *args)

    def start(self):
        return guard.start_snapshot(
            self.repo,
            "refs/heads/scope-base",
            "Separate worker output",
            ["Clean response"],
        )

    def approve(self, review, path, kind="direct"):
        review["files"][path].update(
            classification=kind,
            criterion="AC-1" if kind != "pre-existing" else "",
            necessity="The worker response must not contain initialization output.",
            evidence="Observed response parsing failure in the current worker entry.",
        )

    def test_unchanged_repo_passes_without_writing_repository(self):
        before = self.git("status", "--porcelain=v1", "-z", "--untracked-files=all")
        index = (self.repo / ".git/index").read_bytes()
        snapshot = self.start()
        review = guard.make_review(snapshot)
        self.assertEqual(guard.check_review(snapshot, review), [])
        self.assertEqual(index, (self.repo / ".git/index").read_bytes())
        self.assertEqual(
            before, self.git("status", "--porcelain=v1", "-z", "--untracked-files=all")
        )

    def test_committed_pr_diff_is_included_using_existing_history(self):
        self.git("update-ref", "refs/heads/scope-base", "HEAD~1")
        expected = set(
            guard.paths(
                self.git("diff", "--no-renames", "--name-only", "-z", "HEAD~1", "HEAD")
            )
        )
        self.assertTrue(expected)
        review = guard.make_review(self.start())
        self.assertTrue(
            all("committed" in review["files"][name]["layers"] for name in expected)
        )

    def test_cli_runs_pending_then_reviewed_without_repository_writes(self):
        script = Path(guard.__file__)
        snapshot = self.directory / "start.json"
        review = self.directory / "review.json"

        def run(*args):
            return subprocess.run(
                [sys.executable, str(script), *map(str, args)],
                capture_output=True,
                check=False,
            )

        result = run(
            "start",
            "--repo",
            self.repo,
            "--base",
            "refs/heads/scope-base",
            "--goal",
            "Separate output",
            "--criterion",
            "Clean JSON",
            "--output",
            snapshot,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        (self.repo / "worker.py").write_text("response = 1\n")
        before = self.git("status", "--porcelain=v1", "-z", "--untracked-files=all")
        self.assertEqual(
            run("scan", "--snapshot", snapshot, "--output", review).returncode, 0
        )
        self.assertEqual(
            run("check", "--snapshot", snapshot, "--review", review).returncode, 1
        )
        value = json.loads(review.read_text())
        self.approve(value, "worker.py")
        review.write_text(json.dumps(value))
        result = run("check", "--snapshot", snapshot, "--review", review)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(
            before, self.git("status", "--porcelain=v1", "-z", "--untracked-files=all")
        )

    def test_inventory_covers_staged_unstaged_and_unusual_untracked_name(self):
        (self.repo / "worker.py").write_text("response = 1\n")
        self.git("add", "--sparse", "--", "worker.py")
        with (self.repo / "README.md").open("a") as stream:
            stream.write("\nchange\n")
        (self.repo / "notes\twith\nspaces.txt").write_text("note")
        review = guard.make_review(self.start())
        self.assertIn("staged", review["files"]["worker.py"]["layers"])
        self.assertIn("unstaged", review["files"]["README.md"]["layers"])
        self.assertIn("untracked", review["files"]["notes\twith\nspaces.txt"]["layers"])

    def test_new_changed_file_requires_a_decision(self):
        snapshot = self.start()
        (self.repo / "worker.py").write_text("response = 1\n")
        review = guard.make_review(snapshot)
        self.assertTrue(guard.check_review(snapshot, review))
        self.approve(review, "worker.py")
        self.assertEqual(guard.check_review(snapshot, review), [])

    def test_file_added_after_review_is_detected(self):
        snapshot = self.start()
        review = guard.make_review(snapshot)
        (self.repo / "unrelated.md").write_text("unrelated")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_evidence_is_invalid_after_file_content_changes(self):
        snapshot = self.start()
        path = self.repo / "worker.py"
        path.write_text("response = 1\n")
        review = guard.make_review(snapshot)
        self.approve(review, "worker.py")
        path.write_text("response = 2\n")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_index_change_is_detected_even_if_worktree_is_restored(self):
        snapshot = self.start()
        path = self.repo / "worker.py"
        path.write_text("first\n")
        self.git("add", "--sparse", "--", "worker.py")
        review = guard.make_review(snapshot)
        self.approve(review, "worker.py")
        path.write_text("unrelated staged change\n")
        self.git("add", "--sparse", "--", "worker.py")
        path.write_text("first\n")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_base_ref_move_requires_new_baseline(self):
        snapshot = self.start()
        review = guard.make_review(snapshot)
        self.git("update-ref", "refs/heads/scope-base", "HEAD~1")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_head_move_requires_fresh_review(self):
        snapshot = self.start()
        review = guard.make_review(snapshot)
        self.git("switch", "--detach", "--quiet", "HEAD~1")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_preexisting_unstaged_work_is_preserved_and_edits_are_detected(self):
        path = self.repo / "personal-note.txt"
        path.write_text("user work")
        snapshot = self.start()
        review = guard.make_review(snapshot)
        self.approve(review, "personal-note.txt", "pre-existing")
        self.assertEqual(guard.check_review(snapshot, review), [])
        path.write_text("changed user work")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_preexisting_staged_file_cannot_be_exempted(self):
        (self.repo / "personal-note.txt").write_text("user work")
        self.git("add", "--sparse", "--", "personal-note.txt")
        snapshot = self.start()
        review = guard.make_review(snapshot)
        self.approve(review, "personal-note.txt", "pre-existing")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_deletion_and_rename_need_both_paths_reviewed(self):
        snapshot = self.start()
        (self.repo / "README.md").rename(self.repo / "renamed.md")
        review = guard.make_review(snapshot)
        self.assertIn("README.md", review["files"])
        self.assertIn("renamed.md", review["files"])
        self.approve(review, "README.md")
        self.assertTrue(guard.check_review(snapshot, review))
        self.approve(review, "renamed.md", "required")
        self.assertEqual(guard.check_review(snapshot, review), [])

    def test_outside_scope_cannot_be_waived_by_writing_a_reason(self):
        snapshot = self.start()
        (self.repo / "unrelated.md").write_text("baseline CI fix")
        review = guard.make_review(snapshot)
        self.approve(review, "unrelated.md", "outside")
        self.assertTrue(guard.check_review(snapshot, review))

    def test_criteria_and_evidence_are_required(self):
        snapshot = self.start()
        (self.repo / "worker.py").write_text("response = 1")
        review = guard.make_review(snapshot)
        self.approve(review, "worker.py")
        review["files"]["worker.py"]["criterion"] = "unknown-criterion"
        self.assertTrue(guard.check_review(snapshot, review))
        review["files"]["worker.py"]["criterion"] = "AC-1"
        review["files"]["worker.py"]["evidence"] = ""
        self.assertTrue(guard.check_review(snapshot, review))

    def test_symlink_inventory_does_not_read_the_target_file(self):
        snapshot = self.start()
        private = self.directory / "private.txt"
        private.write_text("not part of this repository")
        (self.repo / "linked.txt").symlink_to(private)
        review = guard.make_review(snapshot)
        state = review["files"]["linked.txt"]["state"]["worktree"]
        self.assertEqual(state["kind"], "symlink")
        self.assertNotIn("not part of this repository", json.dumps(review))

    def test_review_output_cannot_be_written_inside_repository_or_overwritten(self):
        review = guard.make_review(self.start())
        with self.assertRaises(ValueError):
            guard.write_json(self.repo / "scope.json", review, self.repo)
        output = self.directory / "review.json"
        guard.write_json(output, review, self.repo)
        with self.assertRaises(FileExistsError):
            guard.write_json(output, review, self.repo)


if __name__ == "__main__":
    unittest.main()
