"""The recorder that writes a run's coverage point into coverage-history.json.

The script is small and the ways it can go wrong are not: a missing artifact, an
artifact with no point in it, a history file that does not exist yet, a history
that already carries this run, and an API that answers 500 or does not answer at
all. Every one of those is driven here, with urlopen replaced so nothing leaves
the machine, so the exit codes and the messages the workflow log shows are the
ones the recorder really prints.
"""

import base64
import io
import json
import runpy
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, cast

import pytest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "tools" / "record_coverage_point.py"
sys.path.insert(0, str(ROOT / "tools"))
import record_coverage_point as recorder  # noqa: E402

API = "https://api.github.com"
REPO = "irvan-putra/bendang"


class Reply:
    """A urlopen result: a body, read once."""

    def __init__(self, payload: object) -> None:
        self._body = json.dumps(payload).encode("utf-8")

    def __enter__(self) -> "Reply":
        return self

    def __exit__(self, *exc: object) -> bool:
        return False

    def read(self) -> bytes:
        return self._body


class Api:
    """urlopen's stand-in, answering in the order the recorder asks."""

    def __init__(self, *replies: object) -> None:
        self.replies = list(replies)
        self.requests: list[tuple[str, str, dict[str, Any] | None]] = []

    def __call__(
        self, request: urllib.request.Request, timeout: int | None = None
    ) -> Reply:
        data = request.data
        body = data if isinstance(data, bytes) else None
        self.requests.append(
            (request.get_method(), request.full_url, json.loads(body) if body else None)
        )
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return Reply(reply)


def http_error(code: int, body: object) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        API,
        code,
        "failed",
        cast(Any, {}),
        cast(Any, io.BytesIO(json.dumps(body).encode("utf-8"))),
    )


def a_jobs_reply(conclusion: str = "success") -> dict[str, object]:
    """The run's jobs, as the API lists them: the coverage report is the one asked about."""
    return {
        "jobs": [
            {"name": "checks", "conclusion": "failure"},
            {"name": "coverage-report", "conclusion": conclusion},
        ]
    }


def run(monkeypatch: pytest.MonkeyPatch, api: Api, argv: list[str]) -> int:
    monkeypatch.setenv("GITHUB_TOKEN", "token")
    monkeypatch.setenv("GITHUB_REPOSITORY", REPO)
    monkeypatch.setenv("GITHUB_API_URL", API)
    monkeypatch.setattr("urllib.request.urlopen", api)
    return recorder.main(argv)


def point_file(tmp_path: Path, points: list[dict[str, object]]) -> str:
    path = tmp_path / "point.json"
    path.write_text(json.dumps({"points": points}), encoding="utf-8")
    return str(path)


def a_point(run_id: int, run_at: str = "2026-12-27T00:00:00Z") -> dict[str, object]:
    return {"run_id": run_id, "run_at": run_at}


