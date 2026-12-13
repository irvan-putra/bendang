"""Tests for tools/mise_lock_check.py: every mise-action step passes --locked."""

import importlib.util
import sys

import pytest
from conftest import TOOLS, run_script

sys.path.insert(0, str(TOOLS))
spec = importlib.util.spec_from_file_location(
    "mise_lock_check", TOOLS / "mise_lock_check.py"
)
assert spec is not None and spec.loader is not None
mlc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mlc)

STEP = """      - name: {name}
        uses: jdx/mise-action@v3
        with:
          version: "2026.12.6"
{args}"""


def workflow(tmp_path, steps):
    """A workflow file with the given step bodies, at the indentation a job's steps use."""
    text = "name: Code checks\non:\n  push:\n    branches: [main]\njobs:\n  checks:\n    steps:\n"
    for body in steps:
        text += body + "\n"
    path = tmp_path / "checks.yml"
    path.write_text(text, encoding="utf-8")
    return path


def locked(name="Install the tools", args='          install_args: "--locked"'):
    return STEP.format(name=name, args=args)


def test_locked_step_passes(tmp_path, capsys):
    path = workflow(tmp_path, [locked()])
    assert mlc.main([str(path)]) == 0
    assert (
        "ok   1 mise steps in 1 workflow files pass --locked" in capsys.readouterr().out
    )


def test_tool_argument_with_the_flag_passes(tmp_path):
    path = workflow(tmp_path, [locked(args='          install_args: "--locked node"')])
    assert mlc.main([str(path)]) == 0


def test_single_quotes_are_read(tmp_path):
    path = workflow(tmp_path, [locked(args="          install_args: '--locked'")])
    assert mlc.main([str(path)]) == 0


def test_missing_install_args_fails(tmp_path, capsys):
    path = workflow(tmp_path, [locked(args="")])
    assert mlc.main([str(path)]) == 1
    out = capsys.readouterr().out
    assert "FAIL " in out and "step Install the tools has no install_args" in out


def test_flag_left_off_fails(tmp_path, capsys):
    path = workflow(tmp_path, [locked(args="          install_args: node")])
    assert mlc.main([str(path)]) == 1
    assert "passes install_args: node, without --locked" in capsys.readouterr().out


def test_one_bad_step_among_good_ones_fails(tmp_path, capsys):
    path = workflow(
        tmp_path,
        [
            locked(name="Install the pinned check tools"),
            locked(name="Install node", args="          install_args: node"),
        ],
    )
    assert mlc.main([str(path)]) == 1
    out = capsys.readouterr().out
    assert "step Install node" in out and "Install the pinned check tools" not in out


def test_unnamed_step_is_named_in_the_failure(tmp_path, capsys):
    path = workflow(
        tmp_path,
        ["      - uses: jdx/mise-action@v3\n        with:\n          version: '1'"],
    )
    assert mlc.main([str(path)]) == 1
    assert "the unnamed step has no install_args" in capsys.readouterr().out


def test_no_mise_step_fails_rather_than_passes(tmp_path, capsys):
    path = workflow(
        tmp_path,
        ["      - name: Check out\n        uses: actions/checkout@v6"],
    )
    assert mlc.main([str(path)]) == 1
    assert "the check would pass having looked at nothing" in capsys.readouterr().out


def test_unreadable_file_is_reported(tmp_path, capsys):
    assert mlc.main([str(tmp_path / "absent.yml")]) == 1
    assert "absent.yml" in capsys.readouterr().out


def test_nested_list_does_not_end_the_step(tmp_path):
    """A list inside the step keeps the step's own install_args, not the next item's."""
    text = (
        "jobs:\n  checks:\n    steps:\n"
        "      - name: Install\n"
        "        uses: jdx/mise-action@v3\n"
        "        with:\n"
        "          cache: true\n"
        "          paths:\n"
        "            - node_modules\n"
        '          install_args: "--locked"\n'
    )
    path = tmp_path / "nested.yml"
    path.write_text(text, encoding="utf-8")
    assert mlc.main([str(path)]) == 0


def test_runs_as_a_script_on_the_repo():
    """The real workflows: every mise step there passes the flag today."""
    with pytest.raises(SystemExit) as stop:
        run_script("mise_lock_check.py")
    assert stop.value.code == 0


def test_blocks_of_a_plain_file(tmp_path):
    """A file with no list items has no blocks, and no mise step to check."""
    path = tmp_path / "plain.yml"
    path.write_text("name: nothing\n", encoding="utf-8")
    assert mlc.blocks("name: nothing\n") == []
    assert mlc.main([str(path)]) == 1
