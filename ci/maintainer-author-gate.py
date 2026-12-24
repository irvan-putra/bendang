#!/usr/bin/env python3
"""Whether a push's commits are the maintainer's own, so the recorder stays out.

Run by .github/workflows/contributors.yml before ci/record-contributor.py. On
25 December 2026 the recorder wrote the maintainer into CONTRIBUTORS as
"N: irvan-putra / E: irvan.puta@gmail.com", from a push whose commits carried a
mistyped maintainer address: the file's own comment says an empty list means
every commit here is the maintainer's, so the entry contradicted the file, and
the push guard then read that E: line and accepted the very address it exists
to refuse.

The recorder is patuh's canonical copy and the consistency gate refuses a copy
that differs from it, so the rule that keeps the maintainer out of that file
lives here, in front of the recorder, rather than inside it. This script exits 0
when every author a push carries is the maintainer or a bot, and the workflow
skips the recorder on that answer; it exits 1 otherwise and the recorder runs.

A maintainer is recognised two ways, and the second is why this exists: by the
name their commits carry, and by an address that is a near miss of the one
MAINTAINERS names. A mistyped address is still the maintainer, and the guard
that reads addresses must not be the thing that records it.

    GITHUB_EVENT_PATH=... python3 ci/maintainer-author-gate.py
"""

import json
import os
import re
import sys

MAINTAINERS = "MAINTAINERS"
# How far an address may be from a maintainer's and still be read as a mistyping
# of it rather than as another person. One character is the typo this was
# written for (puta for putra); two leaves room for a doubled or dropped letter
# in a short local part without reaching the next plausible person's address.
NEAR_MISS = 2


def maintainer_addresses(text):
    """The addresses MAINTAINERS gives its maintainers."""
    found = set()
    for line in (text or "").splitlines():
        m = re.match(r"^M:[ \t]*[^<]*<([^>]+)>", line)
        if m:
            found.add(m.group(1).strip().lower())
    return found


def maintainer_names(text):
    """The names MAINTAINERS gives its maintainers, in a shape a name matches.

    "Irvan Putra" and "irvan-putra" are the same person, and the second is the
    spelling a commit carries.
    """
    found = set()
    for line in (text or "").splitlines():
        m = re.match(r"^M:[ \t]*([^<]*?)<", line)
        if m:
            found.add(named(m.group(1)))
    return found


def named(name):
    """A name with everything but its letters and digits taken out, lowercased."""
    return "".join(ch for ch in (name or "").lower() if ch.isalnum())


def edits(a, b):
    """How many single-character edits turn one string into the other."""
    if a == b:
        return 0
    previous = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        current = [i]
        for j, cb in enumerate(b, 1):
            current.append(
                min(
                    previous[j] + 1,
                    current[j - 1] + 1,
                    previous[j - 1] + (ca != cb),
                )
            )
        previous = current
    return previous[-1]


def near_miss(email, addresses):
    """Whether an address is a maintainer's with a letter or two out of place."""
    local, _, domain = (email or "").strip().lower().partition("@")
    for known in addresses:
        known_local, _, known_domain = known.partition("@")
        if domain == known_domain and edits(local, known_local) <= NEAR_MISS:
            return known
    return ""


def bot(name, email):
    """Whether an identity is a platform bot's rather than a person's."""
    return "[bot]" in (email or "") or "[bot]" in (name or "")


def maintainer_only(commits, maintainers_text):
    """Whether every author a push carries is the maintainer's or a bot's.

    Returns the answer and the addresses it could not account for, so the
    workflow can say which author made it run the recorder.
    """
    addresses = maintainer_addresses(maintainers_text)
    names = maintainer_names(maintainers_text)
    others = []
    for commit in commits:
        payload = commit.get("commit") or commit
        who = payload.get("author") or {}
        email = (who.get("email") or "").strip().lower()
        name = (who.get("name") or "").strip()
        if not email:
            continue
        if bot(name, email):
            continue
        if named(name) in names or email in addresses or near_miss(email, addresses):
            continue
        others.append(email)
    return (not others), others


def main():
    event_path = os.environ.get("GITHUB_EVENT_PATH", "")
    if not event_path or not os.path.isfile(event_path):
        sys.exit("maintainer-author-gate: no GITHUB_EVENT_PATH")
    with open(event_path, encoding="utf-8") as f:
        event = json.load(f)
    commits = event.get("commits") or []
    text = open(MAINTAINERS, encoding="utf-8").read()
    mine, others = maintainer_only(commits, text)
    if mine:
        print("maintainer-author-gate: every author in this push is the maintainer's")
        return 0
    print(
        "maintainer-author-gate: not the maintainer's alone: "
        + ", ".join(sorted(others))
    )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