def test_no_token_or_repository_is_a_usage_error(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.delenv("GITHUB_REPOSITORY", raising=False)
    assert recorder.main(["--point", str(tmp_path / "point.json")]) == 2
    assert "GITHUB_TOKEN and GITHUB_REPOSITORY are required" in capsys.readouterr().err


def test_a_run_with_no_artifact_is_a_failure(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A green record step that recorded nothing proves nothing (2026-12-29, run 52367332730)."""
    api = Api()
    assert run(monkeypatch, api, ["--point", str(tmp_path / "absent.json")]) == 1
    assert "uploaded no point" in capsys.readouterr().err
    assert api.requests == []


def test_an_artifact_that_cannot_be_read_is_a_failure(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    directory = tmp_path / "point.json"
    directory.mkdir()
    assert run(monkeypatch, Api(), ["--point", str(directory)]) == 1
    assert "cannot read" in capsys.readouterr().err


def test_an_artifact_that_is_not_json_is_a_failure(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = tmp_path / "point.json"
    path.write_text("{not json", encoding="utf-8")
    assert run(monkeypatch, Api(), ["--point", str(path)]) == 1
    assert "cannot read" in capsys.readouterr().err


def test_an_artifact_carrying_no_point_is_a_failure(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert run(monkeypatch, Api(), ["--point", point_file(tmp_path, [])]) == 1
    assert "carries no point" in capsys.readouterr().err


def test_a_first_point_creates_the_history(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    api = Api(
        a_jobs_reply(),
        {"default_branch": "main"},
        http_error(404, {"message": "Not Found"}),
        {"sha": "x"},
    )
    argv = [
        "--point",
        point_file(tmp_path, [a_point(7, "2026-12-27T01:00:00Z")]),
        "--history",
        str(tmp_path / "coverage-history.json"),
    ]
    assert run(monkeypatch, api, argv) == 0
    assert "wrote 1 point(s) for run 7 into" in capsys.readouterr().out
    # The first question is the run's own jobs, then the repository's default branch.
    assert api.requests[0][1] == f"{API}/repos/{REPO}/actions/runs/7/jobs"
    assert api.requests[1] == ("GET", f"{API}/repos/{REPO}", None)
    method, url, body = api.requests[-1]
    assert body is not None
    assert method == "PUT"
    assert url.startswith(f"{API}/repos/{REPO}/contents/")
    assert "sha" not in body
    written = json.loads(base64.b64decode(body["content"]).decode("utf-8"))
    assert written["points"] == [a_point(7, "2026-12-27T01:00:00Z")]
    assert written["started"] == "2026-12-27"


def test_an_existing_history_is_extended_with_the_sha_it_carries(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    existing = {"started": "2026-12-26", "points": [a_point(1, "2026-12-26T00:00:00Z")]}
    api = Api(
        a_jobs_reply(),
        {
            "content": base64.b64encode(json.dumps(existing).encode("utf-8")).decode(
                "ascii"
            ),
            "sha": "abc123",
        },
        {"sha": "x"},
    )
    argv = [
        "--point",
        point_file(tmp_path, [a_point(2)]),
        "--history",
        str(tmp_path / "coverage-history.json"),
        "--branch",
        "main",
    ]
    assert run(monkeypatch, api, argv) == 0
    assert "wrote 1 point(s) for run 2 into" in capsys.readouterr().out
    assert api.requests[1][1].startswith(f"{API}/repos/{REPO}/contents/")
    assert api.requests[1][1].endswith("?ref=main")
    body = api.requests[-1][2]
    assert body is not None
    assert body["sha"] == "abc123"
    written = json.loads(base64.b64decode(body["content"]).decode("utf-8"))
    assert [p["run_id"] for p in written["points"]] == [1, 2]


def test_a_run_already_in_the_history_records_nothing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    existing = {"points": [a_point(9)]}
    api = Api(
        a_jobs_reply(),
        {
            "content": base64.b64encode(json.dumps(existing).encode("utf-8")).decode(
                "ascii"
            ),
            "sha": "abc123",
        },
    )
    argv = [
        "--point",
        point_file(tmp_path, [a_point(9)]),
        "--history",
        str(tmp_path / "coverage-history.json"),
        "--branch",
        "main",
    ]
    assert run(monkeypatch, api, argv) == 0
    assert "is already recorded" in capsys.readouterr().out
    # The jobs question, then the history read, and no PUT: nothing was written.
    assert len(api.requests) == 2
    assert all(method == "GET" for method, _, _ in api.requests)


def test_an_http_failure_stops_the_run_with_the_status_and_the_body(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    api = Api(
        a_jobs_reply(),
        {"default_branch": "main"},
        http_error(500, {"message": "boom"}),
    )
    argv = [
        "--point",
        point_file(tmp_path, [a_point(3)]),
        "--history",
        str(tmp_path / "coverage-history.json"),
    ]
    with pytest.raises(SystemExit) as stop:
        run(monkeypatch, api, argv)
    assert "failed: HTTP 500" in str(stop.value)
    assert "boom" in str(stop.value)


def test_an_unreachable_api_stops_the_run_with_the_reason(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    api = Api(urllib.error.URLError("no route to host"))
    argv = [
        "--point",
        point_file(tmp_path, [a_point(4)]),
        "--history",
        str(tmp_path / "coverage-history.json"),
        "--branch",
        "main",
    ]
    with pytest.raises(SystemExit) as stop:
        run(monkeypatch, api, argv)
    assert "failed: no route to host" in str(stop.value)


def test_the_script_runs_as_a_script(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("GITHUB_TOKEN", "token")
    monkeypatch.setenv("GITHUB_REPOSITORY", REPO)
    monkeypatch.setattr(
        sys,
        "argv",
        ["record_coverage_point.py", "--point", str(tmp_path / "absent.json")],
    )
    with pytest.raises(SystemExit) as stop:
        runpy.run_path(str(SCRIPT), run_name="__main__")
    # The point is absent, and that is a failure now (run 52367332730 recorded nothing and
    # concluded success), so what this test proves is that main()'s code reaches sys.exit.
    assert stop.value.code == 1
    assert "uploaded no point" in capsys.readouterr().err


def test_a_prettier_that_cannot_be_reached_keeps_the_plain_form(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The point must not be lost because the formatter could not be run.

    The record step is the last thing a coverage run does; if npm is missing or
    the network is down, the file is written in the plain form with a note in
    the log rather than the run failing after the tests already passed.
    """

    def no_prettier(*args: object, **kwargs: object) -> None:
        raise FileNotFoundError("npx")

    monkeypatch.setattr(recorder.subprocess, "run", no_prettier)
    text = '{"run": 4}\n'
    assert recorder.through_prettier(text) == text
    assert "prettier unavailable" in capsys.readouterr().err


def test_a_run_whose_coverage_report_failed_still_records_the_point(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A red coverage report measured something, so its figure belongs in the history.

    The gate fails on figures below 100. Refusing those runs left the history holding only green
    ones, and a history that cannot show a drop is the one thing the page exists to show. The
    warning stays so a reader of the log knows the run was red, and a run with no report job is
    still refused, because that is absence rather than colour.
    """
    api = Api(
        a_jobs_reply("failure"),
        {"default_branch": "main"},
        http_error(404, {"message": "Not Found"}),
        {"sha": "x"},
    )
    argv = [
        "--point",
        point_file(tmp_path, [a_point(52425542818, "2026-12-29T01:35:09Z")]),
        "--history",
        str(tmp_path / "coverage-history.json"),
    ]
    assert run(monkeypatch, api, argv) == 0
    assert "concluded failure in run 52425542818" in capsys.readouterr().err
    method, url, body = api.requests[-1]
    assert method == "PUT"
    assert body is not None
    written = json.loads(base64.b64decode(body["content"]).decode("utf-8"))
    assert written["points"] == [a_point(52425542818, "2026-12-29T01:35:09Z")]


def test_the_refusal_step_the_recorder_looks_for_is_the_one_the_workflow_has() -> None:
    """The recorder names a step, so the workflow has to keep that name.

    A renamed step would leave every red job read as the gate's colour, which is #122
    reopened without a sound. This is the one place the two are tied together.
    """
    workflow = (
        Path(__file__).resolve().parent.parent
        / ".github"
        / "workflows"
        / "code-checks.yml"
    ).read_text(encoding="utf-8")
    assert "- name: " + recorder.REFUSAL_STEP in workflow


def test_a_run_whose_slice_never_finished_records_nothing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A red job that never merged is not a measurement of the run (#122).

    The refusal step is what fails when a slice did not run, and then there is no merged
    report, so the Python half's point is a figure for part of the tree. Recording it is
    how the history came to hold a clean number from a run that measured a slice and a half.
    """
    api = Api(
        {
            "jobs": [
                {"name": "checks", "conclusion": "failure"},
                {
                    "name": "coverage-report",
                    "conclusion": "failure",
                    "steps": [
                        {"name": recorder.REFUSAL_STEP, "conclusion": "failure"},
                        {
                            "name": "Merge the coverage slices into one report, and run the gate over it",
                            "conclusion": "skipped",
                        },
                    ],
                },
            ]
        }
    )
    argv = [
        "--point",
        point_file(tmp_path, [a_point(52425542818, "2026-12-29T01:35:09Z")]),
        "--history",
        str(tmp_path / "coverage-history.json"),
    ]
    assert run(monkeypatch, api, argv) == 1
    err = capsys.readouterr().err
    assert "never merged a report" in err
    assert recorder.REFUSAL_STEP in err
    # Nothing was written: the job list was the only thing asked for.
    assert [request[0] for request in api.requests] == ["GET"]


def test_a_run_that_measured_and_is_red_still_records_the_point(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """The gate's colour is the gate's business; the refusal is not (#124).

    The same red conclusion, one step further down the job: every slice ran, the report
    merged, and the gate failed on figures below 100. That is a measurement and it belongs
    in the history, with the warning saying the run was red.
    """
    api = Api(
        {
            "jobs": [
                {"name": "checks", "conclusion": "success"},
                {
                    "name": "coverage-report",
                    "conclusion": "failure",
                    "steps": [
                        {"name": recorder.REFUSAL_STEP, "conclusion": "skipped"},
                        {
                            "name": "Merge the coverage slices into one report, and run the gate over it",
                            "conclusion": "failure",
                        },
                    ],
                },
            ]
        },
        {"default_branch": "main"},
        http_error(404, {"message": "Not Found"}),
        {"sha": "x"},
    )
    argv = [
        "--point",
        point_file(tmp_path, [a_point(52462544313, "2026-12-30T02:00:00Z")]),
        "--history",
        str(tmp_path / "coverage-history.json"),
    ]
    assert run(monkeypatch, api, argv) == 0
    assert "concluded failure in run 52462544313" in capsys.readouterr().err
    method, url, body = api.requests[-1]
    assert method == "PUT"


def test_a_run_with_no_coverage_report_job_records_nothing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A run the report never reached cannot say whether it measured everything."""
    api = Api({"jobs": [{"name": "checks", "conclusion": "success"}]})
    argv = [
        "--point",
        point_file(tmp_path, [a_point(8, "2026-12-27T01:00:00Z")]),
        "--history",
        str(tmp_path / "coverage-history.json"),
    ]
    assert run(monkeypatch, api, argv) == 1
    assert "has no coverage-report job" in capsys.readouterr().err


def test_a_point_with_no_job_name_is_taken_on_trust(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """A point recorded by something that names no job has no verdict to wait for.

    The check exists because the Python half and the JavaScript half are recorded by different
    jobs; a caller that names none is not making that claim, so there is nothing to look up and
    nothing to refuse.
    """
    assert recorder.measured_in_full(API, REPO, "token", 1, "") is True
    assert capsys.readouterr().err == ""


def test_a_point_that_names_no_run_is_refused(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """A job named against no run cannot be checked, so the point is not written."""
    assert recorder.measured_in_full(API, REPO, "token", "", "coverage-report") is False
    assert "the point names no run" in capsys.readouterr().err
