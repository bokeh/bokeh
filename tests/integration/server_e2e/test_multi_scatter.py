from __future__ import annotations

import os

import pytest

from bokeh.application import Application
from bokeh.application.handlers.function import FunctionHandler
from bokeh.document import Document
from bokeh.models import (
    ColumnDataSource,
    Div,
    PolyDrawTool,
    PolyEditTool,
)
from bokeh.plotting import figure
from tests.support.plugins.managed_server_loop import MSL

playwright = pytest.importorskip("playwright.async_api")

pytestmark = pytest.mark.skipif(
    os.environ.get("BOKEH_SERVER_E2E") != "1",
    reason="requires built BokehJS and an explicit server E2E run",
)


async def _wait_for_mount(page) -> None:
    await page.wait_for_function('''() => {
        const target = document.querySelector('[data-bokeh-document-target], [data-bokeh-root]')
        return target?.bokehMount != null || target?.bokehMountError != null
    }''')
    await page.evaluate('''() =>
        document.querySelector('[data-bokeh-document-target], [data-bokeh-root]').bokehMount.ready
    ''')


@pytest.mark.parametrize("backend", ["canvas", "webgl"])
async def test_multi_scatter_edit_round_trip(ManagedServerLoop: MSL, backend: str) -> None:
    def modify_document(document: Document) -> None:
        source = ColumnDataSource(name="groups", data=dict(xs=[[2, 4]], ys=[[3, 5]], name=["group"]))
        status = Div(name="status", text="ready")
        plot = figure(name="plot", width=400, height=350, x_range=(0, 10), y_range=(0, 10),
                      output_backend=backend, tools="")
        renderer = plot.multi_scatter(source=source, size=20, name="points")
        vertices = plot.scatter([], [], size=10)
        edit = PolyEditTool(name="edit", renderers=[renderer], vertex_renderer=vertices)
        draw = PolyDrawTool(name="draw", renderers=[renderer], default_overrides=dict(name="new group"))
        plot.add_tools(edit, draw)
        plot.toolbar.active_multi = edit

        def acknowledge(attr, old, new) -> None:
            rows = source.data["xs"]
            names = source.data["name"]
            if len(rows) == 2 and names == ["group", "new group"]:
                status.text = "Python received drawn feature"
            elif len(rows) == 1 and names == ["new group"]:
                status.text = "Python received deleted feature"
            elif len(rows) == 1 and names == ["group"]:
                points = [list(point) for point in zip(source.data["xs"][0], source.data["ys"][0])]
                if points[1][:2] != [4, 5]:
                    status.text = "Python received member edit"

        source.on_change("data", acknowledge)
        document.add_root(plot)
        document.add_root(status)

    with ManagedServerLoop(Application(FunctionHandler(modify_document)), address="127.0.0.1") as server:
        async with playwright.async_playwright() as manager:
            browser = await manager.chromium.launch()
            page = await browser.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                await page.goto(f"http://localhost:{server.port}/", wait_until="domcontentloaded")
                await _wait_for_mount(page)
                await page.evaluate('''async () => {
                    const doc = Bokeh.documents[0]
                    const edit = doc.get_model_by_name("edit")
                    const tool = doc.views_manager.get_one(edit)
                    const plot = doc.views_manager.get_one(doc.get_model_by_name("plot"))
                    const event = (x, y) => ({sx: plot.frame.x_scale.compute(x), sy: plot.frame.y_scale.compute(y),
                        modifiers: {shift: false, ctrl: false, alt: false}})
                    tool._press(event(2, 3))
                    await plot.ready
                    const vertices = edit.vertex_renderer.data_source
                    vertices.selected.indices = [1]
                    tool._pan_start(event(4, 5))
                    tool._pan(event(5, 6))
                    tool._pan_end(event(5, 6))
                    await plot.ready
                }''')
                await page.get_by_text("Python received member edit", exact=True).wait_for(state="visible")
                result = await page.evaluate('''() => {
                    const doc = Bokeh.documents[0]
                    const source = doc.get_model_by_name("groups")
                    const glyph = doc.views_manager.get_one(doc.get_model_by_name("points")).glyph
                    return {points: source.data.xs[0].map((x, i) => [x, source.data.ys[0][i]]),
                        xs: Array.from(glyph.xs.get(0)),
                        selected: source.selected.indices, length: source.length}
                }''')
                assert result["length"] == 1
                assert result["points"][1] == pytest.approx([5, 6])
                assert result["xs"] == pytest.approx([2, 5])
                await page.evaluate('''async () => {
                    const doc = Bokeh.documents[0]
                    const draw = doc.get_model_by_name("draw")
                    const tool = doc.views_manager.get_one(draw)
                    const plot = doc.views_manager.get_one(doc.get_model_by_name("plot"))
                    plot.model.toolbar.active_multi = draw
                    const event = (x, y) => ({sx: plot.frame.x_scale.compute(x), sy: plot.frame.y_scale.compute(y),
                        modifiers: {shift: false, ctrl: false, alt: false}})
                    tool._press(event(6, 2))
                    tool._tap(event(7, 2))
                    tool._press(event(8, 2))
                    await plot.ready
                }''')
                await page.get_by_text("Python received drawn feature", exact=True).wait_for(state="visible")
                await page.evaluate('''() => {
                    const doc = Bokeh.documents[0]
                    const source = doc.get_model_by_name("groups")
                    source.selected.indices = [0]
                    doc.views_manager.get_one(doc.get_model_by_name("draw"))._keyup({key: "Backspace"})
                }''')
                await page.get_by_text("Python received deleted feature", exact=True).wait_for(state="visible")
                assert errors == []
            finally:
                await browser.close()


