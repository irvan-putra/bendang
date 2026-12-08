import re
import sys

sys.path.insert(0, "/tmp")
import reflow_data as R


def break_ops(line, minpos=30):
    # break after ?, ;, && or || outside strings when the line is long
    out, cur, i, ins = [], "", 0, None
    n = len(line)
    while i < n:
        c = line[i]
        if ins:
            cur += c
            if c == ins:
                ins = None
            i += 1
            continue
        if c in "\"'":
            ins = c
            cur += c
            i += 1
            continue
        two = line[i : i + 2]
        if c == "?" and len(cur) >= minpos and line[i + 1 : i + 2] == " ":
            cur += "?"
            out.append(cur.rstrip())
            cur = "  "
            i += 2
            continue
        if c == ";" and len(cur) >= minpos and line[i + 1 : i + 2] == " ":
            cur += ";"
            out.append(cur.rstrip())
            cur = "  "
            i += 2
            continue
        if (
            c == "+"
            and len(cur) >= minpos
            and line[i - 1 : i] == " "
            and line[i + 1 : i + 2] == " "
        ):
            cur += "+"
            out.append(cur.rstrip())
            cur = "  "
            i += 2
            continue
        if two in ("&&", "||") and len(cur) >= minpos:
            cur += two
            out.append(cur.rstrip())
            cur = "  "
            i += 2
            if line[i : i + 1] == " ":
                i += 1
            continue
        cur += c
        i += 1
    if cur.strip():
        out.append(cur.rstrip())
    return "\n".join(out)


def wrap_comment(line, width=96):
    words = line.split(" ")
    out, cur = [], words[0]
    for w in words[1:]:
        if len(cur) + 1 + len(w) > width:
            out.append(cur)
            cur = "// " + w
        else:
            cur += " " + w
    out.append(cur)
    return "\n".join(out)


def process(path):
    for _ in range(4):
        lines = open(path).read().split("\n")
        out, progress = [], False
        for ln in lines:
            st = ln.lstrip()
            if len(ln) <= 100:
                out.append(ln)
                continue
            if st.startswith("//"):
                out.append(wrap_comment(ln))
                progress = True
                continue
            if "`" in ln or "//" in ln or re.search(r"[=({,]\s*/[^/ ]", ln):
                out.append(ln)
                continue  # leave for manual
            new = R.scan(ln)
            if max(len(x) for x in new.split("\n")) > 100:
                new = "\n".join(break_ops(x) if len(x) > 100 else x for x in new.split("\n"))
            if new != ln:
                progress = True
            out.append(new)
        open(path, "w").write("\n".join(out))
        if not progress:
            break
    lines = open(path).read().split("\n")
    left = [(i + 1, len(line)) for i, line in enumerate(lines) if len(line) > 100]
    import re as _re

    asi = [
        (i + 1, line.rstrip()[-12:])
        for i, line in enumerate(lines)
        if _re.search(r"\b(return|throw|case|typeof|delete|yield|await)$", line.rstrip())
    ]
    return left + [("ASI", a, b) for a, b in asi]


if __name__ == "__main__":
    for p in sys.argv[1:]:
        left = process(p)
        print(p, "leftovers:", left if left else "none")
