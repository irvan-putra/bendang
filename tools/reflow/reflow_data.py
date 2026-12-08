import sys


def chunk_string(lit, width=60):
    body = lit[1:-1]
    assert "\n" not in body
    import re as _re

    assert not _re.search(r'\\(?!")', body), "unsupported escape"
    import re

    tokens = re.findall(r"\S+\s*|\s+", body)  # word+trailing space, or space runs
    chunks, cur = [], ""
    for tok in tokens:
        if cur and len(cur) + len(tok) > width:
            chunks.append(cur)
            cur = ""
        while len(tok) > width:
            chunks.append(tok[:width])
            tok = tok[width:]
        cur += tok
    if cur:
        chunks.append(cur)
    return (" +\n  ").join(f'"{c}"' for c in chunks)


def scan(line, break_at=40, width=100):
    """Insert newlines after outside-string commas once a line is long; chunk long strings."""
    out_lines, cur, i, n = [], "", 0, len(line)
    in_str = None
    while i < n:
        c = line[i]
        if in_str:
            if c == in_str:
                # string ended; was it long?
                cur += c
                in_str = None
                i += 1
                continue
            cur += c
            i += 1
            continue
        if c in "\"'":
            # find string end
            j = i + 1
            while j < n and line[j] != c:
                j += 1
            lit = line[i : j + 1]
            if len(lit) - 2 > 68:
                chunked = chunk_string(lit)
                segs = chunked.split("\n")
                if len(cur) > 30:
                    import re as _re

                    _m = _re.search(
                        r"\b(return|throw|case|typeof|delete|yield|await|else|do)\s*$", cur.rstrip()
                    )
                    if _m:
                        _kw = _m.group(1)
                        cur = (
                            cur.rstrip()[: -_m.end() + _m.start(0) - len(_m.group(0))]
                            if False
                            else cur.rstrip()[: len(cur.rstrip()) - len(_m.group(0))]
                        )
                        out_lines.append(cur.rstrip())
                        cur = "  " + _kw + " "
                    else:
                        out_lines.append(cur.rstrip())
                        cur = "  "
                cur += segs[0]
                for s in segs[1:]:
                    out_lines.append(cur)
                    cur = s
            else:
                cur += lit
            in_str = None
            i = j + 1
            continue
        cur += c
        if c == "," and len(cur) >= break_at:
            out_lines.append(cur.rstrip())
            cur = "  "
        i += 1
    if cur.strip():
        out_lines.append(cur.rstrip())
    # enforce width: repeat for stragglers
    final = []
    for ln in out_lines:
        while len(ln) > width:
            # break at last outside-string comma before col 90
            ins, k = None, 0
            cut = -1
            for k, ch in enumerate(ln[:92]):
                if ins:
                    if ch == ins:
                        ins = None
                elif ch in "\"'":
                    ins = ch
                elif ch == ",":
                    cut = k
            if cut < 12:
                break  # give up; leave long
            final.append(ln[: cut + 1].rstrip())
            ln = "  " + ln[cut + 1 :]
        final.append(ln)
    return "\n".join(final)


def reflow_file(path):
    src = open(path).read().split("\n")
    out, changed = [], 0
    for ln in src:
        stripped = ln.lstrip()
        if len(ln) > 100 and stripped.startswith("const ") and not stripped.startswith("//"):
            out.append(scan(ln))
            changed += 1
        else:
            out.append(ln)
    open(path, "w").write("\n".join(out))
    return changed


if __name__ == "__main__":
    path = sys.argv[1]
    n = reflow_file(path)
    print(path, "rewrapped:", n)
    for i, ln in enumerate(open(path).read().split("\n"), 1):
        if len(ln) > 100:
            print("still long:", i, len(ln), ln[:60])
