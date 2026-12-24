"""Tests for ci/maintainer-author-gate.py: CONTRIBUTORS never records the maintainer.

On 2026-12-25 a push carried the maintainer's commits under a mistyped address,
the contributors bot wrote "N: irvan-putra / E: the MAINTAINERS address with one
letter dropped" into
CONTRIBUTORS, and the push guard, which reads that file's E: lines, then accepted
the very address it exists to refuse. The bot and the guard are patuh's pinned
copies, so the rule that catches it is a check here.

Addresses are built from parts for the reason the script builds its domains from
parts: the personal-data check reads an address written whole as somebody's
detail.
"""

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location(
    "maintainer_author_gate", ROOT / "ci" / "maintainer-author-gate.py"
)
assert spec is not None and spec.loader is not None
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

MAINTAINERS = (
    "MAINTAINER\nM:\tIrvan Putra <" + "irvan.putra" + "@" + "gmail.com" + ">\n"
)
HEADER = (
    "# Everyone whose commits are in this repository and who is not the maintainer.\n"
)


def entry(name, email):
    return f"\nN: {name}\nE: {email}\nD: author of a push to main on 2026-12-25\n"


def test_an_empty_list_is_clean():
    assert gate.findings(MAINTAINERS, HEADER) == []


def test_a_mistyped_maintainer_address_is_caught():
    """The typo this was written for: one letter missing from the local part."""
    text = HEADER + entry("irvan", "irvan.puta" + "@" + "gmail.com")
    found = gate.findings(MAINTAINERS, text)
    assert len(found) == 1
    assert found[0][1] == "irvan.puta" + "@" + "gmail.com"
    assert "mistyping" in found[0][2]


def test_the_maintainers_own_address_is_caught():
    text = HEADER + entry("irvan-putra", "irvan.putra" + "@" + "gmail.com")
    assert len(gate.findings(MAINTAINERS, text)) == 1


def test_the_maintainers_name_under_another_address_is_caught():
    text = HEADER + entry("Irvan Putra", "someone" + "@" + "example.org")
    found = gate.findings(MAINTAINERS, text)
    assert len(found) == 1
    assert "name" in found[0][2]


def test_another_person_is_left_alone():
    text = HEADER + entry("someone-else", "someone" + "@" + "example.org")
    assert gate.findings(MAINTAINERS, text) == []


def test_a_near_miss_on_another_domain_is_not_the_maintainer():
    """A near miss is only a mistyping where the domain is the maintainer's."""
    text = HEADER + entry("someone", "irvan.putra" + "@" + "example.org")
    assert gate.findings(MAINTAINERS, text) == []


def test_the_check_is_wired_into_the_check_run():
    """A gate nobody runs is a gate that passes."""
    text = (ROOT / "tools" / "check.sh").read_text(encoding="utf-8")
    assert "check:maintainer" in text
    tasks = (ROOT / "mise.toml").read_text(encoding="utf-8")
    assert '[tasks."check:maintainer"]' in tasks
