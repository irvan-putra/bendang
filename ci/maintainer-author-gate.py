#!/usr/bin/env python3
"""CONTRIBUTORS records nobody who is the maintainer.

Run as part of `mise run check`. On 25 December 2026 the contributors bot wrote
"N: irvan-putra / E: the MAINTAINERS address with one letter dropped" into
CONTRIBUTORS, from a push whose
commits carried a mistyped maintainer address. The file's own comment says an
empty list means every commit here is the maintainer's, so the entry
contradicted the file, and the push guard, which reads that file's E: lines,
then accepted the very address it exists to refuse.

The bot and the guard are patuh's pinned copies: the consistency gate refuses a
copy of either that differs from patuh's, so the rule that catches this belongs
in a check of this repository's own. It reads both files and fails when
CONTRIBUTORS names a maintainer, by the name their commits carry or by an
address one or two edits from the one MAINTAINERS names on the same domain.

Exit code 1 when CONTRIBUTORS records the maintainer, naming the lines.
"""

import re

MAINTAINERS = "MAINTAINERS"
CONTRIBUTORS = "CONTRIBUTORS"
# How far a recorded address may be from a maintainer's and still be read as a
# mistyping of it rather than as another person. One character is the typo this
# was written for (puta for putra); two leaves room for a doubled or dropped
# letter in a short local part without reaching the next plausible person.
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
    """The maintainer address this one is a mistyping of, or an empty string."""
    local, _, domain = (email or "").strip().lower().partition("@")
    for known in addresses:
        known_local, _, known_domain = known.partition("@")
        if domain == known_domain and edits(local, known_local) <= NEAR_MISS:
            return known
    return ""


def recorded(text):
    """The entries CONTRIBUTORS records, as (line number, name, address)."""
    found = []
    name = ""
    for number, line in enumerate((text or "").splitlines(), 1):
        m = re.match(r"^N:[ \t]*(.*)$", line)
        if m:
            name = m.group(1).strip()
            continue
        m = re.match(r"^E:[ \t]*([^ \t]+)", line)
        if m:
            found.append((number, name, m.group(1).strip().lower()))
    return found


def findings(maintainers_text, contributors_text):
    """The lines that record the maintainer, each with why."""
    addresses = maintainer_addresses(maintainers_text)
    names = maintainer_names(maintainers_text)
    out = []
    for number, name, email in recorded(contributors_text):
        if named(name) in names:
            out.append(
                (number, email, f"the name {name} is a maintainer's in {MAINTAINERS}")
            )
            continue
        known = near_miss(email, addresses)
        if known:
            out.append((number, email, f"a mistyping of the maintainer's {known}"))
    return out


def main():
    maintainers = open(MAINTAINERS, encoding="utf-8").read()
    contributors = open(CONTRIBUTORS, encoding="utf-8").read()
    found = findings(maintainers, contributors)
    for number, email, why in found:
        print(f"FAIL {CONTRIBUTORS}:{number} records {email}: {why}")
    if found:
        print(
            f"maintainer-author-gate: {len(found)} line(s) record the maintainer;"
            f" {CONTRIBUTORS} lists contributors, and an empty list means every"
            " commit here is the maintainer's"
        )
        return 1
    print(
        "maintainer-author-gate: "
        f"{len(recorded(contributors))} contributor(s), none of them the maintainer"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
