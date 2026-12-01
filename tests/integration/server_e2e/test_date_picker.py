#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

import os
from datetime import date

import pytest

from bokeh.application import Application
from bokeh.application.handlers.function import FunctionHandler
from bokeh.document import Document
from bokeh.layouts import column
from bokeh.models import Button, DatePicker
from tests.support.plugins.managed_server_loop import MSL

playwright = pytest.importorskip("playwright.async_api")

pytestmark = pytest.mark.skipif(
    os.environ.get("BOKEH_SERVER_E2E") != "1",
    reason="requires the nightly Bokeh server E2E job or an explicit local run",
)


async def test_date_picker_displays_server_value_change(ManagedServerLoop: MSL) -> None:
    def modify_document(document: Document) -> None:
        picker = DatePicker(value=date(2019, 9, 20), date_format="d M Y")
        button = Button(label="Change date")

        def change_date() -> None:
            picker.value = date(2019, 9, 21)

        button.on_click(change_date)
        document.add_root(column(picker, button))

    with ManagedServerLoop(Application(FunctionHandler(modify_document)), address="127.0.0.1") as server:
        async with playwright.async_playwright() as manager:
            async with await manager.chromium.launch() as browser:
                page = await browser.new_page()
                await page.goto(f"http://localhost:{server.port}/")
                date_input = page.get_by_role("textbox")
                await playwright.expect(date_input).to_have_value("20 Sep 2019")
                await page.get_by_role("button", name="Change date").click()
                await playwright.expect(date_input).to_have_value("21 Sep 2019")
