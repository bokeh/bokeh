#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc. and contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.error import URLError
from urllib.parse import parse_qs, urlparse
from urllib.request import urlopen

import pytest

from bokeh.util.token import get_token_payload

playwright = pytest.importorskip("playwright.sync_api")


pytestmark = pytest.mark.skipif(
    os.environ.get("BOKEH_SERVER_E2E") != "1",
    reason="requires the nightly Bokeh server E2E job or an explicit local run",
)

HERE = Path(__file__).parent
REPO_ROOT = HERE.parents[2]
APP_ROOT = REPO_ROOT / "examples" / "server" / "api" / "asgi"
ARTIFACT_ROOT = REPO_ROOT / "work" / "server-e2e"
SERVER = os.environ.get("BOKEH_SERVER_E2E_RUNNER", "uvicorn")


@dataclass(frozen=True)
class FourierHost:
    target: str
    heading: str


FOURIER_HOSTS = [
    FourierHost("framework_free:application", "framework-free ASGI"),
    FourierHost("fastapi_embed:app", "FastAPI"),
    FourierHost("starlette_embed:app", "Starlette"),
    FourierHost("django_embed:application", "Django"),
]


def _unused_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _wait_for_http(url: str, process: subprocess.Popen[bytes]) -> None:
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"Process exited with status {process.returncode} while waiting for {url}")
        try:
            with urlopen(url, timeout=1) as response:
                if response.status < 500:
                    return
        except (OSError, URLError):
            pass
        time.sleep(0.2)
    raise TimeoutError(f"Timed out waiting for {url}")


def _stop_process(process: subprocess.Popen[bytes]) -> None:
    process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=10)


@contextmanager
def _running_app(target: str) -> Iterator[str]:
    port = _unused_port()
    url = f"http://127.0.0.1:{port}/"
    artifact_dir = ARTIFACT_ROOT / SERVER / target.split(":", maxsplit=1)[0].replace(".", "-")
    artifact_dir.mkdir(parents=True, exist_ok=True)
    if SERVER == "uvicorn":
        command = [
            sys.executable, "-m", "uvicorn", target,
            "--app-dir", str(APP_ROOT),
            "--host", "127.0.0.1",
            "--port", str(port),
            "--ws-max-size", str(20 * 1024 * 1024),
        ]
    elif SERVER == "hypercorn":
        command = [
            sys.executable, "-m", "hypercorn", target,
            "--bind", f"127.0.0.1:{port}",
        ]
    else:
        raise ValueError(f"Unsupported ASGI server {SERVER!r}")

    with (artifact_dir / "server.log").open("wb") as log:
        process = subprocess.Popen(command, cwd=APP_ROOT, stdout=log, stderr=subprocess.STDOUT)
        try:
            _wait_for_http(url, process)
            yield url
        finally:
            _stop_process(process)


@pytest.fixture(scope="module")
def browser() -> Iterator[Any]:
    with playwright.sync_playwright() as manager:
        browser = manager.chromium.launch()
        try:
            yield browser
        finally:
            browser.close()


def _page_errors(page: Any) -> list[str]:
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    return errors


def _wait_for_document(target: Any) -> None:
    target.wait_for_function(
        "() => globalThis.Bokeh != null && Bokeh.documents.length === 1",
        timeout=30_000,
    )


def _set_fourier_terms(target: Any, terms: int) -> None:
    target.evaluate(
        "terms => { Bokeh.documents[0].get_model_by_name('terms').value = terms }",
        terms,
    )
    target.wait_for_function(
        "terms => Bokeh.documents[0].get_model_by_name('spectrum-source').data.harmonic.length === terms",
        arg=terms,
        timeout=10_000,
    )


def _wait_for_bokeh_frame(page: Any) -> Any:
    iframe = page.locator('iframe[src*="/bkapp/"]')
    iframe.wait_for(timeout=30_000)
    handle = iframe.element_handle()
    assert handle is not None
    frame = handle.content_frame()
    assert frame is not None
    _wait_for_document(frame)
    return frame


@pytest.mark.parametrize("host", FOURIER_HOSTS, ids=lambda host: host.heading)
def test_fourier_hosts_run_with_live_python_callbacks(browser: Any, host: FourierHost) -> None:
    with _running_app(host.target) as url:
        page = browser.new_page()
        errors = _page_errors(page)
        try:
            response = page.goto(url, wait_until="domcontentloaded")
            assert response is not None
            assert response.ok
            assert host.heading in page.locator("h1").inner_text()
            _wait_for_document(page)
            _set_fourier_terms(page, 3)
            assert errors == []
        finally:
            page.close()


