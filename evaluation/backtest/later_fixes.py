"""Which files got a bug fix after a commit. Shares no code with the engine: another language, its own
reading of git, its own idea of a fix. Usage: later_fixes.py REPO COMMIT > out.json"""
import json
import re
import subprocess
import sys

FIX = re.compile(r"(^|[^a-z])(fix|fixes|fixed|fixing|bug|bugfix|hotfix|regression|crash)([^a-z]|$)", re.I)
NOT = re.compile(r"^(docs?|chore|tests?|style|ci|build|refactor|bump|deps)(\(|:|!)|typo|lint|format|readme|changelog", re.I)


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True, encoding="utf-8", errors="replace").stdout


def main(repo, commit):
    then = set(git(repo, "ls-tree", "-r", "--name-only", commit).splitlines())
    # The name a file has now, back to the name it had at the split.
    origin = {path: path for path in then}
    fixes = {}
    later = git(repo, "rev-list", "--reverse", "--no-merges", f"{commit}..HEAD").split()
    fix_commits = 0
    for revision in later:
        subject = git(repo, "show", "-s", "--format=%s", revision).strip()
        is_fix = bool(FIX.search(subject)) and not NOT.search(subject)
        fix_commits += is_fix
        out = git(repo, "diff-tree", "--no-commit-id", "-r", "-M", "--name-status", revision)
        for line in out.splitlines():
            parts = line.split("\t")
            path = parts[-1]
            if parts[0].startswith("R") and parts[1] in origin:
                origin[path] = origin.pop(parts[1])
            if is_fix and parts[0][0] in "MR" and path in origin:
                fixes[origin[path]] = fixes.get(origin[path], 0) + 1
    print(json.dumps({"commit": commit, "later": len(later), "fixCommits": fix_commits, "fixes": fixes}))


main(sys.argv[1], sys.argv[2])
