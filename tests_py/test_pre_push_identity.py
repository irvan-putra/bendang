"""A push carrying an agent's address is refused by the hook, not only by ci/push.sh.

On 1 January 2027 a commit was written with the agent's own address, ci/push.sh printed its refusal
and was not used, and a plain `git push` published the commit. These tests hold the hook to the same
answer, so the mistake is not available to the next run.
"""

import os
import subprocess
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOOK = os.path.join(ROOT, "ci", "pre-push-identity.sh")
PUSH = os.path.join(ROOT, "ci", "push.sh")
ZERO = "0" * 40
GOOD = ("irvan-putra", "irvan.putra@gmail.com")
AGENT = ("Instinct Agent", "agent@instinct.com")


def repo(tmp_path):
    """A clone with this repository's ci/ and MAINTAINERS, and no remote of its own."""
    work = tmp_path / "work"
    work.mkdir()
    run = lambda *a, **kw: subprocess.run(a, cwd=work, capture_output=True, text=True, **kw)
    run("git", "init", "-q", "-b", "main")
    for name in ("ci", "MAINTAINERS", "CONTRIBUTORS"):
        src = os.path.join(ROOT, name)
        if os.path.isdir(src):
            subprocess.run(["cp", "-r", src, str(work / name)], check=True)
        else:
            subprocess.run(["cp", src, str(work / name)], check=True)
    (work / "a.txt").write_text("one\n")
    return work


def commit(work, who, message="a change"):
    name, email = who
    subprocess.run(["git", "add", "a.txt"], cwd=work, check=True)
    subprocess.run(
        ["git", "-c", "user.name=" + name, "-c", "user.email=" + email,
         "commit", "-q", "-m", message],
        cwd=work, check=True,
    )
    return subprocess.run(["git", "rev-parse", "HEAD"], cwd=work, capture_output=True,
                          text=True, check=True).stdout.strip()


def hook(work, sha):
    lines = f"refs/heads/main {sha} refs/heads/main {ZERO}\n"
    return subprocess.run(["sh", HOOK], cwd=work, input=lines, capture_output=True, text=True)


def test_the_hook_refuses_a_commit_carrying_an_agent_address(tmp_path):
    work = repo(tmp_path)
    sha = commit(work, AGENT)
    result = hook(work, sha)
    assert result.returncode == 1, result.stdout + result.stderr
    assert "refusing the push" in result.stderr
    assert "agent@instinct.com" in result.stderr


def test_the_hook_passes_a_commit_carrying_the_checked_identity(tmp_path):
    work = repo(tmp_path)
    sha = commit(work, GOOD)
    result = hook(work, sha)
    assert result.returncode == 0, result.stderr


def test_the_hook_refuses_the_maintainer_address_with_one_letter_dropped(tmp_path):
    work = repo(tmp_path)
    sha = commit(work, ("irvan-putra", "irvan.putr@gmail.com"))
    result = hook(work, sha)
    assert result.returncode == 1
    assert "a contributor is never the maintainer" in result.stderr


def test_both_paths_refuse_the_same_commit(tmp_path):
    """ci/push.sh and the hook are one rule read from one file, so they cannot disagree."""
    work = repo(tmp_path)
    sha = commit(work, AGENT)
    from_hook = hook(work, sha)
    from_push = subprocess.run(["sh", PUSH], cwd=work, capture_output=True, text=True)
    assert from_hook.returncode == 1
    assert from_push.returncode == 1
    assert "agent@instinct.com" in from_hook.stderr
    assert "agent@instinct.com" in from_push.stderr
