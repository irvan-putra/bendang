"""The one-off reflow tools: unit tests on their functions plus a run of each as a script."""

import pytest
from conftest import load_tool, run_script


def load(name):
    return load_tool(f"reflow/{name}.py")


@pytest.fixture
def data():
    return load("reflow_data")


def test_chunk_string_wraps_on_words_and_splits_long_words(data):
    lit = '"' + "word " * 30 + "x" * 130 + '"'
    out = data.chunk_string(lit)
    parts = out.split(" +\n  ")
    assert all(p.startswith('"') and p.endswith('"') for p in parts)
    assert "".join(p[1:-1] for p in parts) == lit[1:-1]
    assert max(len(p) for p in parts) <= 62


def test_chunk_string_rejects_escapes_and_newlines(data):
    with pytest.raises(AssertionError):
        data.chunk_string('"a\\nb"')
    with pytest.raises(AssertionError):
        data.chunk_string('"a\nb"')
    assert data.chunk_string('"a \\"b\\" c"') == '"a \\"b\\" c"'


def test_scan_chunks_long_strings_and_breaks_commas(data):
    long = '"' + "lorem ipsum " * 8 + '"'
    # long string after a return keyword, a long prefix, and after no keyword
    kw = data.scan("x" * 31 + " return " + long + ";")
    assert "\n  return " in kw
    plain = data.scan("y" * 35 + " = " + long)
    assert plain.split("\n")[1].startswith("  ")
    short_prefix = data.scan("a = " + long)
    assert " +\n" in short_prefix
    commas = data.scan("f(" + ", ".join(["'ab'"] * 40) + ")")
    assert all(len(ln) <= 100 for ln in commas.split("\n"))
    stuck = data.scan("g(" + "z" * 120 + ")")
    assert len(stuck) == 123


def test_reflow_file_only_touches_long_const_lines(data, tmp_path):
    f = tmp_path / "a.js"
    f.write_text(
        "const a = 1;\n// " + "c" * 120 + "\nconst b = [" + ", ".join(["'q'"] * 60) + "];\n"
    )
    assert data.reflow_file(str(f)) == 1
    assert f.read_text().startswith("const a = 1;\n// ccc")


def test_reflow_data_script(tmp_path):
    f = tmp_path / "b.js"
    f.write_text("const b = [" + ", ".join(["'q'"] * 60) + "];\nconst c = " + "z" * 120 + ";\n")
    out = run_script("reflow/reflow_data.py", [f])
    assert "rewrapped: 2" in out and "still long: 9 " in out


def test_break_ops_breaks_after_operators_outside_strings():
    code = load("reflow_code")
    pad = "p" * 31
    line = f'{pad} a ? b : c; d(); e + f && g||"s && t ? u" || h'
    out = code.break_ops(line)
    assert out.split("\n")[0].endswith("?") or "?" in out.split("\n")[0]
    assert '"s && t ? u"' in out
    assert code.break_ops("short; line") == "short; line"
    plain_plus = code.break_ops(pad + " x + y")
    assert plain_plus.endswith("+\n  y") or "+\n" in plain_plus


def test_wrap_comment_folds_at_width():
    code = load("reflow_code")
    out = code.wrap_comment("// " + "word " * 40)
    assert all(len(ln) <= 96 for ln in out.split("\n"))
    assert all(ln.startswith("// ") for ln in out.split("\n"))


def test_process_reflows_files_and_reports_leftovers(tmp_path):
    f = tmp_path / "c.js"
    long_call = "const v = [" + ", ".join(["'item'"] * 40) + "];"
    ops = "const w = " + " + ".join(["alpha"] * 30) + ";"
    f.write_text(
        "\n".join(
            [
                "short;",
                "// " + "words " * 30,
                "const t = `" + "x" * 110 + "`;",
                long_call,
                "const u = " + " && ".join(["beta"] * 30) + ";",
                ops,
                "const z = " + "q" * 120 + ";",
                "function f() { return",
                "  1; }",
            ]
        )
    )
    out = run_script("reflow/reflow_code.py", [f])
    assert "leftovers:" in out and "ASI" in out
    text = f.read_text()
    assert max(len(x) for x in text.split("\n") if "`" not in x and "qqqq" not in x) <= 100


def test_process_with_nothing_to_do(tmp_path):
    f = tmp_path / "d.js"
    f.write_text("a;\nb;\n")
    assert "leftovers: none" in run_script("reflow/reflow_code.py", [f])


def test_reflow_data_edge_cases(data):
    assert data.chunk_string('""') == ""
    assert data.scan("a" * 45 + ",") == "a" * 45 + ","
    wide = data.scan("f(" + "aaaa, " * 30 + ")", break_at=1000)
    assert len(wide.split("\n")) > 1 and all(len(x) <= 100 for x in wide.split("\n"))
    no_comma_left = data.scan("(" + "b" * 50 + ", " + "c" * 100 + ")", break_at=1000)
    assert "c" * 100 in no_comma_left


def test_break_ops_each_operator():
    code = load("reflow_code")
    pad = "p" * 31
    assert code.break_ops(pad + "; next") == pad + ";\n  next"
    assert code.break_ops(pad + " a &&") == pad + " a &&"
    assert code.break_ops(pad + " a &&b") == pad + " a &&\n  b"
    assert code.break_ops(pad + " a ? b") == pad + " a ?\n  b"
    assert code.break_ops(pad + " a + b") == pad + " a +\n  b"
    assert code.break_ops(pad + ' "x ; y"') == pad + ' "x ; y"'


def test_process_gives_up_after_four_passes(tmp_path):
    f = tmp_path / "e.js"
    f.write_text("// " + "x" * 120 + "\n")
    assert "leftovers:" in run_script("reflow/reflow_code.py", [f])


def test_scan_straggler_split_ignores_commas_in_strings(data):
    out = data.scan("f('x, y', \"p, q\", " + "aaaa, " * 30 + ")", break_at=1000)
    assert out.split("\n")[0].startswith("f('x, y', \"p, q\",")
    assert all(len(x) <= 100 for x in out.split("\n"))