@pytest.mark.parametrize("rapid", [False, True])
@pytest.mark.parametrize("trim", [False, True])
@pytest.mark.parametrize("backend", ["canvas", "webgl"])
async def test_multi_scatter_draw_survives_server_coordinate_echo(ManagedServerLoop: MSL, backend: str, trim: bool, rapid: bool) -> None:
    def modify_document(document: Document) -> None:
        source = ColumnDataSource(name="groups", data=dict(xs=[[1, 2]], ys=[[1, 2]], name=["group"]))
        status = Div(name="status", text="ready")
        plot = figure(name="plot", width=400, height=350, x_range=(0, 10), y_range=(0, 10),
                      output_backend=backend, tools="")
        renderer = plot.multi_scatter(source=source, size=20, name="points")
        draw = PolyDrawTool(name="draw", renderers=[renderer])
        plot.add_tools(draw)
        plot.toolbar.active_multi = draw

        def echo_coordinates(attr, old, new) -> None:
            if len(new["xs"]) == 2 and "echoed" not in new:
                data = {name: values[1:] if trim else values for name, values in new.items()}
                source.data = {**data, "echoed": [True] if trim else [False, True]}
                status.text = "coordinates echoed"
            elif "echoed" in new:
                index = 0 if trim else 1
                if (list(new["xs"][index]) == pytest.approx([4, 4.5, 5, 6, 7] if rapid else [4, 6, 7]) and
                        list(new["ys"][index]) == pytest.approx([6, 6.5, 7, 8, 8] if rapid else [6, 8, 8])):
                    status.text = "Python received continued drawing"

        source.on_change("data", echo_coordinates)
        document.add_root(plot)
        document.add_root(status)

    with ManagedServerLoop(Application(FunctionHandler(modify_document)), address="127.0.0.1") as server:
        async with playwright.async_playwright() as manager:
            browser = await manager.chromium.launch()
            page = await browser.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                await page.goto(f"http://localhost:{server.port}/", wait_until="domcontentloaded")
                await _wait_for_mount(page)
                await page.evaluate('''(rapid) => {
                    const doc = Bokeh.documents[0]
                    const plot = doc.views_manager.get_one(doc.get_model_by_name("plot"))
                    const draw = doc.views_manager.get_one(doc.get_model_by_name("draw"))
                    const event = (x, y) => ({sx: plot.frame.x_scale.compute(x), sy: plot.frame.y_scale.compute(y),
                        modifiers: {shift: false, ctrl: false, alt: false}})
                    draw._press(event(4, 6))
                    if (rapid) {
                        draw._tap(event(4.5, 6.5))
                        draw._tap(event(5, 7))
                    }
                    draw._move(event(5, 7))
                }''', rapid)
                await page.get_by_text("coordinates echoed", exact=True).wait_for(state="visible")
                result = await page.evaluate('''(index) => {
                    const doc = Bokeh.documents[0]
                    const source = doc.get_model_by_name("groups")
                    return {drawing: doc.views_manager.get_one(doc.get_model_by_name("draw"))._drawing,
                        xs: source.data.xs[index], ys: source.data.ys[index], echoed: source.data.echoed}
                }''', 0 if trim else 1)
                expected_echoed = [True] if trim else [False, True]
                assert result == dict(drawing=True, xs=pytest.approx([4, 4.5, 5, 5] if rapid else [4, 5]),
                                     ys=pytest.approx([6, 6.5, 7, 7] if rapid else [6, 7]), echoed=expected_echoed)
                await page.evaluate('''async () => {
                    const doc = Bokeh.documents[0]
                    const plot = doc.views_manager.get_one(doc.get_model_by_name("plot"))
                    const draw = doc.views_manager.get_one(doc.get_model_by_name("draw"))
                    const event = (x, y) => ({sx: plot.frame.x_scale.compute(x), sy: plot.frame.y_scale.compute(y),
                        modifiers: {shift: false, ctrl: false, alt: false}})
                    draw._tap(event(6, 8))
                    draw._press(event(7, 8))
                    await plot.ready
                }''')
                await page.get_by_text("Python received continued drawing", exact=True).wait_for(state="visible")
                result = await page.evaluate('''(index) => {
                    const doc = Bokeh.documents[0]
                    const source = doc.get_model_by_name("groups")
                    return {drawing: doc.views_manager.get_one(doc.get_model_by_name("draw"))._drawing,
                        xs: source.data.xs[index], ys: source.data.ys[index]}
                }''', 0 if trim else 1)
                assert result == dict(drawing=False,
                                     xs=pytest.approx([4, 4.5, 5, 6, 7] if rapid else [4, 6, 7]),
                                     ys=pytest.approx([6, 6.5, 7, 8, 8] if rapid else [6, 8, 8]))
                assert errors == []
            finally:
                await browser.close()


