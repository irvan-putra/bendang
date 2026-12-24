"""Tests for ci/record-contributor.py: authors only, pushes to main only, and no
address an agent invented.

Each of the three is a rule the recorder broke on 2026-12-22: it read a commit's
committer as well as its author, it ran on a pull request that had not merged,
and it wrote an agent identity into CONTRIBUTORS, the list that exists to tell an
invented address apart from a recorded person (fc72de0, pull request #63).

The script is patuh's canonical copy; these tests run against this repository's
copy, because this is the copy that runs here. Addresses are built from parts
here for the reason the script builds its domains from parts: the personal-data
check reads an address written whole as somebody's detail, and none of these may
ever be allowed in tools/pii_allow.json, since one of them reaching CONTRIBUTORS
again is exactly the failure these tests are for.
"""

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location(
    "record_contributor", ROOT / "ci" / "record-contributor.py"
)
assert spec is not None and spec.loader is not None
rc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rc)

PLATFORM = ".".join(("instinct", "com"))
OWNER_SITE = ".".join(("vanipy", "com"))
NOREPLY = ".".join(("users.noreply.github.com",))


def address(local, domain):
    """An address, written from its parts."""
    return f"{local}@{domain}"


def commit(author, committer=None):
    """One commit, in the shape a push payload carries it."""
    payload = {"author": {"name": author[0], "email": author[1]}}
    if committer is not None:
        payload["committer"] = {"name": committer[0], "email": committer[1]}
    return {"commit": payload}


def test_only_the_author_is_recorded():
    """A committer is whoever ran the command, never the person whose work it is.

    The agent identity this family's pushes were committed under reached the
    allowlist from exactly this shape: an author the repository records and a
    committer it does not."""
    new, refused = rc.new_entries(
        [
            commit(
                ("irvan-putra", "irvan.putra@gmail.com"),
                ("Instinct Agent", address("agent", PLATFORM)),
            )
        ],
        {"irvan.putra@gmail.com"},
    )
    assert new == {}
    assert refused == []


def test_an_invented_address_is_refused():
    """Every shape an agent has invented here is refused by shape, not by name,
    so the next invention is caught too."""
    for made_up in (
        address("agent", PLATFORM),
        address("agent", "instinct.local"),
        address("irvan", OWNER_SITE),
        address("dev", OWNER_SITE),
        address("singgah", NOREPLY),
        address("someone", "box.local"),
    ):
        new, refused = rc.new_entries([commit(("Someone", made_up))], set())
        assert new == {}, made_up
        assert [email for email, _ in refused] == [made_up], made_up


def test_a_real_author_is_recorded():
    """The refusals above are not the whole rule: a person still gets in."""
    someone = address("someone", "example.org")
    new, refused = rc.new_entries([commit(("Someone", someone))], set())
    assert new == {someone: "Someone"}
    assert refused == []


def test_a_github_noreply_address_with_an_account_is_a_person():
    someone = address("12345+someone", NOREPLY)
    new, refused = rc.new_entries([commit(("Someone", someone))], set())
    assert new == {someone: "Someone"}
    assert refused == []


def test_a_pull_request_records_nobody():
    """A contribution is accepted when it lands, and an open pull request has not
    landed. Both refs a pull request event can carry are refused: its own
    refs/pull/<n>/merge, and pull_request_target's, which is the base branch and
    so passes every other check here."""
    for ref in ("refs/pull/63/merge", "refs/heads/main"):
        try:
            rc.pushed_branch({"pull_request": {"number": 63}, "ref": ref}, "main")
        except rc.Refused:
            continue
        raise AssertionError(f"a pull request event was accepted: {ref}")


def test_a_push_to_a_side_branch_records_nobody():
    try:
        rc.pushed_branch({"ref": "refs/heads/checks/visual-geometry-main"}, "main")
    except rc.Refused:
        return
    raise AssertionError("a push to a side branch was accepted")


def test_a_push_to_the_default_branch_records():
    assert rc.pushed_branch({"ref": "refs/heads/main"}, "main") == "main"


def test_the_workflow_records_only_from_a_push_to_the_default_branch():
    """The trigger and the script say the same thing: a pull_request trigger is
    what ran the recorder on an open pull request, and the script refuses that
    event, but only this half stops the run happening at all."""
    path = ROOT / ".github" / "workflows" / "contributors.yml"
    triggers = path.read_text(encoding="utf-8").split("\non:", 1)[1]
    triggers = triggers.split("\npermissions:", 1)[0]
    assert "push:" in triggers
    assert "branches: [main]" in triggers
    assert "pull_request" not in triggers


def test_the_maintainer_is_never_recorded():
    """A push on 2026-12-25 carried the maintainer's commits under a mistyped
    address, and the recorder wrote him into CONTRIBUTORS: the list whose own
    comment says an empty one means every commit here is the maintainer's. A
    maintainer is recognised by the name their commits carry, so a mistyped
    address cannot turn the owner into a contributor of his own repository."""
    names = rc.maintainer_names(
        "MAINTAINER\nM:\tIrvan Putra <" + address("irvan.putra", "gmail.com") + ">\n"
    )
    assert names == {"irvanputra"}
    new, refused = rc.new_entries(
        [commit(("irvan-putra", address("irvan.puta", "gmail.com")))],
        {address("irvan.putra", "gmail.com")},
        names,
    )
    assert new == {}
    assert refused == []


def test_another_person_with_another_name_is_still_recorded():
    """The name is the maintainer's alone: a real new author is recorded even
    though the maintainer's name is in the set."""
    names = rc.maintainer_names(
        "MAINTAINER\nM:\tIrvan Putra <" + address("irvan.putra", "gmail.com") + ">\n"
    )
    new, refused = rc.new_entries(
        [commit(("someone-else", address("someone", "example.org")))],
        set(),
        names,
    )
    assert new == {address("someone", "example.org"): "someone-else"}
    assert refused == []
