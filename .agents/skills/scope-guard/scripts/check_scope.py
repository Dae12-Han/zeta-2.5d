"""Read-only Git scope inventory. Decisions remain the reviewer's responsibility.

Only explicit JSON outputs outside the repository are written. No fetch, checkout,
add, reset, commit, push, automatic repair, or semantic approval is performed.
Requires Python 3.10+ and Git; no third-party Python dependencies.
"""

import argparse
import hashlib
import json
import os
import stat
import subprocess
import sys
from pathlib import Path

VERSION = 1


def git(repo, *args):
    result = subprocess.run(
        ["git", "-c", "core.fsmonitor=false", "-C", str(repo), *args],
        env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"},
        capture_output=True,
        check=False,
    )
    if result.returncode:
        raise ValueError(result.stderr.decode(errors="replace").strip())
    return result.stdout


def resolve_commit(repo, ref):
    return (
        git(repo, "rev-parse", "--verify", "--end-of-options", ref + "^{commit}")
        .decode()
        .strip()
    )


def paths(raw):
    return [os.fsdecode(value) for value in raw.split(b"\0") if value]


def tree_entries(repo, revision):
    entries = {}
    for record in git(repo, "ls-tree", "-r", "-z", revision).split(b"\0"):
        if record:
            metadata, name = record.split(b"\t", 1)
            entries[os.fsdecode(name)] = metadata.decode("ascii")
    return entries


def index_entries(repo):
    entries = {}
    for record in git(repo, "ls-files", "--stage", "-z").split(b"\0"):
        if record:
            metadata, name = record.split(b"\t", 1)
            entries.setdefault(os.fsdecode(name), []).append(metadata.decode("ascii"))
    return entries


