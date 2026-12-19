#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

from collections.abc import Iterator
from typing import TYPE_CHECKING

import numpy as np
import pytest

from bokeh.document import Document
from bokeh.embed import embed
from bokeh.io.browser import wait_until_render_complete
from bokeh.layouts import gridplot
from bokeh.models import CustomJS, FileInput, Range1d, RangeTool
from bokeh.plotting import figure
from bokeh.protocol import reconstruct_document
from bokeh.protocol.receiver import Receiver

if TYPE_CHECKING:
    from playwright.sync_api import Page

playwright = pytest.importorskip("playwright.sync_api")


@pytest.fixture
def page() -> Iterator[Page]:
    with playwright.sync_playwright() as manager, manager.chromium.launch() as browser:
        yield browser.new_page()


@pytest.mark.parametrize("case", ["grid", "x_range", "y_range", "file"])
def test_reconstruct_rendered_document(page: Page, case: str, caplog: pytest.LogCaptureFixture) -> None:
    doc = Document()
    if case == "file":
        root = FileInput()
        root.js_on_event("clear_input", CustomJS(code=""))
    else:
        plot = figure()
        plot.line([1, 2], np.array([3., 4.]))
        if case == "grid":
            other = figure()
            other.line([1, 2], [5, 6])
            root = gridplot([[plot, other]], merge_tools=True)
        else:
            plot.add_tools(RangeTool(**{case: Range1d(1, 2)}))
            root = plot
    doc.add_root(root)
    page.set_content(embed(doc).page("inline"))
    wait_until_render_complete(page, timeout=10)
    if isinstance(root, FileInput):
        page.locator('input[type="file"]').set_input_files({"name": "a.txt", "mimeType": "text/plain", "buffer": b"a"})
        page.wait_for_function("Bokeh.documents[0].roots()[0].filename == 'a.txt'")

    frames = page.evaluate("""() => {
        const {Message} = Bokeh.require("protocol/message")
        const doc = Bokeh.documents[0]
        doc.roots()[0].name = "edited"
        const message = Message.create("RECONSTRUCT-DOC", {doc: doc.to_json(true, true)})
        const frames = []
        message.send({send(frame) {
            frames.push(frame instanceof ArrayBuffer ? [...new Uint8Array(frame)] : frame)
        }})
        return frames
    }""")
    receiver = Receiver()
    message = receiver.consume(frames[0])
    for frame in frames[1:]:
        message = receiver.consume(bytes(frame))
    assert message is not None
    if case != "file":
        assert message.buffers

    models = set(doc.models)
    reconstruct_document(message, doc)
    assert "Skipping unknown property" not in caplog.text
    assert set(doc.models) == models
    assert root.name == "edited"
    if isinstance(root, FileInput):
        assert (root.filename, root.value) == ("a.txt", "YQ==")
