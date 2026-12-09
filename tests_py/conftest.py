"""Helpers for the Python tool tests: run a tool script as __main__ with its own argv and folder."""

import importlib.util
import io
import json
import os
import runpy
import sys
from contextlib import redirect_stdout
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent / "tools"


def run_script(name, argv=(), cwd=None, stdin=None):
    """Run tools/<name> as a script; return what it printed. cwd defaults to the current folder."""
    old_argv, old_cwd, old_path = sys.argv, os.getcwd(), list(sys.path)
    out = io.StringIO()
    try:
        sys.argv = [str(TOOLS / name), *map(str, argv)]
        if cwd is not None:
            os.chdir(cwd)
        sys.path.insert(0, str(Path(TOOLS / name).parent))
        with redirect_stdout(out):
            runpy.run_path(str(TOOLS / name), run_name="__main__")
    finally:
        sys.argv, sys.path[:] = old_argv, old_path
        os.chdir(old_cwd)
    return out.getvalue()


class FakeServer:
    """Stands in for the static HTTP server so tests never bind a port."""

    def __init__(self, addr, handler):
        self.addr = addr

    def serve_forever(self):
        pass


class FakeWebSocket:
    """Answers Chrome DevTools calls through handler(method, params) -> result dict."""

    def __init__(self, handler):
        self.handler = handler
        self.queue = []
        self.closed = False

    def send(self, text):
        msg = json.loads(text)
        self.queue.append(json.dumps({"method": "Noise.event", "params": {}}))
        result = self.handler(msg["method"], msg["params"])
        self.queue.append(json.dumps({"id": msg["id"], "result": result}))

    def recv(self):
        return self.queue.pop(0)

    def close(self):
        self.closed = True


class FakeProcess:
    def kill(self):
        pass


def install_fake_chrome(monkeypatch, handler, tabs=None):
    """Replace Chrome, its debugging port, the websocket, the sleeps and the server."""
    import http.server

    import websocket

    tabs = (
        tabs
        if tabs is not None
        else [{"type": "page", "webSocketDebuggerUrl": "ws://fake"}]
    )
    monkeypatch.setattr("shutil.which", lambda name: "/usr/bin/chromium")
    monkeypatch.setattr("subprocess.Popen", lambda *a, **k: FakeProcess())
    monkeypatch.setattr(
        "urllib.request.urlopen", lambda url: io.BytesIO(json.dumps(tabs).encode())
    )
    monkeypatch.setattr(
        websocket, "create_connection", lambda url, timeout: FakeWebSocket(handler)
    )
    monkeypatch.setattr("time.sleep", lambda s: None)
    monkeypatch.setattr(http.server, "ThreadingHTTPServer", FakeServer)
    if "balance_sim" in sys.modules:  # already imported, so it holds the real class
        monkeypatch.setattr(
            sys.modules["balance_sim"], "ThreadingHTTPServer", FakeServer
        )


def load_tool(relpath):
    """Import tools/<relpath> as a module (cached under its file name) and return it."""
    path = TOOLS / relpath
    name = path.stem
    if name in sys.modules:
        return sys.modules[name]
    if str(path.parent) not in sys.path:
        sys.path.insert(0, str(path.parent))
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module