def test_graph_updates_stream_and_replace_topology(browser: Any) -> None:
    with _running_app("graph_updates:application") as url:
        page = browser.new_page()
        errors = _page_errors(page)
        try:
            response = page.goto(url, wait_until="domcontentloaded")
            assert response is not None and response.ok
            _wait_for_document(page)

            for nodes in ("ABCDEFG", "ABC"):
                page.evaluate(
                    "count => { Bokeh.documents[0].get_model_by_name('graph-count').value = count }",
                    len(nodes),
                )
                page.wait_for_function("""nodes => {
                    const source = Bokeh.documents[0].get_model_by_name("graph-source")
                    return source.node_ids.join("") === nodes
                        && source.edge_starts.join("") === nodes.slice(0, -1)
                        && source.edge_ends.join("") === nodes.slice(1)
                }""", arg=nodes, timeout=10_000)

            assert errors == []
        finally:
            page.close()


@pytest.mark.parametrize("interrupt_replacement", [False, True])
def test_asgi_reconstructs_after_process_restart(
    browser: Any, tmp_path: Path, interrupt_replacement: bool,
) -> None:
    application = tmp_path / "reconstruction_app.py"
    application.write_text('''import os
import time
from pathlib import Path
import numpy as np
from bokeh.document import Document
from bokeh.embed import embed
from bokeh.models import ColumnDataSource, Div, Slider
from bokeh.plotting import figure
from bokeh.server.asgi import BokehASGI

marker = Path(os.environ["RECONSTRUCTION_MARKER"])

def modify(doc: Document) -> None:
    if doc.session_context and doc.session_context.reconstructing:
        embed(Div(text="Unrelated standalone preview"))
    slider = Slider(name="state", start=0, end=100, value=10)
    status = Div(name="status", text=f"pid={os.getpid()};value=10;reconstructing=False")
    def changed(attr: str, old: int, new: int) -> None:
        reconstructing = bool(doc.session_context and doc.session_context.reconstructing)
        if reconstructing and os.environ.get("BLOCK_RECONSTRUCTION") == "1":
            marker.touch()
            time.sleep(30)
        status.text = f"pid={os.getpid()};value={new};reconstructing={reconstructing}"
    slider.on_change("value", changed)
    source = ColumnDataSource(name="points", data=dict(x=[1, 2, 3], y=np.array([1., 7., 4.])))
    plot = figure()
    plot.line("x", "y", source=source)
    plot.scatter("x", "y", source=source)
    doc.add_root(plot)
    doc.add_root(slider)
    doc.add_root(status)

application = BokehASGI(modify, client_session_reconstruction=True)
''')
    port = _unused_port()
    url = f"http://127.0.0.1:{port}/"
    marker = tmp_path / "reconstruction-started"
    processes: list[subprocess.Popen[bytes]] = []

    def start(*, block: bool = False) -> subprocess.Popen[bytes]:
        log = (tmp_path / f"server-{len(processes)}.log").open("wb")
        env = {**os.environ, "BOKEH_DEV": "true", "RECONSTRUCTION_MARKER": str(marker)}
        if block:
            env["BLOCK_RECONSTRUCTION"] = "1"
        process = subprocess.Popen([
            sys.executable, "-m", "uvicorn", "reconstruction_app:application",
            "--app-dir", str(tmp_path), "--host", "127.0.0.1", "--port", str(port),
        ], cwd=tmp_path, env=env, stdout=log, stderr=subprocess.STDOUT)
        log.close()
        processes.append(process)
        _wait_for_http(url, process)
        return process

    page = browser.new_page()
    errors = _page_errors(page)
    try:
        first = start()
        response = page.goto(url, wait_until="domcontentloaded")
        assert response is not None and response.ok
        _wait_for_document(page)
        origin = page.evaluate("performance.timeOrigin")
        page.evaluate("Bokeh.documents[0].get_model_by_name('state').value = 42")
        page.wait_for_function("() => Bokeh.documents[0].get_model_by_name('status').text.includes('value=42;reconstructing=False')")
        old_id = page.evaluate("Bokeh.documents[0].get_model_by_name('state').id")
        # In-place writes leave the only copy of this change in the browser.
        page.evaluate("Bokeh.documents[0].get_model_by_name('points').data.y[1] = 8")
        _stop_process(first)
        page.wait_for_function("id => Bokeh.index[id]?.el.inert", arg=old_id)
        page.evaluate("Bokeh.documents[0].get_model_by_name('points').data.y[1] = 9")
        page.evaluate("Bokeh.documents[0].get_model_by_name('state').value = 44")

        if interrupt_replacement:
            interrupted = start(block=True)
            deadline = time.monotonic() + 30
            while not marker.exists() and time.monotonic() < deadline:
                time.sleep(0.05)
            assert marker.exists()
            _stop_process(interrupted)

        final = start()
        page.wait_for_function("() => Bokeh.documents[0].get_model_by_name('status').text.includes('value=42;reconstructing=True')", timeout=30_000)
        assert page.evaluate("performance.timeOrigin") == origin
        new_id = page.evaluate("Bokeh.documents[0].get_model_by_name('state').id")
        assert new_id != old_id
        page.wait_for_function("id => Bokeh.index[id]?.el.inert === false", arg=new_id)
        assert page.evaluate("Bokeh.documents[0].get_model_by_name('state').value") == 42
        assert page.evaluate("Bokeh.documents[0].get_model_by_name('points').data.y[1]") == 8
        page.evaluate("Bokeh.documents[0].get_model_by_name('state').value = 43")
        page.wait_for_function("() => Bokeh.documents[0].get_model_by_name('status').text.includes('value=43;reconstructing=False')")
        assert final.pid != first.pid
        assert errors == []
    finally:
        page.close()
        for process in processes:
            if process.poll() is None:
                _stop_process(process)


