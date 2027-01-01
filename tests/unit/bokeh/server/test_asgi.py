#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc. and contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import runpy
import sys
import threading
from collections import deque
from email.utils import formatdate, parsedate_to_datetime
from pathlib import Path
from types import ModuleType
from typing import Any, cast
from urllib.parse import urlencode

import numpy as np
import pytest

from bokeh.application import Application
from bokeh.application.handlers.directory import DirectoryHandler
from bokeh.application.handlers.function import FunctionHandler
from bokeh.core.properties import Any as AnyProperty, Instance
from bokeh.core.serialization import Buffer
from bokeh.core.types import ID
from bokeh.document import Document
from bokeh.embed.resources import ResourceRequirements, extension_dirs
from bokeh.model import DataModel, Model
from bokeh.models import (
    ColorBar,
    ColumnDataSource,
    CustomJS,
    Div,
    HoverTool,
    PointDrawTool,
    Select,
    Slider,
)
from bokeh.models.ui.notifications import Notifications
from bokeh.plotting import figure
from bokeh.protocol import (
    pull_doc_req,
    reconstruct_complete,
    reconstruct_decline,
    reconstruct_doc,
)
from bokeh.protocol.message import Message
from bokeh.protocol.receiver import Receiver
from bokeh.server import _static, asgi
from bokeh.server.asgi import BokehASGI, _ASGIWebSocketTransport
from bokeh.server.auth import AuthPolicy
from bokeh.server.core import SessionError
from bokeh.server.request import ServerRequest
from bokeh.server.views.static_handler import StaticHandler
from bokeh.settings import settings
from bokeh.util.compiler import JavaScript
from bokeh.util.token import (
    generate_jwt_token,
    generate_session_id,
    get_session_id,
    get_token_payload,
)