def disk_state(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return {"kind": "missing"}
    if stat.S_ISLNK(info.st_mode):
        # Record the link itself; never hash a target outside the repository.
        return {"kind": "symlink", "target": os.fsdecode(os.readlink(path))}
    if not stat.S_ISREG(info.st_mode):
        return {"kind": "unsupported", "mode": info.st_mode}
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    after = path.lstat()

    def identity(value):
        return (value.st_ino, value.st_size, value.st_mtime_ns, value.st_mode)

    if identity(info) != identity(after):
        raise ValueError(f"File changed during inspection: {str(path)!r}; scan again")
    return {
        "kind": "file",
        "sha256": digest.hexdigest(),
        "executable": bool(info.st_mode & 0o111),
    }


def inspect_repo(repo, base_ref):
    repo = Path(
        os.fsdecode(git(repo, "rev-parse", "--show-toplevel")).strip()
    ).resolve()
    head = resolve_commit(repo, "HEAD")
    tip = resolve_commit(repo, base_ref)
    common = git(repo, "merge-base", tip, head).decode().strip()
    diff = (
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--name-only",
        "-z",
    )
    layers = {
        "committed": paths(git(repo, *diff, common, head, "--")),
        "staged": paths(git(repo, *diff, "--cached", head, "--")),
        "unstaged": paths(git(repo, *diff, "--")),
        "untracked": paths(
            git(repo, "ls-files", "--others", "--exclude-standard", "-z")
        ),
    }
    conflicts = paths(git(repo, *diff, "--diff-filter=U", "--"))
    base_tree, head_tree, index = (
        tree_entries(repo, common),
        tree_entries(repo, head),
        index_entries(repo),
    )
    all_paths = sorted(set().union(*layers.values()))
    files = {}
    for name in all_paths:
        state = {
            "base": base_tree.get(name),
            "head": head_tree.get(name),
            "index": index.get(name, []),
            "worktree": disk_state(repo / name),
        }
        files[name] = {
            "layers": [label for label, names in layers.items() if name in names],
            "state": state,
            "fingerprint": hashlib.sha256(
                json.dumps(state, sort_keys=True).encode()
            ).hexdigest(),
        }
    return {
        "version": VERSION,
        "repo": str(repo),
        "base_ref": base_ref,
        "base_tip": tip,
        "merge_base": common,
        "head": head,
        "conflicts": conflicts,
        "files": files,
    }


def start_snapshot(repo, base_ref, goal, criteria):
    if not isinstance(goal, str) or not goal.strip():
        raise ValueError("Provide the user's goal")
    if not criteria or any(
        not isinstance(item, str) or not item.strip() for item in criteria
    ):
        raise ValueError("Provide concrete acceptance criteria")
    snapshot = inspect_repo(repo, base_ref)
    snapshot.update(
        goal=goal, criteria={f"AC-{i}": value for i, value in enumerate(criteria, 1)}
    )
    return snapshot


def make_review(snapshot):
    if snapshot.get("version") != VERSION:
        raise ValueError("Unsupported snapshot version")
    review = inspect_repo(snapshot["repo"], snapshot["base_ref"])
    review.update(goal=snapshot["goal"], criteria=snapshot["criteria"])
    for entry in review["files"].values():
        entry.update(classification="pending", criterion="", necessity="", evidence="")
    return review


def check_review(snapshot, review):
    current = make_review(snapshot)
    errors = []
    for field in (
        "version",
        "repo",
        "base_ref",
        "base_tip",
        "merge_base",
        "head",
        "goal",
        "criteria",
    ):
        if review.get(field) != current[field]:
            errors.append(
                f"Review field {field!r} is stale or changed; inspect and scan again"
            )
    for field in ("base_tip", "merge_base"):
        if current[field] != snapshot[field]:
            errors.append(
                f"Baseline {field!r} moved; retain the old record and create a new snapshot"
            )
    if current["conflicts"]:
        errors.append("Unresolved merge conflicts: " + repr(current["conflicts"]))
    decisions = review.get("files", {})
    if not isinstance(decisions, dict):
        raise TypeError("Review files must be an object")
    for name in sorted(set(current["files"]) - set(decisions)):
        errors.append(f"Unreviewed changed path: {name!r}")
    for name in sorted(set(decisions) - set(current["files"])):
        errors.append(
            f"Review path is no longer in the diff: {name!r}; refresh the record"
        )
    for name in sorted(set(decisions) & set(current["files"])):
        decision, actual = decisions[name], current["files"][name]
        if not isinstance(decision, dict):
            errors.append(f"Invalid review entry: {name!r}")
            continue
        if any(
            decision.get(key) != actual[key]
            for key in ("fingerprint", "state", "layers")
        ):
            errors.append(
                f"Changed since inspection: {name!r}; re-review all affected hunks"
            )
        if actual["state"]["worktree"]["kind"] == "unsupported":
            errors.append(
                f"Directory/submodule/special file requires separate inspection: {name!r}"
            )
        kind = decision.get("classification")
        if kind not in {"direct", "required", "pre-existing"}:
            errors.append(f"Unresolved scope classification {kind!r}: {name!r}")
            continue
        for field in ("necessity", "evidence"):
            if not isinstance(decision.get(field), str) or not decision[field].strip():
                errors.append(f"Missing {field}: {name!r}")
        if kind == "pre-existing":
            initial = snapshot["files"].get(name)
            if initial is None or any(
                initial[key] != actual[key]
                for key in ("fingerprint", "state", "layers")
            ):
                errors.append(f"Pre-existing work was added or modified: {name!r}")
            if set(actual["layers"]) & {"committed", "staged"}:
                errors.append(
                    f"Committed/staged content cannot be exempted as user work: {name!r}"
                )
        elif decision.get("criterion") not in snapshot["criteria"]:
            errors.append(f"Missing or unknown acceptance criterion: {name!r}")
    return errors


def write_json(path, value, repo):
    destination = Path(path).resolve()
    if destination.is_relative_to(Path(repo).resolve()):
        raise ValueError(
            "Keep scope records outside the repository (for example in an OS temporary directory)"
        )
    with destination.open("x", encoding="utf-8") as stream:
        json.dump(value, stream, indent=2, sort_keys=True)
        stream.write("\n")


def read_json(path):
    with Path(path).open(encoding="utf-8") as stream:
        value = json.load(stream)
    if not isinstance(value, dict):
        raise TypeError("Expected a JSON object")
    return value


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    start = commands.add_parser(
        "start", help="Record a local Git baseline and the user's acceptance criteria"
    )
    start.add_argument("--repo", default=".")
    start.add_argument(
        "--base", required=True, help="Existing local commit/ref, e.g. origin/develop"
    )
    start.add_argument("--goal", required=True)
    start.add_argument("--criterion", action="append", required=True)
    start.add_argument("--output", type=Path, required=True)
    scan = commands.add_parser(
        "scan", help="Create a pending review inventory, never automatic decisions"
    )
    scan.add_argument("--snapshot", type=Path, required=True)
    scan.add_argument("--output", type=Path, required=True)
    check = commands.add_parser(
        "check",
        help="Verify inventory coverage and evidence freshness, not semantic correctness",
    )
    check.add_argument("--snapshot", type=Path, required=True)
    check.add_argument("--review", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "start":
            value = start_snapshot(args.repo, args.base, args.goal, args.criterion)
            write_json(args.output, value, value["repo"])
            print(
                f"Snapshot saved; {len(value['files'])} changed paths already present"
            )
        elif args.command == "scan":
            value = make_review(read_json(args.snapshot))
            write_json(args.output, value, value["repo"])
            print(
                f"Pending inventory saved; {len(value['files'])} paths require scope/ownership review"
            )
        else:
            errors = check_review(read_json(args.snapshot), read_json(args.review))
            print(
                json.dumps(
                    {"inventory_complete": not errors, "errors": errors}, indent=2
                )
            )
            print(
                "Inventory coverage only; this does not prove scope necessity, test success, approval, or mergeability."
            )
            return 1 if errors else 0
    except (KeyError, TypeError, ValueError, OSError) as error:
        print(f"Scope inspection failed: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