def test_asgi_remounts_after_embed_token_expires(browser: Any, tmp_path: Path) -> None:
    (tmp_path / "expiring_app.py").write_text('''from bokeh.models import Div
from bokeh.server.asgi import BokehASGI

def modify(doc):
    doc.add_root(Div(name="ready", text="Restored page loaded"))

application = BokehASGI(modify, client_session_reconstruction=True, session_token_expiration=2)
''')
    port = _unused_port()
    url = f"http://127.0.0.1:{port}/"
    with (tmp_path / "server.log").open("wb") as log:
        process = subprocess.Popen([
            sys.executable, "-m", "uvicorn", "expiring_app:application",
            "--app-dir", str(tmp_path), "--host", "127.0.0.1", "--port", str(port),
        ], cwd=tmp_path, env={**os.environ, "BOKEH_DEV": "true"}, stdout=log, stderr=subprocess.STDOUT)
        page = browser.new_page()
        errors = _page_errors(page)
        try:
            _wait_for_http(url, process)
            response = page.goto(url, wait_until="domcontentloaded")
            assert response is not None and response.ok
            _wait_for_document(page)
            expired_token = page.evaluate("""() => {
                const script = document.querySelector('script[type="application/vnd.bokeh.embed+json"]')
                return JSON.parse(script.textContent).source.token
            }""")
            expiry = get_token_payload(expired_token)["session_expiry"]
            page.evaluate("""async () => {
                await document.querySelector('[data-bokeh-document-target]').bokehMount.dispose()
            }""")
            while time.time() <= expiry:
                time.sleep(0.05)
            with page.expect_response(lambda result: result.url.endswith("/embed.json")) as info:
                state = page.evaluate("""async () => {
                    const script = [...document.scripts].find((script) => script.textContent.includes('mount_embed_declaration'))
                    return (await Bokeh.mount_embed_declaration(script)).state
                }""")
            assert state == "ready"
            renewed = info.value.json()["token"]
            assert get_token_payload(renewed)["session_expiry"] > expiry
            _wait_for_document(page)
            page.get_by_text("Restored page loaded", exact=True).wait_for(timeout=5_000)
            assert errors == []
        finally:
            page.close()
            _stop_process(process)


