#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

import os

import pytest

from bokeh.application import Application
from bokeh.application.handlers.function import FunctionHandler
from bokeh.document import Document
from bokeh.models import ColumnDataSource, Div, PolyDrawTool, PolyEditTool
from bokeh.plotting import figure
from tests.support.plugins.managed_server_loop import MSL

playwright = pytest.importorskip("playwright.async_api")

pytestmark = pytest.mark.skipif(
    os.environ.get("BOKEH_SERVER_E2E") != "1",
    reason="requires built BokehJS and an explicit server E2E run",
)

EDIT_ACTION = '''async ({operation, finish}) => {
    const doc = Bokeh.documents[0]
    const plot = doc.views_manager.get_one(doc.get_model_by_name("plot"))
    const tool = doc.views_manager.get_one(doc.get_model_by_name("tool"))
    const event = (x, y) => ({sx: plot.frame.x_scale.compute(x), sy: plot.frame.y_scale.compute(y),
        modifiers: {shift: false, ctrl: false, alt: false}})
    if (operation == "draw") {
        if (!finish) {
            tool._press(event(4, 6))
            tool._tap(event(4.5, 6.5))
            tool._tap(event(5, 7))
        } else {
            tool._tap(event(6, 8))
            tool._press(event(7, 8))
        }
    } else if (!finish) {
        tool._press(event(2, 3))
        await plot.ready
        tool._press(event(2, 3))
    } else {
        tool._move(event(3, 4))
        tool._tap(event(3, 4))
        await plot.ready
        tool._move(event(4, 4))
        await plot.ready
        tool._press(event(4, 4))
    }
    await plot.ready
}'''


@pytest.mark.parametrize(("glyph", "operation"), [
    ("multi_line", "draw"),
    ("multi_line", "edit"),
    ("multi_scatter", "edit"),
])
async def test_poly_tools_survive_server_echo(ManagedServerLoop: MSL, glyph: str, operation: str) -> None:
    expected_xs = [4, 4.5, 5, 6, 7] if operation == "draw" else [2, 3, 4, 4]
    expected_ys = [6, 6.5, 7, 8, 8] if operation == "draw" else [3, 4, 4, 5]
    expected_name = "new" if operation == "draw" else "group"

    def modify_document(document: Document) -> None:
        source = ColumnDataSource(name="groups", data=dict(xs=[[2, 4]], ys=[[3, 5]], name=["group"]))
        status = Div(name="status", text="ready")
        plot = figure(name="plot", width=400, height=350, x_range=(0, 10), y_range=(0, 10), tools="")
        renderer = (plot.multi_scatter(source=source, size=20) if glyph == "multi_scatter" else
                    plot.multi_line(source=source, line_width=3))
        vertices = plot.scatter([], [], size=10)
        tool_type = PolyDrawTool if operation == "draw" else PolyEditTool
        tool = tool_type(name="tool", renderers=[renderer], vertex_renderer=vertices, default_overrides=dict(name="new"))
        plot.add_tools(tool)
        plot.toolbar.active_multi = tool
        echoing = False

        def echo_coordinates(attr, old, new) -> None:
            nonlocal echoing
            if echoing:
                return
            echoing = True
            try:
                if operation == "draw" and len(new["xs"]) == 2:
                    source.data = {key: values[-1:] for key, values in new.items()}
                else:
                    # Force a real echo even when the coordinates compare equal.
                    source.trigger("data", old, source.data)
                data = source.data
                complete = (len(data["xs"]) == 1 and data["name"] == [expected_name] and
                            data["xs"][0] == pytest.approx(expected_xs) and data["ys"][0] == pytest.approx(expected_ys))
                status.text = "complete" if complete else "echoed"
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
                await page.wait_for_function('''() => {
                    const target = document.querySelector('[data-bokeh-document-target], [data-bokeh-root]')
                    return target?.bokehMount != null || target?.bokehMountError != null
                }''')
                await page.evaluate('''() =>
                    document.querySelector('[data-bokeh-document-target], [data-bokeh-root]').bokehMount.ready
                ''')
                await page.evaluate(EDIT_ACTION, dict(operation=operation, finish=False))
                await page.get_by_text("echoed", exact=True).wait_for(state="visible")
                await page.evaluate(EDIT_ACTION, dict(operation=operation, finish=True))
                await page.get_by_text("complete", exact=True).wait_for(state="visible")
                assert await page.evaluate('''() =>
                    Bokeh.documents[0].views_manager.get_one(Bokeh.documents[0].get_model_by_name("tool"))._drawing
                ''') is False
                assert errors == []
            finally:
                await browser.close()
