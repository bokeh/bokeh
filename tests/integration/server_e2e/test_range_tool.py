#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

import os
from typing import TYPE_CHECKING

import pytest

from bokeh.application import Application
from bokeh.application.handlers.function import FunctionHandler
from bokeh.document import Document
from bokeh.layouts import column, row
from bokeh.models import Button, Range1d, RangeTool
from bokeh.plotting import figure
from tests.support.plugins.managed_server_loop import MSL

if TYPE_CHECKING:
    from playwright.async_api import Page

playwright = pytest.importorskip("playwright.async_api")

pytestmark = pytest.mark.skipif(
    os.environ.get("BOKEH_SERVER_E2E") != "1",
    reason="requires the nightly Bokeh server E2E job or an explicit local run",
)


async def test_removing_range_tool_clears_the_overlay(ManagedServerLoop: MSL) -> None:
    def modify_document(document: Document) -> None:
        plot = figure(name="plot", width=400, height=200, x_range=(0, 10), y_range=(0, 2), tools="pan,reset")
        plot.line([0, 10], [0, 2])
        add = Button(label="Add selector")
        remove = Button(label="Remove selector")
        layout = column(plot, row(add, remove))
        tools: list[RangeTool] = []

        def add_tool() -> None:
            target = figure(width=0, height=0, x_range=Range1d(start=2, end=8), toolbar_location=None)
            tool = RangeTool(x_range=target.x_range, start_gesture="pan", visible=False)
            plot.add_tools(tool)
            tools.append(tool)
            layout.children.append(target)

        def remove_tool() -> None:
            plot.remove_tools(tools.pop())

        add.on_click(add_tool)
        remove.on_click(remove_tool)
        document.add_root(layout)

    async def plot_state(page: Page) -> dict[str, bool | int]:
        return await page.evaluate('''async () => {
            const plot = Bokeh.documents[0].get_model_by_name("plot")
            const view = Bokeh.index.get_one(plot)
            await view.ready
            await new Promise(requestAnimationFrame)
            await new Promise(requestAnimationFrame)
            const toolbar = view.owner.get_one(plot.toolbar).el
            const {ctx, pixel_ratio} = view.canvas_view.overlays
            const {hcenter, vcenter} = view.frame.bbox
            const {data} = ctx.getImageData(Math.floor(hcenter*pixel_ratio), Math.floor(vcenter*pixel_ratio), 1, 1)
            return {
                toolbar_visible: toolbar.isConnected && toolbar.getBoundingClientRect().width > 0,
                overlay_alpha: data[3],
            }
        }''')

    with ManagedServerLoop(Application(FunctionHandler(modify_document)), address="127.0.0.1") as server:
        async with playwright.async_playwright() as manager:
            browser = await manager.chromium.launch()
            try:
                page = await browser.new_page()
                errors: list[str] = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                await page.goto(f"http://localhost:{server.port}/")
                add = page.get_by_role("button", name="Add selector")
                remove = page.get_by_role("button", name="Remove selector")
                await add.wait_for()
                assert await plot_state(page) == {"toolbar_visible": True, "overlay_alpha": 0}

                for _ in range(2):
                    await add.click()
                    await page.wait_for_function('Bokeh.documents[0].get_model_by_name("plot").toolbar.tools.length === 3')
                    added = await plot_state(page)
                    assert added["toolbar_visible"]
                    assert added["overlay_alpha"] > 0

                    await remove.click()
                    await page.wait_for_function('Bokeh.documents[0].get_model_by_name("plot").toolbar.tools.length === 2')
                    assert await plot_state(page) == {"toolbar_visible": True, "overlay_alpha": 0}

                assert errors == []
            finally:
                await browser.close()