def test_asgi_reconnects_after_authenticated_tab_sleeps_past_token_expiry(
    browser: Any, tmp_path: Path,
) -> None:
    (tmp_path / "owned_app.py").write_text('''import os
from bokeh.models import Div, Slider
from bokeh.server.asgi import BokehASGI
from bokeh.server.auth import AuthPolicy

def modify(doc):
    slider = Slider(name="state", start=0, end=100, value=10)
    status = Div(name="status", text=f"pid={os.getpid()};value=10;reconstructing=False")
    def changed(attr, old, new):
        reconstructing = bool(doc.session_context and doc.session_context.reconstructing)
        status.text = f"pid={os.getpid()};value={new};reconstructing={reconstructing}"
    slider.on_change("value", changed)
    doc.add_root(slider)
    doc.add_root(status)

policy = AuthPolicy(lambda request: request.cookies.get("owner").value if "owner" in request.cookies else None)
application = BokehASGI(modify, auth_policy=policy, client_session_reconstruction=True,
                        sign_sessions=True, secret_key=b"shared-reconstruction-secret",
                        session_token_expiration=2)
''')
    port = _unused_port()
    url = f"http://127.0.0.1:{port}/"
    processes: list[subprocess.Popen[bytes]] = []

    def start() -> subprocess.Popen[bytes]:
        log = (tmp_path / f"owned-{len(processes)}.log").open("wb")
        process = subprocess.Popen([
            sys.executable, "-m", "uvicorn", "owned_app:application",
            "--app-dir", str(tmp_path), "--host", "127.0.0.1", "--port", str(port),
        ], cwd=tmp_path, env={**os.environ, "BOKEH_DEV": "true"}, stdout=log, stderr=subprocess.STDOUT)
        log.close()
        processes.append(process)
        _wait_for_http(f"{url}static/js/bokeh.js", process)
        return process

    context = browser.new_context()
    context.add_cookies([{"name": "owner", "value": "alice", "url": url}])
    page = context.new_page()
    errors = _page_errors(page)
    try:
        first = start()
        response = page.goto(url, wait_until="domcontentloaded")
        assert response is not None and response.ok
        _wait_for_document(page)
        page.evaluate("Bokeh.documents[0].get_model_by_name('state').value = 42")
        page.wait_for_function("() => Bokeh.documents[0].get_model_by_name('status').text.includes('value=42;reconstructing=False')")
        original_token = page.evaluate("""() => {
            const script = document.querySelector('script[type="application/vnd.bokeh.embed+json"]')
            return JSON.parse(script.textContent).source.token
        }""")
        expiry = get_token_payload(original_token)["session_expiry"]
        _stop_process(first)
        while time.time() <= expiry + 1:
            time.sleep(0.05)
        with page.expect_response(lambda result: result.url.endswith("/renew.json") and result.status == 200, timeout=40_000):
            second = start()
        page.wait_for_function("() => Bokeh.documents[0].get_model_by_name('status').text.includes('value=42;reconstructing=True')", timeout=30_000)
        new_id = page.evaluate("Bokeh.documents[0].get_model_by_name('state').id")
        assert f"pid={second.pid};" in page.evaluate("Bokeh.documents[0].get_model_by_name('status').text")
        page.wait_for_function("id => Bokeh.index[id]?.el.inert === false", arg=new_id)
        page.evaluate("Bokeh.documents[0].get_model_by_name('state').value = 43")
        page.wait_for_function("() => Bokeh.documents[0].get_model_by_name('status').text.includes('value=43;reconstructing=False')")
        other = browser.new_context()
        try:
            other.add_cookies([{"name": "owner", "value": "bob", "url": url}])
            forbidden = other.request.post(f"{url}renew.json", headers={"Bokeh-Token": original_token})
            assert forbidden.status == 403
        finally:
            other.close()
        assert errors == []
    finally:
        context.close()
        for process in processes:
            if process.poll() is None:
                _stop_process(process)


@pytest.mark.parametrize("initially_empty", [False, True])
def test_tornado_full_page_tracks_document_lifecycle(browser: Any, tmp_path: Path, initially_empty: bool) -> None:
    application = tmp_path / "full_page.py"
    application.write_text('''from bokeh.document.events import TitleChangedEvent
from bokeh.io import curdoc
from bokeh.models import Button, Div

document = curdoc()
document.title = "Initial title"


def replace_roots():
    document.clear()
    document.title = "Replacement title"
    document.add_root(Div(name="replacement", text="Replacement root"))


def document_changed(event):
    if isinstance(event, TitleChangedEvent) and event.title == "replace":
        replace_roots()


document.on_change(document_changed)
if not __INITIALLY_EMPTY__:
    button = Button(name="initial", label="Replace roots")
    button.on_click(replace_roots)
    document.add_root(button)
    document.template = '{% block contents %}<section id="named-placement">{{ embed(roots.initial) }}</section>{% endblock %}'
'''.replace("__INITIALLY_EMPTY__", repr(initially_empty)))
    port = _unused_port()
    url = f"http://127.0.0.1:{port}/full_page"
    command = [
        sys.executable, "-m", "bokeh", "serve", str(application),
        "--address", "127.0.0.1", "--port", str(port),
        "--allow-websocket-origin", f"127.0.0.1:{port}",
    ]
    with (tmp_path / "server.log").open("wb") as log:
        process = subprocess.Popen(command, cwd=REPO_ROOT, stdout=log, stderr=subprocess.STDOUT)
        stopped = False
        page = browser.new_page()
        errors = _page_errors(page)
        try:
            _wait_for_http(url, process)
            response = page.goto(url, wait_until="domcontentloaded")
            assert response is not None and response.ok
            page.wait_for_function(
                "() => document.querySelector('[data-bokeh-document-target]')?.bokehMount?.state === 'ready'",
                timeout=15_000,
            )
            assert page.title() == "Initial title"
            assert page.evaluate("Bokeh.documents[0].roots().length") == (0 if initially_empty else 1)
            assert page.evaluate("""() => {
                const document = Bokeh.documents[0]
                return document.views_manager.get(document.config.notifications) != null
            }""")
            page.evaluate("""() => Bokeh.documents[0].config.notifications.push.emit({
                type: 'success', text: 'Notifications are mounted', timeout: Infinity,
            })""")
            page.get_by_text("Notifications are mounted", exact=True).wait_for(timeout=5_000)
            if initially_empty:
                page.evaluate("Bokeh.documents[0].set_title('replace')")
            else:
                button = page.locator("#named-placement").get_by_role("button", name="Replace roots")
                button.wait_for(state="visible", timeout=5_000)
                button.click()
            page.get_by_text("Replacement root", exact=True).wait_for(timeout=10_000)
            playwright.expect(page).to_have_title("Replacement title", timeout=5_000)
            assert page.evaluate("Bokeh.documents[0].roots().map((root) => root.name)") == ["replacement"]
            assert errors == []
            _stop_process(process)
            stopped = True
            page.get_by_text("Client connection was lost.", exact=False).wait_for(timeout=10_000)
        finally:
            page.close()
            if not stopped:
                _stop_process(process)