@pytest.mark.parametrize("backend", ["canvas", "webgl"])
async def test_multi_scatter_member_insertion_survives_server_echo(ManagedServerLoop: MSL, backend: str) -> None:
    def modify_document(document: Document) -> None:
        source = ColumnDataSource(name="groups", data=dict(xs=[[2, 4]], ys=[[3, 5]], name=["group"]))
        status = Div(name="status", text="ready")
        plot = figure(name="plot", width=400, height=350, x_range=(0, 10), y_range=(0, 10),
                      output_backend=backend, tools="")
        renderer = plot.multi_scatter(source=source, size=20)
        vertices = plot.scatter([], [], size=10)
        edit = PolyEditTool(name="edit", renderers=[renderer], vertex_renderer=vertices)
        plot.add_tools(edit)
        plot.toolbar.active_multi = edit
        echoing = False

        def echo_coordinates(attr, old, new) -> None:
            nonlocal echoing
            if echoing:
                return
            echoing = True
            try:
                # Force a real server echo even when coordinates compare equal.
                source.trigger("data", old, source.data)
                if len(new["xs"][0]) == 3:
                    status.text = "insertion echoed"
                elif list(new["xs"][0]) == pytest.approx([2, 3, 4, 4]):
                    status.text = "Python received continued insertion"
            finally:
                echoing = False

        source.on_change("data", echo_coordinates)
        document.add_root(plot)
        document.add_root(status)

    with ManagedServerLoop(Application(FunctionHandler(modify_document)), address="127.0.0.1") as server:
        async with playwright.async_playwright() as manager:
            browser = await manager.chromium.launch()
            page = await browser.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                await page.goto(f"http://localhost:{server.port}/", wait_until="domcontentloaded")
                await _wait_for_mount(page)
                await page.evaluate('''async () => {
                    const doc = Bokeh.documents[0]
                    const plot = doc.views_manager.get_one(doc.get_model_by_name("plot"))
                    const edit = doc.views_manager.get_one(doc.get_model_by_name("edit"))
                    const event = (x, y) => ({sx: plot.frame.x_scale.compute(x), sy: plot.frame.y_scale.compute(y),
                        modifiers: {shift: false, ctrl: false, alt: false}})
                    edit._press(event(2, 3))
                    await plot.ready
                    edit._press(event(2, 3))
                }''')
                await page.get_by_text("insertion echoed", exact=True).wait_for(state="visible")
                await page.evaluate('''async () => {
                    const doc = Bokeh.documents[0]
                    const plot = doc.views_manager.get_one(doc.get_model_by_name("plot"))
                    const edit = doc.views_manager.get_one(doc.get_model_by_name("edit"))
                    const event = (x, y) => ({sx: plot.frame.x_scale.compute(x), sy: plot.frame.y_scale.compute(y),
                        modifiers: {shift: false, ctrl: false, alt: false}})
                    edit._move(event(3, 4))
                    edit._tap(event(3, 4))
                    await plot.ready
                    edit._move(event(4, 4))
                    await plot.ready
                    edit._press(event(4, 4))
                    await plot.ready
                }''')
                await page.get_by_text("Python received continued insertion", exact=True).wait_for(state="visible")
                result = await page.evaluate('''() => {
                    const doc = Bokeh.documents[0]
                    const source = doc.get_model_by_name("groups")
                    return {xs: source.data.xs[0], ys: source.data.ys[0],
                        drawing: doc.views_manager.get_one(doc.get_model_by_name("edit"))._drawing}
                }''')
                assert result == dict(xs=pytest.approx([2, 3, 4, 4]), ys=pytest.approx([3, 4, 4, 5]), drawing=False)
                assert errors == []
            finally:
                await browser.close()
