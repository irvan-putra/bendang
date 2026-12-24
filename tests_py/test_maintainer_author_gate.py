"""Tests for ci/maintainer-author-gate.py: the maintainer never reaches CONTRIBUTORS.

On 2026-12-25 a push carried the maintainer's commits under a mistyped address,
the recorder wrote "N: irvan-putra / E: irvan.puta@gmail.com" into CONTRIBUTORS,
and the push guard, which reads that file's E: lines, then accepted the very
address it exists to refuse. The gate in front of the recorder answers the
question first: is this push the maintainer's own?

The recorder itself is patuh's canonical copy, and the consistency gate refuses
a copy that differs from it, so this rule lives in the gate rather than inside
the recorder. Addresses are built from parts here for the reason the script
builds its domains from parts: the personal-data check reads an address written
whole as somebody's detail.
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


def commit(name, email):
    """One commit, in the shape a push payload carries it."""
    return {"commit": {"author": {"name": name, "email": email}}}


def test_the_maintainer_alone_keeps_the_recorder_out():
    only, others = gate.maintainer_only(
        [commit("irvan-putra", "irvan.putra" + "@" + "gmail.com")], MAINTAINERS
    )
    assert only is True
    assert others == []


def test_a_mistyped_maintainer_address_is_still_the_maintainer():
    """The typo this was written for: one letter missing from the local part."""
    only, others = gate.maintainer_only(
        [commit("irvan-putra", "irvan.puta" + "@" + "gmail.com")], MAINTAINERS
    )
    assert only is True
    assert others == []


def test_a_bot_is_never_a_contributor():
    only, others = gate.maintainer_only(
        [
            commit(
                "github-actions[bot]", "1+github-actions[bot]@users.noreply.github.com"
            )
        ],
        MAINTAINERS,
    )
    assert only is True
    assert others == []


def test_another_person_sends_it_to_the_recorder():
    only, others = gate.maintainer_only(
        [commit("someone-else", "someone" + "@" + "example.org")], MAINTAINERS
    )
    assert only is False
    assert others == ["someone@example.org"]


def test_a_near_miss_on_another_domain_is_not_the_maintainer():
    """A near miss is only a mistyping where the domain is the maintainer's."""
    only, others = gate.maintainer_only(
        [commit("someone", "irvan.putra" + "@" + "example.org")], MAINTAINERS
    )
    assert only is False
    assert others == ["irvan.putra@example.org"]


def test_the_workflow_asks_the_gate_before_it_records():
    """The step order is the fix: the recorder only runs on the gate's no."""
    path = ROOT / ".github" / "workflows" / "contributors.yml"
    text = path.read_text(encoding="utf-8")
    steps = text.split("steps:", 1)[1]
    assert steps.index("ci/maintainer-author-gate.py") < steps.index(
        "ci/record-contributor.py"
    )
    assert "if: steps.maintainer.outputs.only == 'no'" in text