def test_fastapi_shared_data_streams_to_independent_sessions(browser: Any) -> None:
    with _running_app("fastapi_shared_data:app") as url:
        pages = [browser.new_page(), browser.new_page()]
        errors = [_page_errors(page) for page in pages]
        try:
            initial: list[str] = []
            for page in pages:
                response = page.goto(url, wait_until="domcontentloaded")
                assert response is not None
                assert response.ok
                _wait_for_document(page)
                initial.append(page.evaluate("Bokeh.documents[0].get_model_by_name('shared-phase').text"))

            for page, text in zip(pages, initial):
                page.wait_for_function(
                    "text => Bokeh.documents[0].get_model_by_name('shared-phase').text !== text",
                    arg=text,
                    timeout=10_000,
                )
            assert errors == [[], []]
        finally:
            for page in pages:
                page.close()


def test_streamlit_simple_runs_bokeh_callbacks_in_its_iframe(browser: Any) -> None:
    with _running_app("streamlit_simple:app") as url:
        page = browser.new_page()
        errors = _page_errors(page)
        try:
            response = page.goto(url, wait_until="domcontentloaded")
            assert response is not None
            assert response.ok
            page.get_by_role("heading", name="Bokeh Fourier studio").wait_for(timeout=30_000)
            frame = _wait_for_bokeh_frame(page)
            _set_fourier_terms(frame, 4)
            assert errors == []
        finally:
            page.close()


def test_streamlit_particle_viewers_animate_and_keep_independent_state(browser: Any) -> None:
    with _running_app("streamlit_particles.app:app") as url:
        contexts = [browser.new_context(), browser.new_context()]
        pages = [context.new_page() for context in contexts]
        errors = [_page_errors(page) for page in pages]
        try:
            frames = []
            for page in pages:
                response = page.goto(url, wait_until="domcontentloaded")
                assert response is not None
                assert response.ok
                page.get_by_role("heading", name="Streamlit-controlled particle simulation").wait_for(timeout=30_000)
                frames.append(_wait_for_bokeh_frame(page))

            viewers = [parse_qs(urlparse(frame.url).query)["viewer"][0] for frame in frames]
            assert viewers[0] != viewers[1]
            assert all(
                frame.evaluate("Bokeh.documents[0].get_model_by_name('particles').data.x.length") == 50_000
                for frame in frames
            )

            particle_x = frames[0].evaluate(
                "Number(Bokeh.documents[0].get_model_by_name('particles').data.x[12345])",
            )
            frames[0].wait_for_function(
                "x => Number(Bokeh.documents[0].get_model_by_name('particles').data.x[12345]) !== x",
                arg=particle_x,
                timeout=10_000,
            )

            pages[0].get_by_role("button", name="Vortex flow", exact=True).click()
            pages[0].get_by_role("button", name="Binary gravity", exact=True).click()
            frames[0].wait_for_function(
                "() => Bokeh.documents[0].get_model_by_name('status').text.includes('Binary softened-gravity field')",
                timeout=10_000,
            )
            assert "Counter-rotating vortex flow" in frames[1].evaluate(
                "Bokeh.documents[0].get_model_by_name('status').text",
            )
            assert errors == [[], []]
        finally:
            for context in contexts:
                context.close()