async def http_request(
    app: BokehASGI,
    path: str,
    *,
    query: dict[str, str] | None = None,
    method: str = "GET",
    root_path: str = "",
    headers: list[tuple[bytes, bytes]] | None = None,
    user: Any = None,
    state: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    query_string = urlencode(query or {}).encode()
    await app(
        {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": path,
            "root_path": root_path,
            "query_string": query_string,
            "headers": [(b"host", b"localhost"), *(headers or [])],
            "client": ("127.0.0.1", 1234),
            "user": user,
            "state": state or {},
        },
        receive,
        send,
    )
    return sent


def response_status(events: list[dict[str, Any]]) -> int:
    return events[0]["status"]


def response_body(events: list[dict[str, Any]]) -> bytes:
    return b"".join(event.get("body", b"") for event in events if event["type"] == "http.response.body")


def response_header(events: list[dict[str, Any]], name: bytes) -> bytes | None:
    headers = events[0].get("headers", [])
    return next((value for key, value in headers if key.lower() == name.lower()), None)


def test_example_application_initializes(monkeypatch: pytest.MonkeyPatch) -> None:
    path = Path(__file__).parents[4] / "examples/server/api/asgi/fourier_studio.py"
    monkeypatch.syspath_prepend(str(path.parent))
    modify_document = runpy.run_path(str(path))["modify_document"]
    application = BokehASGI(modify_document).core.applications["/"].application
    document = application.create_document()
    second_document = application.create_document()

    assert isinstance(application.handlers[0], FunctionHandler)
    assert document.title == "Bokeh ASGI Fourier studio"
    assert len(document.roots) == 1
    assert document.roots[0] is not second_document.roots[0]
    waveform = document.select_one({"name": "waveform"})
    terms = document.select_one({"name": "terms"})
    source = document.select_one({"name": "signal-source"})
    spectrum = document.select_one({"name": "spectrum-source"})
    assert isinstance(waveform, Select)
    assert isinstance(terms, Slider)
    assert isinstance(source, ColumnDataSource)
    assert isinstance(spectrum, ColumnDataSource)

    terms.value = 3

    assert list(spectrum.data["harmonic"]) == [1, 3, 5]
    np.testing.assert_allclose(spectrum.data["magnitude"], 4/(np.pi*np.array([1, 3, 5])))
    second_terms = second_document.select_one({"name": "terms"})
    second_spectrum = second_document.select_one({"name": "spectrum-source"})
    assert isinstance(second_terms, Slider)
    assert isinstance(second_spectrum, ColumnDataSource)
    assert second_terms.value == 6
    assert len(second_spectrum.data["harmonic"]) == 6


async def test_directory_application_path_supports_directory_features(tmp_path: Path) -> None:
    directory = tmp_path / "directory-app"
    static = directory / "static"
    templates = directory / "templates"
    static.mkdir(parents=True)
    templates.mkdir()
    (directory / "main.py").write_text("""
from bokeh.io import curdoc
from bokeh.models import Div

curdoc().title = "Directory application"
curdoc().template_variables["message"] = "custom template"
curdoc().add_root(Div(name="directory-root"))
""", encoding="utf-8")
    (directory / "app_hooks.py").write_text("""
def on_server_loaded(server_context):
    server_context.application_context._directory_app_loaded = True

def process_request(request):
    return {"directory_request_path": request.path}
""", encoding="utf-8")
    (directory / "theme.yaml").write_text("""
attrs:
    Div:
        visible: false
""", encoding="utf-8")
    (templates / "index.html").write_text(
        '<div id="directory-template">{{ message }}</div>', encoding="utf-8",
    )
    (static / "artifact.txt").write_text("directory static", encoding="utf-8")

    app = BokehASGI({"/directory": directory})
    context = app.core.applications["/directory"]
    application = context.application

    assert isinstance(application.handlers[0], DirectoryHandler)
    assert isinstance(BokehASGI(str(directory)).core.applications["/"].application.handlers[0], DirectoryHandler)

    try:
        document = await http_request(app, "/directory/")
        artifact = await http_request(app, "/directory/static/artifact.txt")

        assert response_status(document) == 200
        assert b'<div id="directory-template">custom template</div>' in response_body(document)
        assert response_status(artifact) == 200
        assert response_body(artifact) == b"directory static"
        assert getattr(context, "_directory_app_loaded")

        session = next(iter(context.sessions))
        root = session.document.select_one({"name": "directory-root"})
        assert isinstance(root, Div)
        assert not root.visible
        assert get_token_payload(session.token)["directory_request_path"] == "/directory/"
    finally:
        await app.core.stop()


def test_explicit_application_specs_remain_supported() -> None:
    explicit = Application()

    def modify_document(doc: Document) -> None:
        doc.title = "Callable application"

    app = BokehASGI({"/explicit": explicit, "/callable": modify_document})

    assert app.core.applications["/explicit"].application is explicit
    assert app.core.applications["/callable"].application.create_document().title == "Callable application"


async def test_update_sessions_updates_each_document_with_its_lock() -> None:
    def modify_document(doc: Document) -> None:
        doc.add_root(Div(text="initial", name="status"))

    app = BokehASGI(modify_document)

    with pytest.raises(RuntimeError, match="not running"):
        await app.update_sessions("/", lambda doc: None)

    await app.core.start()
    try:
        context = app.core.applications["/"]
        sessions = [
            await context.create_session_if_needed(cast(ID, "first")),
            await context.create_session_if_needed(cast(ID, "second")),
        ]
        sync_documents: list[Document] = []

        def sync_update(doc: Document) -> None:
            sync_documents.append(doc)
            status = doc.select_one({"name": "status"})
            assert isinstance(status, Div)
            status.text = "sync"

        await app.update_sessions("/", sync_update)

        assert set(sync_documents) == {session.document for session in sessions}

        def status_text(doc: Document) -> str:
            status = doc.select_one({"name": "status"})
            assert isinstance(status, Div)
            return status.text

        assert [status_text(session.document) for session in sessions] == ["sync", "sync"]

        async def async_update(doc: Document) -> None:
            await asyncio.sleep(0)
            status = doc.select_one({"name": "status"})
            assert isinstance(status, Div)
            status.text = "async"

        await app.update_sessions("/", async_update)

        assert [status_text(session.document) for session in sessions] == ["async", "async"]
    finally:
        await app.core.stop()


async def test_framework_free_example_routes_site_and_bokeh(monkeypatch: pytest.MonkeyPatch) -> None:
    path = Path(__file__).parents[4] / "examples/server/api/asgi/framework_free.py"
    monkeypatch.syspath_prepend(str(path.parent))
    namespace = runpy.run_path(str(path))
    application = namespace["application"]
    bokeh_application = cast(BokehASGI, namespace["bokeh_application"])

    try:
        index = await http_request(application, "/")
        document = await http_request(application, "/bkapp/")
        missing = await http_request(application, "/missing")

        assert response_status(index) == 200
        assert b"Bokeh meets <span>framework-free ASGI</span>" in response_body(index)
        assert b'\"kind\":\"server\"' in response_body(index)
        assert b'\"url\":\"/bkapp\"' in response_body(index)
        assert b'\"relative_urls\":true' in response_body(index)
        assert b"<iframe" not in response_body(index)
        assert response_status(document) == 200
        assert b"Bokeh ASGI Fourier studio" in response_body(document)
        assert b'/bkapp/static/js/bokeh' in response_body(document)
        assert response_status(missing) == 404

        bootstrap = await http_request(application, "/bkapp/embed.json")
        assert response_status(bootstrap) == 200
        assert b'"schema": "bokeh.embed-server/v1"' in response_body(bootstrap)
        assert b'"token"' in response_body(bootstrap)
        assert b"static/js" not in response_body(bootstrap)
    finally:
        await bokeh_application.core.stop()


@pytest.mark.parametrize("framework", ["fastapi", "starlette"])
async def test_framework_example_composes_bokeh_lifespan(monkeypatch: pytest.MonkeyPatch, framework: str) -> None:
    class HostApplication:
        def __init__(self, *args: Any, lifespan=None, **kwargs: Any) -> None:
            self.lifespan = lifespan

        def get(self, *args: Any, **kwargs: Any):
            return lambda func: func

        def mount(self, *args: Any, **kwargs: Any) -> None:
            pass

    class Route:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

    fastapi = ModuleType("fastapi")
    setattr(fastapi, "FastAPI", HostApplication)
    setattr(fastapi, "Request", object)
    fastapi_responses = ModuleType("fastapi.responses")
    setattr(fastapi_responses, "HTMLResponse", object)
    starlette_applications = ModuleType("starlette.applications")
    setattr(starlette_applications, "Starlette", HostApplication)
    starlette_requests = ModuleType("starlette.requests")
    setattr(starlette_requests, "Request", object)
    starlette_responses = ModuleType("starlette.responses")
    setattr(starlette_responses, "HTMLResponse", object)
    starlette_routing = ModuleType("starlette.routing")
    setattr(starlette_routing, "Mount", Route)
    setattr(starlette_routing, "Route", Route)

    monkeypatch.setitem(sys.modules, "fastapi", fastapi)
    monkeypatch.setitem(sys.modules, "fastapi.responses", fastapi_responses)
    monkeypatch.setitem(sys.modules, "starlette.applications", starlette_applications)
    monkeypatch.setitem(sys.modules, "starlette.requests", starlette_requests)
    monkeypatch.setitem(sys.modules, "starlette.responses", starlette_responses)
    monkeypatch.setitem(sys.modules, "starlette.routing", starlette_routing)

    path = Path(__file__).parents[4] / f"examples/server/api/asgi/{framework}_embed.py"
    monkeypatch.syspath_prepend(str(path.parent))
    namespace = runpy.run_path(str(path))
    application = cast(BokehASGI, namespace["bokeh_application"])
    lifespan = namespace["lifespan"]
    page = namespace["render_page"]("")
    proxied_page = namespace["render_page"]("/proxy/")

    assert namespace["app"].lifespan is lifespan
    assert '\"url\":\"/bkapp\"' in page
    assert '\"relative_urls\":true' in page
    assert "<iframe" not in page
    assert '\"url\":\"/proxy/bkapp\"' in proxied_page
    assert not application.core._started
    async with lifespan(namespace["app"]):
        assert application.core._started
    assert not application.core._started


@pytest.mark.parametrize(("example", "ui"), [
    ("streamlit_simple.py", "streamlit_simple_page.py"),
    ("streamlit_particles/app.py", "ui.py"),
])
async def test_streamlit_example_composes_bokeh_lifespan(
    monkeypatch: pytest.MonkeyPatch,
    example: str,
    ui: str,
) -> None:
    class HostApplication:
        def __init__(self, script_path: Path, *, routes: list[Any], lifespan) -> None:
            self.script_path = script_path
            self.routes = routes
            self.lifespan = lifespan

    class Mount:
        def __init__(self, path: str, *, app: Any) -> None:
            self.path = path
            self.app = app

    streamlit = ModuleType("streamlit")
    setattr(streamlit, "App", HostApplication)
    starlette_routing = ModuleType("starlette.routing")
    setattr(starlette_routing, "Mount", Mount)

    monkeypatch.setitem(sys.modules, "streamlit", streamlit)
    monkeypatch.setitem(sys.modules, "starlette.routing", starlette_routing)

    examples_root = Path(__file__).parents[4] / "examples/server/api/asgi"
    path = examples_root / example
    monkeypatch.syspath_prepend(str(examples_root))
    namespace = runpy.run_path(str(path))
    app = namespace["app"]
    application = cast(BokehASGI, namespace["bokeh_application"])
    lifespan = namespace["lifespan"]

    assert app.script_path == path.with_name(ui)
    assert app.lifespan is lifespan
    assert len(app.routes) == 1
    assert app.routes[0].path == "/bkapp"
    assert app.routes[0].app is application
    assert isinstance(application.core.applications["/"].application.handlers[0], FunctionHandler)
    assert not application.core._started
    async with lifespan(app):
        assert application.core._started
    assert not application.core._started


def test_streamlit_example_state_is_isolated_by_viewer(monkeypatch: pytest.MonkeyPatch) -> None:
    path = Path(__file__).parents[4] / "examples/server/api/asgi/streamlit_particles/state.py"
    monkeypatch.syspath_prepend(str(path.parent.parent))
    namespace = runpy.run_path(str(path))
    registry = namespace["ViewerRegistry"]()

    modes = namespace["MODES"]
    assert tuple(modes) == (
        "vortex",
        "gravity",
        "wave",
        "chaotic",
        "magnetic",
        "curl_noise",
        "fountain",
    )
    assert modes["vortex"].equation.startswith(r"\dot{\mathbf r}_i")
    assert modes["vortex"].wikipedia[0] == "Two-dimensional point vortex gas"
    assert len(modes["fountain"].references) == 2

    alice = registry.for_viewer("alice")
    bob = registry.for_viewer("bob")
    alice.update(
        strength=2.5,
        rate=4.0,
        mode="gravity",
        paused=True,
        show_centers=False,
        reset=True,
    )

    assert registry.for_viewer("alice") is alice
    assert alice.read().strength == 2.5
    assert alice.read().rate == 4.0
    assert alice.read().mode == "gravity"
    assert alice.read().paused
    assert not alice.read().show_centers
    assert alice.read().reset_count == 1
    assert bob.read().strength == 1.4
    assert bob.read().rate == 1.6
    assert bob.read().mode == "vortex"
    assert not bob.read().paused
    assert bob.read().show_centers
    assert bob.read().reset_count == 0


def test_streamlit_particle_app_uses_client_side_mode_kernels(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    path = Path(__file__).parents[4] / "examples/server/api/asgi/streamlit_particles/simulation.py"
    javascript_root = path.with_name("js")
    monkeypatch.syspath_prepend(str(path.parent.parent))
    modify_document = runpy.run_path(str(path))["modify_document"]
    application = Application(FunctionHandler(modify_document))
    document = application.create_document()
    particles = document.select_one({"name": "particles"})
    centers = document.select_one({"name": "centers"})
    status = document.select_one({"name": "status"})
    color_bar = document.select_one({"type": ColorBar})
    point_draw = document.select_one({"type": PointDrawTool})
    center_hover = document.select_one({"type": HoverTool})
    driver = document.callbacks._js_event_callbacks["document_ready"][0]
    controls = driver.args["controls"]
    evolution = driver.args["evolution"]
    plot = document.roots[0].children[1]

    assert isinstance(application.handlers[0], FunctionHandler)
    assert isinstance(particles, ColumnDataSource)
    assert isinstance(centers, ColumnDataSource)
    assert isinstance(status, Div)
    assert isinstance(color_bar, ColorBar)
    assert isinstance(controls, ColumnDataSource)
    assert set(particles.data) == {"x", "y", "vx", "vy", "life", "speed"}
    assert set(controls.data) == {"strength", "rate", "paused"}
    assert all(len(values) == 50_000 for values in particles.data.values())
    assert all(values.dtype == np.dtype("float32") for values in particles.data.values())
    assert point_draw is not None
    assert point_draw.renderers[0].data_source is centers
    assert center_hover is not None
    assert center_hover.renderers == point_draw.renderers
    assert cast(Any, point_draw.renderers[0].hover_glyph).line_width == 4
    assert plot.toolbar.active_tap is point_draw
    assert plot.toolbar.active_drag is point_draw
    assert plot.toolbar.active_inspect is center_hover
    assert plot.toolbar_location is None
    assert plot.toolbar.tools == [point_draw, center_hover]
    assert "Click and drag either colored center" in status.text
    assert (plot.x_range.start, plot.x_range.end) == (-3, 3)
    assert (plot.y_range.start, plot.y_range.end) == (-2, 2)
    assert isinstance(driver, CustomJS)
    assert isinstance(evolution, CustomJS)
    assert driver.document is document
    assert controls.document is document
    assert evolution.document is document
    assert "requestAnimationFrame(frame)" in driver.code
    assert "evolution.execute" in driver.code
    assert "reset_particles" not in driver.code
    helpers = (javascript_root / "helpers.js").read_text()
    assert evolution.code == f"{helpers}\n{(javascript_root / 'vortex.js').read_text()}"
    assert {path.stem for path in javascript_root.glob("*.js")} == {
        "chaotic",
        "curl_noise",
        "driver",
        "fountain",
        "gravity",
        "helpers",
        "magnetic",
        "vortex",
        "wave",
    }

    from streamlit_particles.state import viewer_states

    viewer_state = viewer_states.for_viewer("standalone-bokeh-session")
    current = viewer_state.read()
    try:
        viewer_state.update(
            strength=current.strength,
            rate=current.rate,
            mode="magnetic",
            paused=current.paused,
            show_centers=False,
            reset=True,
        )
        document.session_callbacks[0].callback()
        assert evolution.code == f"{helpers}\n{(javascript_root / 'magnetic.js').read_text()}"
        assert np.any(particles.data["vx"] != 0)
        assert not point_draw.renderers[0].visible
        assert color_bar.title == "charged-particle speed"
        assert plot.title.text == "50,000 particles · Magnetic dipole trajectories"
        assert "magnetic-center separation 2.30" in status.text

        centers.data = {
            "x": [-2.0, 2.0],
            "y": [0.0, 0.0],
            "color": ["#fb7185", "#38bdf8"],
        }
        assert "magnetic-center separation 4.00" in status.text

        magnetic = viewer_state.read()
        viewer_state.update(
            strength=magnetic.strength,
            rate=magnetic.rate,
            mode="fountain",
            paused=magnetic.paused,
            show_centers=magnetic.show_centers,
            reset=True,
        )
        document.session_callbacks[0].callback()
        assert centers.data["x"] == [-1.75, -0.05]
        assert centers.data["y"] == [-1.45, 0.25]
        assert np.any(particles.data["life"] > 0)
        assert all(values.dtype == np.dtype("float32") for values in particles.data.values())
    finally:
        viewer_state.update(
            strength=current.strength,
            rate=current.rate,
            mode=current.mode,
            paused=current.paused,
            show_centers=current.show_centers,
            reset=True,
        )


async def test_lifespan_starts_and_stops_application() -> None:
    app = BokehASGI(Application())
    incoming = deque([{"type": "lifespan.startup"}, {"type": "lifespan.shutdown"}])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    await app({"type": "lifespan", "asgi": {"version": "3.0"}}, receive, send)

    assert [event["type"] for event in sent] == [
        "lifespan.startup.complete",
        "lifespan.shutdown.complete",
    ]
    assert app._start_lock is None


async def test_document_and_metadata_routes() -> None:
    application = Application()
    application._metadata = {"meaning": 42}
    app = BokehASGI({"/plot": application})
    try:
        document = await http_request(app, "/plot/")
        metadata = await http_request(app, "/plot/metadata")

        assert response_status(document) == 200
        assert b"Bokeh" in response_body(document)
        assert response_status(metadata) == 200
        assert b'"meaning": 42' in response_body(metadata)
    finally:
        await app.core.stop()


async def test_mount_root_path_is_removed_before_routing() -> None:
    app = BokehASGI(Application())
    try:
        response = await http_request(app, "/dashboard/", root_path="/dashboard")
        assert response_status(response) == 200
        assert b'/dashboard/static/js/bokeh' in response_body(response)
    finally:
        await app.core.stop()


async def test_mount_root_path_is_included_in_root_navigation() -> None:
    redirecting = BokehASGI({"/plot": Application()}, prefix="pre")
    listing = BokehASGI(
        {"/one": Application(), "/two": Application()},
        prefix="pre",
        redirect_root=False,
    )
    try:
        redirect = await http_request(redirecting, "/dashboard/pre/", root_path="/dashboard/")
        index = await http_request(listing, "/dashboard/pre/", root_path="/dashboard")

        assert response_header(redirect, b"location") == b"/dashboard/pre/plot"
        assert b'href="/dashboard/pre/one"' in response_body(index)
        assert b'href="/dashboard/pre/two"' in response_body(index)
    finally:
        await redirecting.core.stop()
        await listing.core.stop()


async def test_embed_bootstrap_and_static_routes() -> None:
    app = BokehASGI(Application())
    try:
        bootstrap = await http_request(app, "/embed.json")
        static = await http_request(app, "/static/js/bokeh.min.js")
        embed_bootstrap = await http_request(app, "/static/js/bokeh-embed-bootstrap.js")
        minified_embed_bootstrap = await http_request(app, "/static/js/bokeh-embed-bootstrap.min.js")
        traversal = await http_request(app, "/static/../asgi.py")

        assert response_status(bootstrap) == 200
        assert b'"schema": "bokeh.embed-server/v1"' in response_body(bootstrap)
        assert b'"token"' in response_body(bootstrap)
        assert response_header(bootstrap, b"cache-control") == b"no-store"
        assert response_header(bootstrap, b"pragma") == b"no-cache"
        assert response_header(bootstrap, b"x-content-type-options") == b"nosniff"
        assert response_status(static) == 200
        assert b"Bokeh Contributors" in response_body(static)
        assert response_status(embed_bootstrap) == 200
        assert b"mount_embed_declaration" in response_body(embed_bootstrap)
        assert response_status(minified_embed_bootstrap) == 200
        assert b"mount_embed_declaration" in response_body(minified_embed_bootstrap)
        assert response_status(traversal) == 404
    finally:
        await app.core.stop()


async def test_embed_bootstrap_renews_expired_page_token(monkeypatch: pytest.MonkeyPatch) -> None:
    issued_at = 1_000
    monkeypatch.setattr("bokeh.util.token.calendar.timegm", lambda *_: issued_at)
    expired_token = generate_jwt_token(
        cast(ID, "session"), expiration=1,
        extra_payload={"arguments": {"foo": [b"10"]}},
    )
    expiry = get_token_payload(expired_token)["session_expiry"]

    app = BokehASGI(Application(), client_session_reconstruction=True, session_token_expiration=1)
    try:
        monkeypatch.setattr("bokeh.util.token.calendar.timegm", lambda *_: expiry)
        response = await http_request(app, "/embed.json", headers=[
            (b"bokeh-token", expired_token.encode()),
        ])
    finally:
        await app.core.stop()

    assert response_status(response) == 200
    renewed_token = json.loads(response_body(response))["token"]
    payload = get_token_payload(renewed_token)
    assert get_session_id(renewed_token) == "session"
    assert payload["session_expiry"] == expiry + 1
    assert payload["arguments"] == {"foo": [b"10"]}


async def test_expired_token_renewal_requires_original_authenticated_owner() -> None:
    secret = b"shared-reconstruction-secret"
    policy = AuthPolicy(lambda request: request.headers.get("X-User"))
    app = BokehASGI(Application(), client_session_reconstruction=True,
                    auth_policy=policy, sign_sessions=True, secret_key=secret)
    try:
        page = await http_request(app, "/", headers=[(b"x-user", b"alice")])
        assert response_status(page) == 200
        session = app.core.get_sessions("/")[0]
        payload = get_token_payload(session.token)
        assert payload["bokeh_asgi_owner"] == "alice"
        with pytest.raises(SessionError, match="Session owner mismatch"):
            app._bind_authenticated_token(
                app.core.applications["/"], ServerRequest(method="GET", uri="/", path="/", user="bob"), session,
            )
        assert get_token_payload(session.token)["bokeh_asgi_owner"] == "alice"
        expired = generate_jwt_token(session.id, signed=True, secret_key=secret,
                                     expiration=-1, extra_payload=payload)
        valid = await http_request(app, "/renew.json", method="POST", headers=[
            (b"x-user", b"alice"), (b"bokeh-token", expired.encode()),
        ])
        wrong_owner = await http_request(app, "/renew.json", method="POST", headers=[
            (b"x-user", b"bob"), (b"bokeh-token", expired.encode()),
        ])
        wrong_embed_owner = await http_request(app, "/embed.json", headers=[
            (b"x-user", b"bob"), (b"bokeh-token", session.token.encode()),
        ])
        forged_session_id = await http_request(app, "/", headers=[
            (b"x-user", b"bob"), (b"bokeh-session-id", session.id.encode()),
        ])
        forged_embed_session_id = await http_request(app, "/embed.json", headers=[
            (b"x-user", b"bob"), (b"bokeh-session-id", session.id.encode()),
        ])
        missing_owner = await http_request(app, "/renew.json", method="POST", headers=[
            (b"bokeh-token", expired.encode()),
        ])
        wrong_app_payload = {**payload, "bokeh_asgi_app": "/other"}
        wrong_app_token = generate_jwt_token(session.id, signed=True, secret_key=secret,
                                             expiration=-1, extra_payload=wrong_app_payload)
        wrong_app = await http_request(app, "/renew.json", method="POST", headers=[
            (b"x-user", b"alice"), (b"bokeh-token", wrong_app_token.encode()),
        ])
        malformed = await http_request(app, "/renew.json", method="POST", headers=[
            (b"x-user", b"alice"), (b"bokeh-token", (expired + "é").encode()),
        ])
        invalid_session_id = await http_request(app, "/", headers=[
            (b"x-user", b"alice"), (b"bokeh-session-id", (session.id + "invalid").encode()),
        ])
        malformed_session_id = await http_request(app, "/", headers=[
            (b"x-user", b"alice"), (b"bokeh-session-id", (session.id + "é").encode()),
        ])
        malformed_page_token = await http_request(app, "/", headers=[
            (b"x-user", b"alice"), (b"bokeh-token", b"not-a-token"),
        ])
        wrong_method = await http_request(app, "/renew.json", headers=[
            (b"x-user", b"alice"), (b"bokeh-token", expired.encode()),
        ])
        no_token = await http_request(app, "/renew.json", method="POST", headers=[
            (b"x-user", b"alice"),
        ])
        assert response_status(valid) == 200
        assert get_session_id(json.loads(response_body(valid))["token"]) == session.id
        assert response_status(wrong_owner) == 403
        assert response_status(wrong_embed_owner) == 403
        assert response_status(forged_session_id) == 403
        assert response_status(forged_embed_session_id) == 403
        assert response_status(missing_owner) == 403
        assert response_status(wrong_app) == 403
        assert response_status(malformed) == 403
        assert response_status(invalid_session_id) == 403
        assert response_status(malformed_session_id) == 403
        assert response_status(malformed_page_token) == 403
        assert response_status(wrong_method) == 405
        assert response_status(no_token) == 403

        async def websocket(user: str, token: str) -> list[dict[str, Any]]:
            incoming = deque([{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1000}])
            sent: list[dict[str, Any]] = []

            async def receive() -> dict[str, Any]:
                return incoming.popleft()

            async def send(event: dict[str, Any]) -> None:
                sent.append(event)

            await app({
                "type": "websocket", "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws", "path": "/ws", "root_path": "", "query_string": b"",
                "headers": [(b"host", b"localhost"), (b"origin", b"http://localhost"),
                            (b"x-user", user.encode())],
                "client": ("127.0.0.1", 1234), "subprotocols": ["bokeh", token],
            }, receive, send)
            return sent

        bob_token = generate_jwt_token(session.id, signed=True, secret_key=secret,
                                       extra_payload={**payload, "bokeh_asgi_owner": "bob"})
        valid_socket = await websocket("alice", session.token)
        wrong_owner_socket = await websocket("bob", session.token)
        forged_owner_socket = await websocket("bob", bob_token)
        wrong_app_socket = await websocket("alice", generate_jwt_token(
            session.id, signed=True, secret_key=secret, extra_payload=wrong_app_payload))
        assert valid_socket[0]["type"] == "websocket.accept"
        for rejected in (wrong_owner_socket, forged_owner_socket, wrong_app_socket):
            assert rejected[0]["type"] == "websocket.close"
            assert rejected[0]["code"] == 1008
    finally:
        await app.core.stop()


@pytest.mark.parametrize("path", ["/", "/embed.json"])
async def test_authenticated_http_rechecks_owner_after_session_creation(
    path: str, monkeypatch: pytest.MonkeyPatch,
) -> None:
    secret = b"shared-reconstruction-secret"
    session_id = generate_session_id(secret_key=secret, signed=True)
    app = BokehASGI(Application(), client_session_reconstruction=True,
                    auth_policy=AuthPolicy(lambda request: request.headers.get("X-User")),
                    sign_sessions=True, secret_key=secret)
    alice_token = generate_jwt_token(session_id, signed=True, secret_key=secret,
                                     extra_payload={"bokeh_asgi_owner": "alice", "bokeh_asgi_app": "/"})
    bob_token = generate_jwt_token(session_id, signed=True, secret_key=secret,
                                   extra_payload={"bokeh_asgi_owner": "bob", "bokeh_asgi_app": "/"})
    create_session = app.core.create_session

    async def competing_creation(context: Any, request: Any) -> Any:
        await context.create_session_if_needed(session_id, token=alice_token)
        return await create_session(context, request)

    monkeypatch.setattr(app.core, "create_session", competing_creation)
    try:
        response = await http_request(app, path, headers=[
            (b"x-user", b"bob"), (b"bokeh-token", bob_token.encode()),
        ])
        assert response_status(response) == 403
        assert get_token_payload(app.core.get_sessions("/")[0].token)["bokeh_asgi_owner"] == "alice"
    finally:
        await app.core.stop()


@pytest.mark.parametrize("path", ["/", "/embed.json"])
async def test_authenticated_http_rejects_missing_required_session_id(path: str) -> None:
    app = BokehASGI(Application(), client_session_reconstruction=True,
                    auth_policy=AuthPolicy(lambda request: "alice"),
                    sign_sessions=True, secret_key=b"shared-reconstruction-secret", generate_session_ids=False)
    try:
        response = await http_request(app, path)
        assert response_status(response) == 403
    finally:
        await app.core.stop()


async def test_authenticated_reconstruction_accepts_new_signed_session_id_and_object_user() -> None:
    secret = b"shared-reconstruction-secret"
    identity = {"name": "alice"}
    app = BokehASGI(Application(), client_session_reconstruction=True,
                    auth_policy=AuthPolicy(lambda request: identity), sign_sessions=True,
                    secret_key=secret, generate_session_ids=False)
    session_id = generate_session_id(secret_key=secret, signed=True)
    try:
        page = await http_request(app, "/", headers=[(b"bokeh-session-id", session_id.encode())])
        assert response_status(page) == 200
        session = app.core.get_sessions("/")[0]
        assert session.id == session_id
        assert "bokeh_asgi_owner" not in get_token_payload(session.token)
        remount = await http_request(app, "/embed.json", headers=[(b"bokeh-token", session.token.encode())])
        assert response_status(remount) == 200
        incoming = deque([{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1000}])
        sent: list[dict[str, Any]] = []

        async def receive() -> dict[str, Any]:
            return incoming.popleft()

        async def send(event: dict[str, Any]) -> None:
            sent.append(event)

        await app({
            "type": "websocket", "asgi": {"version": "3.0", "spec_version": "2.3"},
            "scheme": "ws", "path": "/ws", "root_path": "", "query_string": b"",
            "headers": [(b"host", b"localhost"), (b"origin", b"http://localhost")],
            "client": ("127.0.0.1", 1234), "subprotocols": ["bokeh", session.token],
        }, receive, send)
        assert sent[0]["type"] == "websocket.accept"
    finally:
        await app.core.stop()


async def test_authenticated_pending_session_checks_owner_after_creation() -> None:
    secret = b"shared-reconstruction-secret"
    started = threading.Event()
    release = threading.Event()

    def modify(doc: Document) -> None:
        started.set()
        release.wait(5)

    app = BokehASGI(modify, client_session_reconstruction=True,
                    auth_policy=AuthPolicy(lambda request: request.headers.get("X-User")),
                    sign_sessions=True, secret_key=secret)
    session_id = generate_session_id(secret_key=secret, signed=True)
    try:
        alice = asyncio.create_task(http_request(app, "/", headers=[
            (b"x-user", b"alice"), (b"bokeh-session-id", session_id.encode()),
        ]))
        await asyncio.wait_for(asyncio.to_thread(started.wait), 1)
        bob = asyncio.create_task(http_request(app, "/", headers=[
            (b"x-user", b"bob"), (b"bokeh-session-id", session_id.encode()),
        ]))
        await asyncio.sleep(0)
        assert not bob.done()
        release.set()
        assert response_status(await alice) == 200
        assert response_status(await bob) == 403
    finally:
        release.set()
        await app.core.stop()


async def test_websocket_rechecks_owner_after_accept() -> None:
    secret = b"shared-reconstruction-secret"
    app = BokehASGI(Application(), client_session_reconstruction=True,
                    auth_policy=AuthPolicy(lambda request: request.headers.get("X-User")),
                    sign_sessions=True, secret_key=secret)
    session_id = generate_session_id(secret_key=secret, signed=True)
    alice_token = generate_jwt_token(session_id, signed=True, secret_key=secret,
                                     extra_payload={"bokeh_asgi_owner": "alice", "bokeh_asgi_app": "/"})
    bob_token = generate_jwt_token(session_id, signed=True, secret_key=secret,
                                   extra_payload={"bokeh_asgi_owner": "bob", "bokeh_asgi_app": "/"})
    incoming = deque([{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1000}])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)
        if event["type"] == "websocket.accept":
            await app.core.applications["/"].create_session_if_needed(session_id, token=alice_token)

    try:
        await app({
            "type": "websocket", "asgi": {"version": "3.0", "spec_version": "2.3"},
            "scheme": "ws", "path": "/ws", "root_path": "", "query_string": b"",
            "headers": [(b"host", b"localhost"), (b"origin", b"http://localhost"),
                        (b"x-user", b"bob")],
            "client": ("127.0.0.1", 1234), "subprotocols": ["bokeh", bob_token],
        }, receive, send)
        assert sent[-1] == {"type": "websocket.close", "code": 1008, "reason": "Session owner mismatch"}
        assert get_token_payload(app.core.get_sessions("/")[0].token)["bokeh_asgi_owner"] == "alice"
    finally:
        await app.core.stop()


async def test_websocket_periodically_rotates_reconstruction_token() -> None:
    app = BokehASGI(Application(), client_session_reconstruction=True, session_token_expiration=1)
    original = generate_jwt_token(cast(ID, "session"), expiration=1)
    incoming: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    await incoming.put({"type": "websocket.connect"})
    rotated = asyncio.Event()
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return await incoming.get()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)
        if event["type"] == "websocket.send" and json.loads(event["text"])["header"]["msgtype"] == "SESSION-TOKEN":
            rotated.set()

    task = asyncio.create_task(app({
        "type": "websocket", "asgi": {"version": "3.0", "spec_version": "2.4"},
        "scheme": "ws", "path": "/ws", "root_path": "", "query_string": b"",
        "headers": [(b"host", b"localhost")], "subprotocols": ["bokeh", original],
    }, receive, send))
    try:
        await asyncio.wait_for(rotated.wait(), 2)
        tokens = [
            envelope["content"]["token"]
            for event in sent if event["type"] == "websocket.send"
            if (envelope := json.loads(event["text"]))["header"]["msgtype"] == "SESSION-TOKEN"
        ]
        assert tokens
        assert get_session_id(tokens[-1]) == "session"
        assert app.core.get_sessions("/")[0].token == tokens[-1]
    finally:
        await incoming.put({"type": "websocket.disconnect", "code": 1000})
        await asyncio.wait_for(task, 2)
        await app.core.stop()


async def test_embed_bootstrap_resolves_session_custom_models(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    initialized = 0

    def modify_document(doc: Document) -> None:
        nonlocal initialized

        class SessionCustomJS(CustomJS):
            __implementation__ = JavaScript("export const value = 1")

        initialized += 1
        doc.add_root(SessionCustomJS(code="return value"))

    monkeypatch.setattr("bokeh.embed.resources.bundle_models", lambda models: "compiled-server-model")
    app = BokehASGI(Application(FunctionHandler(modify_document)))
    try:
        response = await http_request(app, "/embed.json", headers=[
            (b"bokeh-resource-mode", b"inline"),
        ])
    finally:
        await app.core.stop()
        Model.clear_extensions()

    assert response_status(response) == 200
    assert initialized == 1
    bootstrap = json.loads(response_body(response))
    assert bootstrap["requires"]["extensions"] == [{
        "name": "bokeh.custom-models",
        "assets": [],
    }]
    assert bootstrap["resources"] == {
        "mode": "resolved",
        "root_url": "/",
        "assets": [{
            "kind": "script",
            "content": "compiled-server-model",
            "content_sha256": hashlib.sha256(b"compiled-server-model").hexdigest(),
        }],
    }
    assert response_body(response).count(b"compiled-server-model") == 1


@pytest.mark.parametrize("mode", ["inline", "offline"])
async def test_embed_resource_discovery_holds_lock_off_loop(
    mode: str, monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = BokehASGI(Application())
    await app.core.start()
    session = await app.core.applications["/"].create_session_if_needed(ID("resource-discovery"))
    loop = asyncio.get_running_loop()
    loop_thread = threading.get_ident()
    started = asyncio.Event()
    release = threading.Event()
    serialization_model_types = session.document.serialization_model_types

    def discover(*args: Any, **kwargs: Any) -> Any:
        assert threading.get_ident() != loop_thread
        assert session._lock.locked()
        loop.call_soon_threadsafe(started.set)
        assert release.wait(timeout=5)
        return serialization_model_types(*args, **kwargs)

    monkeypatch.setattr(session.document, "serialization_model_types", discover)
    pending = asyncio.create_task(http_request(app, "/embed.json", headers=[
        (b"bokeh-resource-mode", mode.encode()),
        (b"bokeh-session-id", b"resource-discovery"),
    ]))
    try:
        await asyncio.wait_for(started.wait(), timeout=5)
        assert session._lock.locked()
        assert not pending.done()
        loop_ran = asyncio.Event()
        loop.call_soon(loop_ran.set)
        await asyncio.wait_for(loop_ran.wait(), timeout=5)
        assert not release.is_set()
        release.set()
        response = await pending
        assert response_status(response) == 200
    finally:
        release.set()
        await asyncio.gather(pending, return_exceptions=True)
        await app.core.stop()


@pytest.mark.parametrize("mode", ["inline", "offline"])
async def test_embed_resource_registry_is_snapshotted_after_document_lock(
    mode: str, monkeypatch: pytest.MonkeyPatch,
) -> None:
    url = "https://example.test/registered-while-waiting.js"
    app = BokehASGI(Application())
    await app.core.start()
    session = await app.core.applications["/"].create_session_if_needed(ID("resource-registration"))
    loop = asyncio.get_running_loop()
    registration_started = asyncio.Event()
    discovery_waiting = asyncio.Event()
    release = threading.Event()
    with_document_locked = session.with_document_locked

    def register_definition() -> None:
        assert session._lock.locked()
        loop.call_soon_threadsafe(registration_started.set)
        assert release.wait(timeout=5)

        class URLCustomJS(CustomJS):
            __javascript__ = [url]

        class RegisteredWhileWaiting(DataModel):
            __javascript__ = []
            child = Instance(CustomJS, default=CustomJS(args={"dependency": URLCustomJS(code="")}, code=""))

    async def observed_lock(func: Any, *args: Any, **kwargs: Any) -> Any:
        discovery_waiting.set()
        return await with_document_locked(func, *args, **kwargs)

    registration = asyncio.create_task(with_document_locked(register_definition))
    pending: asyncio.Task[list[dict[str, Any]]] | None = None
    try:
        await asyncio.wait_for(registration_started.wait(), timeout=5)
        monkeypatch.setattr(session, "with_document_locked", observed_lock)
        pending = asyncio.create_task(http_request(app, "/embed.json", headers=[
            (b"bokeh-resource-mode", mode.encode()),
            (b"bokeh-session-id", b"resource-registration"),
        ]))
        await asyncio.wait_for(discovery_waiting.wait(), timeout=5)
        assert session._lock.locked()
        assert not pending.done()
        release.set()
        await registration
        response = await pending
        assert response_status(response) == 409
        assert f"{mode} resources".encode() in response_body(response)
        assert url.encode() in response_body(response)
    finally:
        release.set()
        await asyncio.gather(registration, return_exceptions=True)
        if pending is not None:
            await asyncio.gather(pending, return_exceptions=True)
        await app.core.stop()
        Model.clear_extensions()


@pytest.mark.parametrize("mode", ["inline", "offline"])
@pytest.mark.parametrize("location", ["unused", "root", "configuration", "document-callback", "callback-argument", "plain-any", "global-definition"])
async def test_embed_restrictive_resources_follow_session_models(mode: str, location: str) -> None:
    url = "https://example.test/session-resource.js"

    class URLCustomJS(CustomJS):
        __javascript__ = [url]

    class URLNotifications(Notifications):
        __javascript__ = [url]

    class AnyContainer(CustomJS):
        __javascript__ = []
        child = AnyProperty(default=None)

    if location == "global-definition":
        class UnusedDefinition(DataModel):
            __javascript__ = []
            child = Instance(CustomJS, default=URLCustomJS(code=""))

    def modify_document(document: Document) -> None:
        if location == "root":
            document.add_root(URLCustomJS(code=""))
        elif location == "configuration":
            document.config.notifications = URLNotifications()
        elif location == "document-callback":
            document.js_on_event("document_ready", URLCustomJS(code=""))
        elif location == "callback-argument":
            document.js_on_event("document_ready", CustomJS(args={"dependency": URLCustomJS(code="")}, code=""))
        elif location == "plain-any":
            document.add_root(AnyContainer(child=URLCustomJS(code=""), code=""))
            wire = document.to_json(deferred=False)
            assert wire["roots"][0]["child"]["$type"] == URLCustomJS.__qualified_model__
        elif location == "global-definition":
            wire = document.to_json(deferred=False)
            definition = next(item for item in wire["defs"] if item["name"] == UnusedDefinition.__qualified_model__)
            assert wire["roots"] == []
            assert definition["properties"][0]["default"]["$type"] == URLCustomJS.__qualified_model__

    app = BokehASGI(Application(FunctionHandler(modify_document)))
    try:
        response = await http_request(app, "/embed.json", headers=[
            (b"bokeh-resource-mode", mode.encode()),
        ])
        if location == "unused":
            assert response_status(response) == 200
            bootstrap = json.loads(response_body(response))
            assert bootstrap["requires"] == {"components": [], "extensions": []}
            assert bootstrap["resources"]["assets"] == []
        else:
            assert response_status(response) == 409
            assert f"{mode} resources".encode() in response_body(response)
            assert url.encode() in response_body(response)
    finally:
        await app.core.stop()
        Model.clear_extensions()


@pytest.mark.parametrize("mode", ["inline", "offline"])
@pytest.mark.parametrize("source", ["global-definition", "plain-any"])
async def test_embed_includes_extensions_in_serialized_definitions_and_any_properties(
    mode: str, source: str, monkeypatch: pytest.MonkeyPatch,
) -> None:
    class Hidden(CustomJS):
        __implementation__ = JavaScript("export const value = 1")

    if source == "global-definition":
        class UnusedDefinition(DataModel):
            __javascript__ = []
            child = Instance(CustomJS, default=CustomJS(args={"nested": Hidden(code="")}, code=""))
    else:
        class Container(CustomJS):
            __implementation__ = JavaScript("export const container = 1")
            child = AnyProperty(default=None)

    serialized: list[dict[str, Any]] = []

    def modify_document(document: Document) -> None:
        if source == "plain-any":
            document.add_root(Container(child={"nested": [Hidden(code="")]}, code=""))
        serialized.append(document.to_json(deferred=False))

    compiled: set[type[Any]] = set()

    def bundle_models(models: Any) -> str:
        compiled.update(models)
        return "compiled-serialized-session-models"

    monkeypatch.setattr("bokeh.embed.resources.bundle_models", bundle_models)
    app = BokehASGI(Application(FunctionHandler(modify_document)))
    try:
        response = await http_request(app, "/embed.json", headers=[
            (b"bokeh-resource-mode", mode.encode()),
        ])
        [wire] = serialized
        if source == "global-definition":
            definition = next(item for item in wire["defs"] if item["name"] == UnusedDefinition.__qualified_model__)
            assert wire["roots"] == []
            assert definition["properties"][0]["default"]["args"]["entries"][0][1]["$type"] == Hidden.__qualified_model__
        else:
            assert wire["roots"][0]["child"]["entries"][0][1][0]["$type"] == Hidden.__qualified_model__

        assert response_status(response) == 200
        bootstrap = json.loads(response_body(response))
        assert Hidden in compiled
        assert any(asset.get("content") == "compiled-serialized-session-models" for asset in bootstrap["resources"]["assets"])
    finally:
        await app.core.stop()
        Model.clear_extensions()


@pytest.mark.parametrize("mode", ["server", "cdn"])
async def test_embed_delivery_modes_preserve_unused_registered_model_assets(mode: str) -> None:
    url = "https://example.test/future-session-resource.js"

    class FutureCustomJS(CustomJS):
        __javascript__ = [url]

    app = BokehASGI(Application())
    try:
        response = await http_request(app, "/embed.json", headers=[
            (b"bokeh-resource-mode", mode.encode()),
        ])
        assert response_status(response) == 200
        bootstrap = json.loads(response_body(response))
        assert url in [asset.get("url") for asset in bootstrap["resources"]["assets"]]
    finally:
        await app.core.stop()
        Model.clear_extensions()


async def test_embed_bootstrap_cors_matches_websocket_origin_policy() -> None:
    app = BokehASGI(
        Application(),
        extra_websocket_origins=["trusted.example:80"],
    )
    try:
        allowed = await http_request(app, "/embed.json", headers=[
            (b"origin", b"http://trusted.example"),
            (b"access-control-request-headers", b"X-Account"),
        ])
        rejected = await http_request(app, "/embed.json", headers=[
            (b"origin", b"http://evil.example"),
        ])

        assert response_status(allowed) == 200
        assert response_header(allowed, b"access-control-allow-origin") == b"http://trusted.example"
        assert response_header(allowed, b"access-control-allow-headers") == b"X-Account"
        assert response_header(allowed, b"access-control-allow-credentials") == b"true"
        assert response_status(rejected) == 403
        assert response_body(rejected) == b"Origin is not allowed"
        assert len(app.core.get_sessions("/")) == 1
    finally:
        await app.core.stop()


@pytest.mark.parametrize(("allowed_host", "origin", "accepted"), [
    ("[::1]", "http://[::1]", True),
    ("[::1]", "http://[::1]:80", True),
    ("[::1]", "http://[::1]:5006", False),
    ("[::1]", "http://[::2]", False),
    ("[0:0:0:0:0:0:0:1]:5006", "http://[::1]:5006", True),
    ("[::1]:5006", "http://[0:0:0:0:0:0:0:1]:5006", True),
    ("[::1]:5006", "http://[::1]:5007", False),
    ("[::1]:5006", "http://[::2]:5006", False),
    ("[::1]:*", "http://[::1]:5006", True),
    ("trusted.example", "http://trusted.example:5006", False),
])
@pytest.mark.parametrize("method", ["GET", "OPTIONS"])
async def test_embed_ipv6_origin_allowlist(allowed_host: str, origin: str, accepted: bool, method: str) -> None:
    app = BokehASGI(Application(), extra_websocket_origins=[allowed_host])
    try:
        response = await http_request(app, "/embed.json", method=method, headers=[(b"origin", origin.encode())])
        expected_status = (200 if method == "GET" else 204) if accepted else 403
        assert response_status(response) == expected_status
        assert response_header(response, b"access-control-allow-origin") == (origin.encode() if accepted else None)
        assert len(app.core.get_sessions("/")) == (1 if accepted and method == "GET" else 0)
    finally:
        await app.core.stop()


@pytest.mark.parametrize(("allowed_host", "origin", "accepted"), [
    ("[::1]", "http://[::1]", True),
    ("[::1]", "http://[::1]:80", True),
    ("[::1]", "http://[::1]:5006", False),
    ("[::1]", "http://[::2]", False),
    ("[0:0:0:0:0:0:0:1]:5006", "http://[::1]:5006", True),
    ("[::1]:5006", "http://[0:0:0:0:0:0:0:1]:5006", True),
    ("[::1]:5006", "http://[::1]:5007", False),
    ("[::1]:5006", "http://[::2]:5006", False),
    ("[::1]:*", "http://[::1]:5006", True),
    ("trusted.example", "http://trusted.example:5006", False),
])
async def test_websocket_ipv6_origin_allowlist(allowed_host: str, origin: str, accepted: bool) -> None:
    app = BokehASGI(Application(), extra_websocket_origins=[allowed_host])
    token = generate_jwt_token(cast(ID, "ipv6-session"), expiration=300)
    incoming = deque([{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1000}])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost"), (b"origin", origin.encode())],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )
        if accepted:
            assert [event["type"] for event in sent] == ["websocket.accept", "websocket.send"]
            assert "ACK" in sent[1]["text"]
        else:
            assert sent == [{"type": "websocket.close", "code": 1008, "reason": "Origin is not allowed"}]
        assert len(app.core.get_sessions("/")) == (1 if accepted else 0)
    finally:
        await app.core.stop()


@pytest.mark.parametrize("host", ["[::1", "[::1]extra", "[not-ipv6]:5006", "[::1]:xyz", "::1:5006"])
def test_ipv6_origin_allowlist_validation(host: str) -> None:
    with pytest.raises(ValueError):
        BokehASGI(Application(), extra_websocket_origins=[host])


async def test_embed_bootstrap_rejects_resource_policy_before_session_creation() -> None:
    initialized = 0

    def modify_document(doc: Document) -> None:
        nonlocal initialized
        initialized += 1

    app = BokehASGI(
        Application(FunctionHandler(modify_document)),
        extra_websocket_origins=["trusted.example:80"],
    )
    try:
        response = await http_request(app, "/embed.json", headers=[
            (b"origin", b"http://trusted.example"),
            (b"bokeh-resource-mode", b"invalid"),
        ])

        assert response_status(response) == 409
        assert response_header(response, b"access-control-allow-origin") == b"http://trusted.example"
        assert response_header(response, b"cache-control") == b"no-store"
        assert response_header(response, b"pragma") == b"no-cache"
        assert response_header(response, b"x-content-type-options") == b"nosniff"
        assert initialized == 0
        assert not app.core.get_sessions("/")
    finally:
        await app.core.stop()


async def test_embed_bootstrap_extension_paths_preserve_proxy_prefix(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    root_urls = []

    def resolve_extensions(policy, model_types):
        root_urls.append(policy.root_url)
        return policy.resolve(ResourceRequirements())

    monkeypatch.setattr("bokeh.server.asgi.resolve_server_extensions", resolve_extensions)
    app = BokehASGI(Application(), prefix="proxy")
    try:
        response = await http_request(app, "/dashboard/proxy/embed.json", root_path="/dashboard", headers=[
            (b"host", b"backend.internal:5006"),
            (b"bokeh-resource-mode", b"server"),
        ])

        assert response_status(response) == 200
        assert root_urls == ["/dashboard/proxy/"]
        assert json.loads(response_body(response))["resources"]["root_url"] == "/dashboard/proxy"
    finally:
        await app.core.stop()


@pytest.mark.parametrize("mode", ["server", "server-dev"])
async def test_page_hashes_bokehjs_off_loop(mode: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("BOKEH_DEV", raising=False)
    monkeypatch.delenv("BOKEH_MINIFIED", raising=False)
    monkeypatch.setenv("BOKEH_RESOURCES", mode)
    _static._content_version.cache_clear()
    loop_thread = threading.get_ident()
    hash_threads: list[int] = []
    render_page = asgi.server_page_for_session

    def digest(stream: Any, algorithm: str) -> Any:
        hash_threads.append(threading.get_ident())
        return hashlib.file_digest(stream, algorithm)

    def render(*args: Any, **kwargs: Any) -> str:
        assert threading.get_ident() == loop_thread
        assert len(hash_threads) == len(ResourceRequirements.dynamic_server().components)
        return render_page(*args, **kwargs)

    monkeypatch.setattr(_static, "file_digest", digest)
    monkeypatch.setattr(asgi, "server_page_for_session", render)
    app = BokehASGI(Application())
    try:
        pages = await asyncio.gather(http_request(app, "/"), http_request(app, "/"))
        for page in pages:
            assert response_status(page) == 200
            assert response_body(page).count(b"?v=") == len(hash_threads)
        assert loop_thread not in hash_threads
    finally:
        await app.core.stop()


async def test_missing_bokehjs_does_not_prevent_page_rendering(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.delenv("BOKEH_DEV", raising=False)
    monkeypatch.setenv("BOKEH_RESOURCES", "server")
    monkeypatch.setenv("BOKEH_MINIFIED", "yes")
    monkeypatch.setattr(settings, "bokehjs_path", lambda: tmp_path)
    monkeypatch.setattr(logging.getLogger("bokeh"), "propagate", True)
    app = BokehASGI(Application())
    try:
        with caplog.at_level(logging.ERROR, logger="bokeh.server._static"):
            page = await http_request(app, "/")
        assert response_status(page) == 200
        assert b"/static/js/bokeh.min.js" in response_body(page)
        assert b"?v=" not in response_body(page)
        assert any(record.levelname == "ERROR" and "bokeh.min.js" in record.message for record in caplog.records)
    finally:
        await app.core.stop()


@pytest.mark.parametrize("mode, filename", [("server", "bokeh.min.js"), ("server-dev", "bokeh.js")])
async def test_static_resource_versions(mode: str, filename: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """The mounted page and the file validator must use the same version as Tornado (#16053)."""
    monkeypatch.delenv("BOKEH_DEV", raising=False)
    monkeypatch.delenv("BOKEH_MINIFIED", raising=False)
    monkeypatch.setenv("BOKEH_RESOURCES", mode)
    app = BokehASGI(Application(), prefix="/pre")
    try:
        page = await http_request(app, "/mount/pre/", root_path="/mount")
        path = StaticHandler.append_version(f"js/{filename}")
        assert f"/mount/pre/static/{path}".encode() in response_body(page)
        version = path.partition("?v=")[2]
        assert version
        head = await http_request(app, f"/pre/static/js/{filename}", method="HEAD", query={"v": version})
        assert response_header(head, b"etag") == f'"{version}"'.encode()
        assert response_header(head, b"cache-control") == b"max-age=315360000"

        resources = app.core.resources(absolute_url="https://example.org", root_path="/mount")
        assert resources.root_url == "https://example.org/mount/pre/"
        assert resources.path_versioner is not None
        assert resources.path_versioner(f"js/{filename}") == path

        monkeypatch.setenv("BOKEH_RESOURCES", "absolute")
        assert app.core.resources().path_versioner is None

        monkeypatch.setenv("BOKEH_RESOURCES", mode)
        monkeypatch.setenv("BOKEH_DEV", "yes")
        dev = await http_request(app, "/mount/pre/", root_path="/mount")
        assert b"/mount/pre/static/js/bokeh.js" in response_body(dev)
        assert b"?v=" not in response_body(dev)
        script = await http_request(app, "/pre/static/js/bokeh.js")
        assert response_status(script) == 200
        assert response_header(script, b"cache-control") is None
        assert response_header(script, b"expires") is None
        etag = response_header(script, b"etag")
        assert etag is not None
        cached = await http_request(app, "/pre/static/js/bokeh.js", headers=[(b"if-none-match", etag)])
        assert response_status(cached) == 304
        assert response_header(cached, b"cache-control") is None
        assert response_header(cached, b"expires") is None
    finally:
        await app.core.stop()


@pytest.mark.parametrize("method", ["GET", "HEAD"])
@pytest.mark.parametrize("path", ["/app/static/file.txt", "/static/extensions/example/file.txt"])
async def test_static_cache_validation(method: str, path: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    file = tmp_path / "file.txt"
    file.write_bytes(b"first")
    monkeypatch.setitem(extension_dirs, "example", tmp_path)
    application = Application()
    app = BokehASGI({"/app": application})
    application._static_path = str(tmp_path)
    try:
        response = await http_request(app, path, method=method, query={"other": "v"})
        etag = response_header(response, b"etag")
        modified = response_header(response, b"last-modified")
        assert etag == f'"{hashlib.sha512(b"first").hexdigest()}"'.encode()
        assert modified == formatdate(file.stat().st_mtime, usegmt=True).encode()
        assert response_header(response, b"cache-control") is None
        assert response_header(response, b"expires") is None

        for header in [
            (b"if-none-match", etag),
            (b"if-none-match", b'"old", W/' + etag),
            (b"if-none-match", b"*"),
            (b"if-modified-since", modified),
            (b"if-modified-since", modified.replace(b"GMT", b"-0000")),
        ]:
            cached = await http_request(app, path, method=method, headers=[header], query={"v": "1"})
            assert response_status(cached) == 304
            assert response_body(cached) == b""
            assert response_header(cached, b"content-length") is None
            assert response_header(cached, b"content-type") is None
            assert response_header(cached, b"etag") == etag
            assert response_header(cached, b"last-modified") == modified
            assert response_header(cached, b"cache-control") == b"max-age=315360000"
            expires = response_header(cached, b"expires")
            assert expires is not None
            assert parsedate_to_datetime(expires.decode()) > parsedate_to_datetime(modified.decode())

        for since in [b"invalid", b"Sun, 06 Nov 1994 08:49:37 -0000"]:
            stale = await http_request(app, path, method=method, headers=[(b"if-modified-since", since)])
            assert response_status(stale) == 200

        file.write_bytes(b"second")
        changed = await http_request(app, path, method=method, headers=[
            (b"if-none-match", etag), (b"if-modified-since", b"Sun, 06 Nov 2095 08:49:37 GMT"),
        ])
        assert response_status(changed) == 200
        assert response_header(changed, b"etag") != etag
        assert response_body(changed) == (b"second" if method == "GET" else b"")
    finally:
        await app.core.stop()


@pytest.mark.parametrize("method", ["GET", "HEAD"])
@pytest.mark.parametrize("path", ["/static/file.txt", "/static/extensions/example/file.txt"])
async def test_static_head_keyword(method: str, path: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Subclasses such as PanelASGI pass head instead of the request to the static helpers."""
    class LegacyASGI(BokehASGI):
        async def _global_static(self, route: str, request: ServerRequest, send: Any) -> None:
            head = request.method == "HEAD"
            if route.startswith("/static/extensions/"):
                await self._serve_extension_static(send, route.removeprefix("/static/extensions/"), head=head)
            else:
                await self._serve_static(send, tmp_path, route.removeprefix("/static/"), head=head)

    file = tmp_path / "file.txt"
    file.write_bytes(b"data")
    monkeypatch.setitem(extension_dirs, "example", tmp_path)
    app = LegacyASGI(Application())
    try:
        response = await http_request(app, path, method=method, query={"v": "1"}, headers=[(b"if-none-match", b"*")])
        assert response_status(response) == 200
        assert response_header(response, b"etag") == f'"{hashlib.sha512(b"data").hexdigest()}"'.encode()
        assert response_header(response, b"last-modified") == formatdate(file.stat().st_mtime, usegmt=True).encode()
        assert response_header(response, b"content-type") == b"text/plain"
        assert response_header(response, b"content-length") == b"4"
        assert response_header(response, b"cache-control") is None
        assert response_header(response, b"expires") is None
        assert response_body(response) == (b"data" if method == "GET" else b"")

        file.unlink()
        missing = await http_request(app, path, method=method)
        assert response_status(missing) == 404
        assert response_body(missing) == (b"Not found" if method == "GET" else b"")
    finally:
        await app.core.stop()


async def test_root_application_static_files_stream_and_head_only_stats(tmp_path: Path) -> None:
    content = b"a" * (64*1024 + 1)
    (tmp_path / "artifact.bin").write_bytes(content)
    (tmp_path / "js").mkdir()
    (tmp_path / "js" / "app.js").write_text("globalThis.app_static = true")
    (tmp_path / "js" / "bokeh-custom.js").write_text("globalThis.app_bokeh_custom = true")
    application = Application()
    app = BokehASGI(application)
    application._static_path = str(tmp_path)
    try:
        get = await http_request(app, "/static/artifact.bin")
        head = await http_request(app, "/static/artifact.bin", method="HEAD")
        app_js = await http_request(app, "/static/js/app.js")
        app_bokeh_js = await http_request(app, "/static/js/bokeh-custom.js")
        bokeh_js = await http_request(app, "/static/js/bokeh.min.js")

        assert response_status(get) == 200
        assert response_header(get, b"content-length") == str(len(content)).encode()
        assert response_body(get) == content
        get_bodies = [event for event in get if event["type"] == "http.response.body"]
        assert len(get_bodies) == 3
        assert get_bodies[-1] == {"type": "http.response.body", "body": b""}

        assert response_status(head) == 200
        assert response_header(head, b"content-length") == str(len(content)).encode()
        assert response_body(head) == b""
        assert [event for event in head if event["type"] == "http.response.body"] == [
            {"type": "http.response.body", "body": b""},
        ]
        assert response_status(app_js) == 200
        assert response_body(app_js) == b"globalThis.app_static = true"
        assert response_status(app_bokeh_js) == 200
        assert response_body(app_bokeh_js) == b"globalThis.app_bokeh_custom = true"
        assert response_status(bokeh_js) == 200
        assert b"Bokeh Contributors" in response_body(bokeh_js)
    finally:
        await app.core.stop()


async def test_application_static_reserves_bokeh_assets_and_extensions(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    static = tmp_path / "static"
    extension = tmp_path / "extension"
    (static / "js").mkdir(parents=True)
    extension.mkdir()
    (static / "js" / "app.js").write_text("globalThis.app_static = true")
    (static / "js" / "bokeh.min.js").write_text("not Bokeh")
    (extension / "extension.js").write_text("globalThis.extension = true")
    monkeypatch.setitem(extension_dirs, "example", extension)

    application = Application()
    app = BokehASGI({"/directory": application})
    application._static_path = str(static)
    try:
        app_js = await http_request(app, "/directory/static/js/app.js")
        bokeh_js = await http_request(app, "/directory/static/js/bokeh.min.js")
        extension_js = await http_request(app, "/directory/static/extensions/example/extension.js")

        assert response_body(app_js) == b"globalThis.app_static = true"
        assert b"Bokeh Contributors" in response_body(bokeh_js)
        assert response_body(extension_js) == b"globalThis.extension = true"
    finally:
        await app.core.stop()


async def test_options_only_dispatches_embed_preflight() -> None:
    initialized = 0

    def modify_document(doc: Document) -> None:
        nonlocal initialized
        initialized += 1

    app = BokehASGI(Application(FunctionHandler(modify_document)))
    try:
        document = await http_request(app, "/", method="OPTIONS")
        metadata = await http_request(app, "/metadata", method="OPTIONS")
        static = await http_request(app, "/static/js/bokeh.min.js", method="OPTIONS")
        preflight = await http_request(app, "/embed.json", method="OPTIONS")

        assert [response_status(response) for response in (document, metadata, static)] == [405, 405, 405]
        assert response_header(document, b"allow") == b"GET, HEAD"
        assert response_status(preflight) == 204
        assert response_header(preflight, b"content-length") is None
        assert response_header(preflight, b"content-type") is None
        assert response_header(preflight, b"access-control-allow-methods") == b"GET, HEAD, OPTIONS"
        assert initialized == 0
        assert not app.core.get_sessions("/")
    finally:
        await app.core.stop()


def test_request_preserves_non_utf8_query_bytes() -> None:
    app = BokehASGI(Application())
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "query_string": b"value=%FF&%FF=name&utf8=%C3%A9",
        "headers": [],
    }

    request = app._request(scope)

    assert request.arguments == {
        "value": [b"\xff"],
        "\xff": [b"name"],
        "utf8": [b"\xc3\xa9"],
    }


def test_request_combines_repeated_headers_case_insensitively() -> None:
    app = BokehASGI(Application())
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "query_string": b"",
        "headers": [
            (b"Cookie", b"first=one"),
            (b"cookie", b"second=two"),
            (b"X-Value", b"one"),
            (b"x-value", b"two"),
        ],
    }

    request = app._request(scope)

    assert request.headers["cookie"] == "first=one; second=two"
    assert request.headers["x-value"] == "one, two"
    assert {name: cookie.value for name, cookie in request.cookies.items()} == {
        "first": "one",
        "second": "two",
    }


async def test_auth_policy_redirects_and_propagates_user() -> None:
    authentication_state: list[dict[str, Any]] = []

    def authenticate(request) -> str | None:
        authentication_state.append(dict(request.state))
        if request.headers.get("authorization") == "Bearer secret":
            return "alice"
        return None

    def modify_document(doc) -> None:
        doc.title = doc.session_context.request.user

    policy = AuthPolicy(authenticate, login_url=lambda request: f"/login?next={request.path}", logout_url="/logout")
    app = BokehASGI(Application(FunctionHandler(modify_document)), auth_policy=policy)
    try:
        anonymous = await http_request(app, "/", state={"request_id": "anonymous"})
        authenticated = await http_request(
            app,
            "/",
            headers=[(b"authorization", b"Bearer secret")],
            state={"request_id": "authenticated"},
        )

        assert response_status(anonymous) == 302
        assert response_header(anonymous, b"location") == b"/login?next=/"
        assert response_status(authenticated) == 200
        session = app.core.get_sessions("/")[0]
        session_context = cast(Any, session.document.session_context)
        assert session.document.title == "alice"
        assert session_context.request.user == "alice"
        assert session_context.logout_url == "/logout"
        assert authentication_state == [
            {"request_id": "anonymous"},
            {"request_id": "authenticated"},
        ]
    finally:
        await app.core.stop()


async def test_auth_policy_returns_401_without_login_url() -> None:
    app = BokehASGI(Application(), auth_policy=AuthPolicy(lambda request: None))
    try:
        response = await http_request(app, "/metadata")

        assert response_status(response) == 401
        assert response_body(response) == b"Authentication required"
        assert not app.core.get_sessions("/")
    finally:
        await app.core.stop()


async def test_embed_authentication_failure_has_cors_and_security_headers() -> None:
    app = BokehASGI(
        Application(),
        auth_policy=AuthPolicy(lambda request: None),
        extra_websocket_origins=["trusted.example:80"],
    )
    try:
        response = await http_request(app, "/embed.json", headers=[
            (b"origin", b"http://trusted.example"),
        ])

        assert response_status(response) == 401
        assert response_body(response) == b"Authentication required"
        assert response_header(response, b"access-control-allow-origin") == b"http://trusted.example"
        assert response_header(response, b"cache-control") == b"no-store"
        assert response_header(response, b"pragma") == b"no-cache"
        assert response_header(response, b"x-content-type-options") == b"nosniff"
        assert not app.core.get_sessions("/")
    finally:
        await app.core.stop()


async def test_auth_policy_leaves_static_assets_and_preflight_public() -> None:
    authenticated: list[str] = []

    def authenticate(request) -> None:
        authenticated.append(request.path)
        return None

    app = BokehASGI(Application(), auth_policy=AuthPolicy(authenticate))
    try:
        static = await http_request(app, "/static/js/bokeh.min.js")
        preflight = await http_request(app, "/embed.json", method="OPTIONS")

        assert response_status(static) == 200
        assert response_status(preflight) == 204
        assert authenticated == []
    finally:
        await app.core.stop()


@pytest.mark.free_threading
async def test_slow_document_does_not_block_other_http_requests() -> None:
    started = threading.Event()
    release = threading.Event()

    def slow_document(doc) -> None:
        started.set()
        release.wait()

    app = BokehASGI(
        {
            "/slow": Application(FunctionHandler(slow_document)),
            "/fast": Application(),
        },
    )
    slow = asyncio.create_task(http_request(app, "/slow/"))
    try:
        await asyncio.wait_for(asyncio.to_thread(started.wait), 1)
        fast = await asyncio.wait_for(http_request(app, "/fast/metadata"), 0.2)
        assert response_status(fast) == 200
    finally:
        release.set()
        await slow
        await app.core.stop()


@pytest.mark.free_threading
async def test_stop_waits_for_pending_initialization_before_unload() -> None:
    started = threading.Event()
    release = threading.Event()
    unloaded = threading.Event()

    def slow_document(doc) -> None:
        started.set()
        assert release.wait(timeout=2)

    handler = FunctionHandler(slow_document)
    handler.on_server_unloaded = lambda server_context: unloaded.set()
    app = BokehASGI(Application(handler))
    await app.core.start()
    context = app.core.applications["/"]
    pending = asyncio.create_task(context.create_session_if_needed(ID("session")))

    try:
        await asyncio.wait_for(asyncio.to_thread(started.wait), 1)
        stopping = asyncio.create_task(app.core.stop())
        await asyncio.sleep(0)
        assert not stopping.done()
        assert not unloaded.is_set()
    finally:
        release.set()

    await stopping
    try:
        initialized_session = await pending
    except asyncio.CancelledError:
        pass
    else:
        # Shutdown may reach the pending-session cancellation before or after
        # the worker returns. A session that wins that race must still be
        # destroyed before the unload hook runs.
        assert initialized_session.destroyed
    assert unloaded.is_set()
    assert not list(context.sessions)


async def test_websocket_accepts_bokeh_protocol_and_sends_ack() -> None:
    app = BokehASGI(Application())
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.disconnect", "code": 1000},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost"), (b"origin", b"http://localhost")],
                "client": ("127.0.0.1", 1234),
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        assert sent[0] == {"type": "websocket.accept", "subprotocol": "bokeh"}
        fragments = [event["text"] for event in sent if event["type"] == "websocket.send"]
        assert len(fragments) == 1
        assert json.loads(fragments[0])["header"]["msgtype"] == "ACK"
        assert app.core.get_sessions("/")[0].connection_count == 0
    finally:
        await app.core.stop()


async def test_websocket_accepts_reverse_proxy_scope() -> None:
    app = BokehASGI({"/plot": Application()})
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.disconnect", "code": 1000},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "wss",
                "path": "/services/bokeh/plot/ws",
                "root_path": "/services/bokeh",
                "query_string": b"",
                "headers": [
                    (b"host", b"plots.example.com"),
                    (b"origin", b"https://plots.example.com"),
                ],
                "client": ("192.0.2.10", 1234),
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        assert sent[0] == {"type": "websocket.accept", "subprotocol": "bokeh"}
        session = app.core.get_sessions("/plot")[0]
        request = cast(Any, session.document.session_context).request
        assert request.host == "plots.example.com"
        assert request.headers["origin"] == "https://plots.example.com"
        assert request.root_path == "/services/bokeh"
    finally:
        await app.core.stop()


async def test_websocket_auth_policy_rejects_anonymous_user() -> None:
    app = BokehASGI(Application(), auth_policy=AuthPolicy(lambda request: None))
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return {"type": "websocket.connect"}

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        assert sent == [{
            "type": "websocket.close",
            "code": 1008,
            "reason": "Authentication required",
        }]
        assert not app.core.get_sessions("/")
    finally:
        await app.core.stop()


async def test_websocket_auth_policy_uses_asgi_scope_user() -> None:
    policy = AuthPolicy(lambda request: request.user if request.user == "alice" else None)
    app = BokehASGI(Application(), auth_policy=policy)
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.disconnect", "code": 1000},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
                "user": "alice",
            },
            receive,
            send,
        )

        assert sent[0] == {"type": "websocket.accept", "subprotocol": "bokeh"}
        session = app.core.get_sessions("/")[0]
        session_context = cast(Any, session.document.session_context)
        assert session_context.request.user == "alice"
    finally:
        await app.core.stop()


async def test_websocket_handles_pull_document_round_trip() -> None:
    app = BokehASGI(Application())
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    request = pull_doc_req()
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.receive", "text": request.envelope_json},
        {"type": "websocket.disconnect", "code": 1000},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        message_types = [
            value["header"]["msgtype"]
            for event in sent
            if event["type"] == "websocket.send"
            if (value := json.loads(event["text"])) and "header" in value
        ]
        assert message_types == ["ACK", "PULL-DOC-REPLY"]
        ack_event = next(
            json.loads(event["text"])
            for event in sent
            if event["type"] == "websocket.send"
        )
        assert ack_event["content"] == {}
    finally:
        await app.core.stop()

async def test_websocket_reconstructs_client_state_on_a_fresh_server() -> None:
    def modify_document(doc: Document) -> None:
        doc.add_root(Div(text="fresh"))

    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    source = BokehASGI(
        Application(FunctionHandler(modify_document)),
        client_session_reconstruction=True,
    )
    await source.core.start()
    source_session = await source.core.applications["/"].create_session_if_needed("session")
    def update_source() -> None:
        cast(Div, source_session.document.roots[0]).text = "client state"
        source_session.document.title = "Reconstructed"
    await source_session.with_document_locked(update_source)
    snapshot = reconstruct_doc(source_session.document)
    await source.core.stop()

    target = BokehASGI(
        Application(FunctionHandler(modify_document)),
        client_session_reconstruction=True,
    )
    incoming: deque[dict[str, Any]] = deque([{"type": "websocket.connect"}])
    for message in (snapshot, pull_doc_req(), reconstruct_complete()):
        for fragment, binary in message.fragments():
            incoming.append({"type": "websocket.receive", "bytes" if binary else "text": fragment})
    incoming.append({"type": "websocket.disconnect", "code": 1000})
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await target(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"bokeh-reconnect=true",
                "headers": [(b"host", b"localhost"), (b"origin", b"http://localhost")],
                "client": ("127.0.0.1", 1234),
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        receiver = Receiver()
        messages: list[Message[Any]] = []
        for event in sent:
            if event["type"] != "websocket.send":
                continue
            fragment = event.get("bytes", event.get("text"))
            if (message := receiver.consume(fragment)) is not None:
                messages.append(message)

        assert [message.msgtype for message in messages] == [
            "ACK", "OK", "PULL-DOC-REPLY", "OK",
        ]
        assert messages[0].content["session_reconstruction"] is True
        session = target.core.get_sessions("/")[0]
        assert cast(Div, session.document.roots[0]).text == "client state"
        assert session.document.title == "Reconstructed"
        assert not session.reconstruction_in_progress
        assert session._session_callbacks_started
    finally:
        await target.core.stop()


async def test_websocket_application_reconstruction_error_recovers_with_decline() -> None:
    def source_document(doc: Document) -> None:
        doc.add_root(Div(text="fresh"))

    source = BokehASGI(Application(FunctionHandler(source_document)), client_session_reconstruction=True)
    await source.core.start()
    source_session = await source.core.applications["/"].create_session_if_needed("session")
    await source_session.with_document_locked(lambda: setattr(source_session.document.roots[0], "text", "client"))
    snapshot = reconstruct_doc(source_session.document)
    await source.core.stop()

    def target_document(doc: Document) -> None:
        div = Div(text="fresh")

        def fail_on_restore(attr: str, old: str, new: str) -> None:
            raise RuntimeError("application callback failed")

        div.on_change("text", fail_on_restore)
        doc.add_root(div)

    target = BokehASGI(Application(FunctionHandler(target_document)), client_session_reconstruction=True)
    token = generate_jwt_token(cast(ID, "session"), expiration=300)

    async def exchange(messages: list[Message[Any]]) -> list[Message[Any]]:
        incoming: deque[dict[str, Any]] = deque([{"type": "websocket.connect"}])
        for message in messages:
            for fragment, binary in message.fragments():
                incoming.append({"type": "websocket.receive", "bytes" if binary else "text": fragment})
        incoming.append({"type": "websocket.disconnect", "code": 1000})
        sent: list[dict[str, Any]] = []

        async def receive() -> dict[str, Any]:
            return incoming.popleft()

        async def send(event: dict[str, Any]) -> None:
            sent.append(event)

        await target({
            "type": "websocket", "asgi": {"version": "3.0", "spec_version": "2.3"},
            "scheme": "ws", "path": "/ws", "root_path": "", "query_string": b"bokeh-reconnect=true",
            "headers": [(b"host", b"localhost")], "subprotocols": ["bokeh", token],
        }, receive, send)

        receiver = Receiver()
        replies: list[Message[Any]] = []
        for event in sent:
            if event["type"] == "websocket.send":
                if (reply := receiver.consume(event.get("bytes", event.get("text")))) is not None:
                    replies.append(reply)
        return replies

    try:
        failed = await exchange([snapshot])
        assert [message.msgtype for message in failed] == ["ACK", "ERROR"]
        assert failed[-1].content["reconstruction_code"] == "application_error"
        assert failed[-1].content["reconstruction_fallback"] is False
        previous = target.core.get_sessions("/")[0]
        assert previous.expiration_requested

        recovered = await exchange([reconstruct_decline(), pull_doc_req(), reconstruct_complete()])
        assert [message.msgtype for message in recovered] == ["ACK", "OK", "PULL-DOC-REPLY", "OK"]
        current = target.core.get_sessions("/")[0]
        assert current is not previous
        assert cast(Div, current.document.roots[0]).text == "fresh"
        assert current._session_callbacks_started
    finally:
        await target.core.stop()


async def test_websocket_reconstructs_full_plot_with_binary_source() -> None:
    def modify_document(doc: Document) -> None:
        source = ColumnDataSource(data={"x": np.array([1.0, 2.0]), "y": np.array([3.0, 4.0])})
        plot = figure(title="Fresh plot")
        plot.scatter("x", "y", source=source)
        doc.add_root(plot)

    token = generate_jwt_token(cast(ID, "plot-session"), expiration=300)
    source = BokehASGI(Application(FunctionHandler(modify_document)), client_session_reconstruction=True)
    await source.core.start()
    source_session = await source.core.applications["/"].create_session_if_needed("plot-session")

    def update_source() -> None:
        plot = source_session.document.roots[0]
        plot.title.text = "Restored plot"
        renderer = plot.renderers[0]
        renderer.data_source.data = {"x": np.array([10.0, 20.0]), "y": np.array([30.0, 40.0])}

    await source_session.with_document_locked(update_source)
    snapshot = reconstruct_doc(source_session.document)
    assert snapshot.buffers
    await source.core.stop()

    target = BokehASGI(Application(FunctionHandler(modify_document)), client_session_reconstruction=True)
    incoming: deque[dict[str, Any]] = deque([{"type": "websocket.connect"}])
    for message in (snapshot, pull_doc_req(), reconstruct_complete()):
        for fragment, binary in message.fragments():
            incoming.append({"type": "websocket.receive", "bytes" if binary else "text": fragment})
    incoming.append({"type": "websocket.disconnect", "code": 1000})
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await target({
            "type": "websocket", "asgi": {"version": "3.0", "spec_version": "2.3"},
            "scheme": "ws", "path": "/ws", "root_path": "", "query_string": b"bokeh-reconnect=true",
            "headers": [(b"host", b"localhost")], "subprotocols": ["bokeh", token],
        }, receive, send)

        receiver = Receiver()
        replies = []
        for event in sent:
            if event["type"] == "websocket.send":
                if (reply := receiver.consume(event.get("bytes", event.get("text")))) is not None:
                    replies.append(reply)
        assert [reply.msgtype for reply in replies] == ["ACK", "OK", "PULL-DOC-REPLY", "OK"]
        restored = target.core.get_sessions("/")[0].document.roots[0]
        assert restored.title.text == "Restored plot"
        data = restored.renderers[0].data_source.data
        assert np.array_equal(data["x"], [10.0, 20.0])
        assert np.array_equal(data["y"], [30.0, 40.0])
    finally:
        await target.core.stop()

async def test_websocket_reconnect_to_existing_session_does_not_reconstruct() -> None:
    app = BokehASGI(Application(), client_session_reconstruction=True)
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    await app.core.start()
    await app.core.applications["/"].create_session_if_needed("session")
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.disconnect", "code": 1000},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"bokeh-reconnect=true",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        [ack_envelope] = [
            json.loads(event["text"])
            for event in sent
            if event["type"] == "websocket.send"
        ]
        assert set(ack_envelope["content"]) == {"session_token", "reconstruction_enabled"}
        assert ack_envelope["content"]["reconstruction_enabled"] is True
        assert get_session_id(ack_envelope["content"]["session_token"]) == "session"
    finally:
        await app.core.stop()


async def test_websocket_reconstruction_limit_falls_back_to_fresh_session() -> None:
    app = BokehASGI(Application(), client_session_reconstruction=True, session_reconstruction_max_concurrent=1)
    await app.core.start()
    context = app.core.applications["/"]
    first = await context.create_session_if_needed("first", reconstruct=True)
    assert first.reconstruction_pending
    token = generate_jwt_token(cast(ID, "second"), expiration=300)
    incoming = deque([{"type": "websocket.connect"}, {"type": "websocket.disconnect", "code": 1000}])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app({
            "type": "websocket", "asgi": {"version": "3.0"}, "scheme": "ws",
            "path": "/ws", "root_path": "", "query_string": b"bokeh-reconnect=true",
            "headers": [(b"host", b"localhost")], "subprotocols": ["bokeh", token],
        }, receive, send)
        assert sent[0] == {"type": "websocket.accept", "subprotocol": "bokeh"}
        [ack] = [json.loads(event["text"]) for event in sent if event["type"] == "websocket.send"]
        assert ack["header"]["msgtype"] == "ACK"
        assert set(ack["content"]) == {"session_token", "reconstruction_enabled", "reconstruction_code"}
        assert ack["content"]["reconstruction_code"] == "resource_limit"
        assert ack["content"]["reconstruction_enabled"] is True
        assert get_session_id(ack["content"]["session_token"]) == "second"
        assert not context.get_session("second").reconstruction_in_progress
    finally:
        await app.core.stop()


async def test_websocket_reclaim_limit_falls_back_before_snapshot() -> None:
    app = BokehASGI(Application(), client_session_reconstruction=True, session_reconstruction_max_concurrent=1)
    await app.core.start()
    context = app.core.applications["/"]
    first = await context.create_session_if_needed("first", reconstruct=True)
    disconnected = cast(Any, object())
    assert first.claim_reconstruction(disconnected)
    first.unsubscribe(disconnected)
    assert first.reconstruction_pending
    assert not first._session_callbacks_started
    second = await context.create_session_if_needed("second", reconstruct=True)
    assert second.reconstruction_pending

    token = generate_jwt_token(cast(ID, "first"), expiration=300)
    request = pull_doc_req()
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.receive", "text": request.envelope_json},
        {"type": "websocket.disconnect", "code": 1000},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app({
            "type": "websocket", "asgi": {"version": "3.0"}, "scheme": "ws",
            "path": "/ws", "root_path": "", "query_string": b"bokeh-reconnect=true",
            "headers": [(b"host", b"localhost")], "subprotocols": ["bokeh", token],
        }, receive, send)
        receiver = Receiver()
        messages: list[Message[Any]] = []
        for event in sent:
            if event["type"] == "websocket.send":
                if (message := receiver.consume(event.get("bytes", event.get("text")))) is not None:
                    messages.append(message)
        assert [message.msgtype for message in messages] == ["ACK", "PULL-DOC-REPLY"]
        assert set(messages[0].content) == {"session_token", "reconstruction_enabled", "reconstruction_code"}
        assert messages[0].content["reconstruction_code"] == "resource_limit"
        assert messages[0].content["reconstruction_enabled"] is True
        assert get_session_id(messages[0].content["session_token"]) == "first"
        assert not first.reconstruction_in_progress
        assert first._session_callbacks_started
        assert not first.document.session_context.reconstructing
        assert second.reconstruction_pending
    finally:
        await app.core.stop()


async def test_websocket_pull_document_sends_ordered_binary_buffers() -> None:
    def modify_document(doc: Document) -> None:
        doc.add_root(ColumnDataSource(data={
            "first": np.arange(16, dtype=np.float64),
            "second": np.arange(16, dtype=np.int32),
        }))

    app = BokehASGI(Application(FunctionHandler(modify_document)))
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    request = pull_doc_req()
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.receive", "text": request.envelope_json},
        {"type": "websocket.disconnect", "code": 1000},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        receiver = Receiver()
        messages: list[Message[Any]] = []
        frames = [event for event in sent if event["type"] == "websocket.send"]
        for event in frames:
            fragment = event.get("bytes", event.get("text"))
            message = receiver.consume(fragment)
            if message is not None:
                messages.append(message)

        assert [message.msgtype for message in messages] == ["ACK", "PULL-DOC-REPLY"]
        assert len(messages[1].buffers) == 2
        assert ["bytes" in event for event in frames] == [False, False, True, True]
    finally:
        await app.core.stop()


async def test_asgi_transport_sends_message_fragments_atomically() -> None:
    sent: list[dict[str, Any]] = []
    first_fragment = asyncio.Event()
    release_first = asyncio.Event()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)
        if len(sent) == 1:
            first_fragment.set()
            await release_first.wait()

    transport = _ASGIWebSocketTransport(send, supports_close_reason=True)
    first = Message(
        Message.create_header("PATCH-DOC"),
        {},
        [Buffer(ID("first"), b"first-payload")],
    )
    second = Message(
        Message.create_header("PATCH-DOC"),
        {},
        [Buffer(ID("second"), b"second-payload")],
    )

    first_send = asyncio.create_task(transport.send_message(first))
    await first_fragment.wait()
    second_send = asyncio.create_task(transport.send_message(second))
    await asyncio.sleep(0)
    release_first.set()
    await asyncio.gather(first_send, second_send)

    assert ["bytes" in event for event in sent] == [False, True, False, True]
    assert sent[1]["bytes"] == b"first-payload"
    assert sent[3]["bytes"] == b"second-payload"


async def test_asgi_transport_close_waits_for_an_in_flight_message() -> None:
    sent: list[dict[str, Any]] = []
    first_fragment = asyncio.Event()
    release_first = asyncio.Event()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)
        if len(sent) == 1:
            first_fragment.set()
            await release_first.wait()

    transport = _ASGIWebSocketTransport(send, supports_close_reason=True)
    message = Message(
        Message.create_header("PATCH-DOC"),
        {},
        [Buffer(ID("payload"), b"payload")],
    )

    sending = asyncio.create_task(transport.send_message(message))
    await first_fragment.wait()
    closing = asyncio.create_task(transport.close(1001, "finished"))
    await asyncio.sleep(0)
    assert not closing.done()

    release_first.set()
    await asyncio.gather(sending, closing)
    await transport.send_message(message)

    assert [event["type"] for event in sent] == ["websocket.send", "websocket.send", "websocket.close"]
    assert sent[-1] == {"type": "websocket.close", "code": 1001, "reason": "finished"}


async def test_websocket_malformed_framing_closes_with_protocol_error() -> None:
    app = BokehASGI(Application())
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.receive", "bytes": b"not-an-envelope"},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        close = next(event for event in sent if event["type"] == "websocket.close")
        assert close["code"] == 1002
        assert "expected text fragment" in close["reason"]
    finally:
        await app.core.stop()


async def test_websocket_rejects_missing_token() -> None:
    app = BokehASGI(Application())
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return {"type": "websocket.connect"}

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh"],
            },
            receive,
            send,
        )
        assert sent == [{
            "type": "websocket.close",
            "code": 1002,
            "reason": "Bokeh subprotocol and token required",
        }]
    finally:
        await app.core.stop()


@pytest.mark.parametrize(("token", "session_id"), [
    pytest.param("garbage", None, id="garbage"),
    pytest.param("e30=", None, id="empty-object"),
    pytest.param("W10=", None, id="empty-array"),
    pytest.param(None, "", id="empty-session-id"),
    pytest.param(None, 1, id="non-string-session-id"),
])
async def test_websocket_rejects_malformed_token(token: str | None, session_id: str | int | None) -> None:
    if token is None:
        assert session_id is not None
        token = generate_jwt_token(cast(ID, session_id), expiration=300)

    app = BokehASGI(Application())
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return {"type": "websocket.connect"}

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        assert sent == [{
            "type": "websocket.close",
            "code": 1008,
            "reason": "Invalid or expired token",
        }]
    finally:
        await app.core.stop()


async def test_websocket_waits_for_connect_and_gates_close_reason() -> None:
    app = BokehASGI(Application())
    connect_received = False
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        nonlocal connect_received
        connect_received = True
        return {"type": "websocket.connect"}

    async def send(event: dict[str, Any]) -> None:
        assert connect_received
        sent.append(event)

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.0"},
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh"],
            },
            receive,
            send,
        )

        assert sent == [{"type": "websocket.close", "code": 1002}]
    finally:
        await app.core.stop()


async def test_websocket_send_oserror_is_treated_as_disconnect() -> None:
    app = BokehASGI(Application())
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    incoming = deque([
        {"type": "websocket.connect"},
        {"type": "websocket.disconnect", "code": 1001},
    ])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)
        if event["type"] == "websocket.send":
            raise OSError("peer disconnected")

    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.4"},
                "path": "/ws",
                "root_path": "",
                "query_string": b"",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        assert [event["type"] for event in sent] == ["websocket.accept", "websocket.send"]
        assert not app.core._clients
        assert app.core.get_sessions("/")[0].connection_count == 0
    finally:
        await app.core.stop()


async def test_websocket_disconnect_after_core_stop_does_not_reuse_detached_session() -> None:
    app = BokehASGI(
        Application(),
        client_session_reconstruction=True,
        session_token_expiration=1,
    )
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    incoming: asyncio.Queue[dict[str, Any]] = asyncio.Queue()
    await incoming.put({"type": "websocket.connect"})
    connected = asyncio.Event()

    async def receive() -> dict[str, Any]:
        return await incoming.get()

    async def send(event: dict[str, Any]) -> None:
        if event["type"] == "websocket.send":
            connected.set()

    task = asyncio.create_task(app(
        {
            "type": "websocket",
            "asgi": {"version": "3.0", "spec_version": "2.4"},
            "path": "/ws",
            "root_path": "",
            "query_string": b"",
            "headers": [(b"host", b"localhost")],
            "subprotocols": ["bokeh", token],
        },
        receive,
        send,
    ))

    await asyncio.wait_for(connected.wait(), 1)
    connection = next(iter(app.core._clients))
    assert getattr(connection, "_session") is not None
    await app.core.stop()
    assert getattr(connection, "_session") is None
    assert not app.core._clients
    await asyncio.sleep(0.5)
    await incoming.put({"type": "websocket.disconnect", "code": 1001})
    await asyncio.wait_for(task, 1)


async def test_websocket_reconstruction_rejects_aggregate_snapshot_over_limit() -> None:
    app = BokehASGI(
        Application(),
        client_session_reconstruction=True,
        session_reconstruction_max_bytes=1,
    )
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    snapshot = reconstruct_doc(Document())
    incoming: deque[dict[str, Any]] = deque([{"type": "websocket.connect"}])
    for fragment, binary in snapshot.fragments():
        incoming.append({"type": "websocket.receive", "bytes" if binary else "text": fragment})
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return incoming.popleft()

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    await app.core.start()
    try:
        await app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"bokeh-reconnect=true",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        )

        assert any(event.get("code") == 1009 for event in sent if event["type"] == "websocket.close")
        session = app.core.get_sessions("/")[0]
        assert not session.expiration_blocked
        assert session.reconstruction_pending
        assert not app.core._clients
    finally:
        await app.core.stop()


async def test_websocket_reconstruction_timeout_releases_unsubscribed_claim() -> None:
    app = BokehASGI(
        Application(),
        client_session_reconstruction=True,
        session_reconstruction_timeout_seconds=0.01,
    )
    token = generate_jwt_token(cast(ID, "session"), expiration=300)
    first = True
    never = asyncio.Event()
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        nonlocal first
        if first:
            first = False
            return {"type": "websocket.connect"}
        await never.wait()
        raise AssertionError("unreachable")

    async def send(event: dict[str, Any]) -> None:
        sent.append(event)

    await app.core.start()
    try:
        await asyncio.wait_for(app(
            {
                "type": "websocket",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "scheme": "ws",
                "path": "/ws",
                "root_path": "",
                "query_string": b"bokeh-reconnect=true",
                "headers": [(b"host", b"localhost")],
                "subprotocols": ["bokeh", token],
            },
            receive,
            send,
        ), 1)

        assert any(event.get("code") == 4000 for event in sent if event["type"] == "websocket.close")
        session = app.core.get_sessions("/")[0]
        assert not session.expiration_blocked
        assert not app.core._clients
    finally:
        await app.core.stop()
