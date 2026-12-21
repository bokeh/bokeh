#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations # isort:skip

import pytest ; pytest

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
import asyncio
import re
import sys
import warnings
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from typing import TYPE_CHECKING, Literal

# External imports
import PIL.Image

## External imports
if TYPE_CHECKING:
    from playwright.sync_api import Browser
    from selenium.webdriver.remote.webdriver import WebDriver

# Bokeh imports
from bokeh.core.validation import silenced
from bokeh.core.validation.warnings import MISSING_RENDERERS
from bokeh.io.state import curstate
from bokeh.layouts import row
from bokeh.models import (
    Circle,
    ColumnDataSource,
    DataRange1d,
    Div,
    Legend,
    LegendItem,
    Plot,
    Range1d,
    Rect,
)
from bokeh.plotting import figure
from bokeh.resources import Resources
from bokeh.themes import Theme
from bokeh.util.dependencies import is_installed
from bokeh.util.warnings import BokehDeprecationWarning

# Module under test
import bokeh.io.browser as bib # isort:skip
import bokeh.io.export as bie # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

_has_selenium = is_installed("selenium")
_has_playwright = is_installed("playwright")

if not _has_selenium and not _has_playwright:
    pytest.skip("Neither Selenium nor Playwright is installed", allow_module_level=True)


@pytest.fixture(scope="module")
def browser():
    if not _has_playwright:
        pytest.skip("Playwright not installed")
    from playwright.sync_api import sync_playwright
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--hide-scrollbars", "--force-color-profile=srgb"])
        try:
            yield browser
        finally:
            browser.close()


@pytest.fixture(scope="module", params=["chromium", "firefox"])
def webdriver(request: pytest.FixtureRequest):
    if not _has_selenium:
        pytest.skip("Selenium not installed")
    from bokeh.io.webdriver import webdriver_control
    driver = webdriver_control.create(request.param)
    try:
        yield driver
    finally:
        webdriver_control.terminate(driver)


@pytest.fixture(scope="module", params=["chromium", "firefox"])
def webdriver_with_scale_factor(request: pytest.FixtureRequest):
    if not _has_selenium:
        pytest.skip("Selenium not installed")
    from bokeh.io.webdriver import webdriver_control
    driver = webdriver_control.create(request.param, scale_factor=2.5)
    try:
        yield driver
    finally:
        webdriver_control.terminate(driver)


@pytest.fixture(scope="module", autouse=True)
def disable_max_image_pixels():
    max_image_pixels = PIL.Image.MAX_IMAGE_PIXELS
    PIL.Image.MAX_IMAGE_PIXELS = None
    yield
    PIL.Image.MAX_IMAGE_PIXELS = max_image_pixels


#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

@contextmanager
def plot_hidpi_warnings() -> Iterator[None]:
    with pytest.warns(BokehDeprecationWarning) as caught:
        yield
    assert len(caught) == 2
    assert "Direct Plot" in str(caught[0].message)
    assert "Plot.hidpi is deprecated" in str(caught[1].message)


# -- Selenium-backend tests ---------------------------------------------------

@contextmanager
def selenium_warning() -> Iterator[None]:
    # Preserve the suite's warning filters for Selenium's HTTP dependencies.
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always", BokehDeprecationWarning)
        yield
    assert len(caught) == 1
    assert caught[0].category is BokehDeprecationWarning
    assert "browser=" in str(caught[0].message)
    assert caught[0].filename == __file__


@pytest.mark.selenium
@pytest.mark.parametrize("dimensions", [(14, 14), (44, 44), (144, 144), (444, 444), (1444, 1444)])
def test_get_screenshot_as_png(webdriver: WebDriver, dimensions: tuple[int, int]) -> None:
    if sys.platform == "darwin" and webdriver.name == "firefox":
        pytest.skip(reason="unreliable on MacOS and Firefox")

    width, height = dimensions
    border = 5

    with plot_hidpi_warnings():
        layout = Plot(x_range=Range1d(), y_range=Range1d(),
                      height=width, width=height,
                      min_border=border,
                      hidpi=False,
                      toolbar_location=None,
                      outline_line_color=None, background_fill_color="#00ff00", border_fill_color="#00ff00")

    with silenced(MISSING_RENDERERS):
        with selenium_warning():
            png = bie.get_screenshot_as_png(layout, driver=webdriver)

    # a WxHpx image of white pixels
    assert png.size == (width, height)

    data = png.tobytes()
    assert len(data) == 4*width*height
    assert data == b"\x00\xff\x00\xff"*width*height


@pytest.mark.selenium
@pytest.mark.parametrize("dimensions", [(14, 14), (44, 44), (144, 144), (444, 444), (1444, 1444)])
def test_get_screenshot_as_png_with_glyph(webdriver: WebDriver, dimensions: tuple[int, int]) -> None:
    if sys.platform == "darwin" and webdriver.name == "firefox":
        pytest.skip(reason="unreliable on MacOS and Firefox")

    width, height = dimensions
    border = 5

    with plot_hidpi_warnings():
        layout = Plot(x_range=Range1d(-1, 1), y_range=Range1d(-1, 1),
                      height=width, width=height,
                      toolbar_location=None,
                      min_border=border,
                      hidpi=False,
                      outline_line_color=None, background_fill_color="#00ff00", border_fill_color="#00ff00")
    glyph = Rect(x="x", y="y", width=2, height=2, fill_color="#ff0000", line_color="#ff0000")
    source = ColumnDataSource(data=dict(x=[0], y=[0]))
    layout.add_glyph(source, glyph)

    with selenium_warning():
        png = bie.get_screenshot_as_png(layout, driver=webdriver)
    assert png.size == (width, height)

    data = png.tobytes()
    assert len(data) == 4*width*height

    # The layout is a green border of width ``border`` surrounding a red
    # center rectangle. Count pixels of each color to verify both the
    # center fill (red) and the border (green) render as expected.
    red_pixel = b"\xff\x00\x00\xff"
    green_pixel = b"\x00\xff\x00\xff"
    red_count = 0
    green_count = 0
    for x in range(width*height):
        pixel = data[x*4:x*4+4]
        if pixel == red_pixel:
            red_count += 1
        elif pixel == green_pixel:
            green_count += 1

    w, h, b = width, height, border
    # Red fills the inner rectangle of size (w-2b) x (h-2b).
    expected_red = w*h - 2*b*(w + h) + 4*b**2
    # Green fills the remaining border pixels.
    expected_green = w*h - expected_red
    assert red_count == expected_red
    assert green_count == expected_green

@pytest.mark.selenium
def test_get_screenshot_as_png_with_fractional_sizing__issue_12611(webdriver: WebDriver) -> None:
    div = Div(text="Something", styles=dict(width="100.64px", height="50.34px"))
    with selenium_warning():
        png = bie.get_screenshot_as_png(div, driver=webdriver)
    assert len(png.tobytes()) > 0

@pytest.mark.selenium
def test_get_screenshot_as_png_with_scale_factor_equal_to_dpr__issue_8807(
        webdriver_with_scale_factor: WebDriver) -> None:
    div = Div(text="Something", styles=dict(width="100px", height="100px"))
    with selenium_warning():
        png = bie.get_screenshot_as_png(div, driver=webdriver_with_scale_factor, scale_factor=2.5)
    assert png.width == 250

@pytest.mark.selenium
def test_get_screenshot_as_png_with_scale_factor_less_than_dpr__issue_8807(
        webdriver_with_scale_factor: WebDriver) -> None:
    div = Div(text="Something", styles=dict(width="100px", height="100px"))
    with selenium_warning():
        png = bie.get_screenshot_as_png(div, driver=webdriver_with_scale_factor, scale_factor=1.5)
    assert png.width == 150

@pytest.mark.selenium
def test_get_screenshot_as_png_with_scale_factor_greater_than_dpr__issue_8807(
        webdriver_with_scale_factor: WebDriver) -> None:
    div = Div(text="Something", styles=dict(width="100px", height="100px"))
    with selenium_warning():
        with pytest.raises(ValueError):
            _ = bie.get_screenshot_as_png(div, driver=webdriver_with_scale_factor, scale_factor=3.5)

@pytest.mark.selenium
def test_get_screenshot_as_png_with_unicode_minified(webdriver: WebDriver) -> None:
    p = figure(title="유니 코드 지원을위한 작은 테스트")

    with silenced(MISSING_RENDERERS):
        with selenium_warning():
            png = bie.get_screenshot_as_png(p, driver=webdriver, resources=Resources(mode="inline", minified=True))

    assert len(png.tobytes()) > 0

@pytest.mark.selenium
def test_get_screenshot_as_png_with_unicode_unminified(webdriver: WebDriver) -> None:
    p = figure(title="유니 코드 지원을위한 작은 테스트")

    with silenced(MISSING_RENDERERS):
        with selenium_warning():
            png = bie.get_screenshot_as_png(p, driver=webdriver, resources=Resources(mode="inline", minified=False))

    assert len(png.tobytes()) > 0

@pytest.mark.selenium
def test_get_svg_no_svg_present(webdriver: WebDriver) -> None:
    with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
        layout = Plot(
            x_range=Range1d(), y_range=Range1d(),
            toolbar_location=None,
            height=20, width=20,
            min_border=0,
            outline_line_color=None,
            border_fill_color=None,
            background_fill_color="red",
            output_backend="canvas",
        )

    with silenced(MISSING_RENDERERS):
        with selenium_warning():
            svgs = bie.get_svg(layout, driver=webdriver)

    assert isinstance(svgs, list) and len(svgs) == 1
    [svg] = svgs

    assert svg == (
        '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="20" height="20">'
            '<defs/>'
            '<path fill="red" stroke="none" paint-order="stroke" d="M 0.5 0.5 L 20.5 0.5 L 20.5 20.5 L 0.5 20.5 L 0.5 0.5 Z"/>'
        '</svg>'
    )

@pytest.mark.selenium
def test_get_svg_with_svg_present(webdriver: WebDriver) -> None:
    def plot(color: str):
        with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
            return Plot(
                x_range=Range1d(), y_range=Range1d(),
                height=20, width=20, toolbar_location=None,
                outline_line_color=None, border_fill_color=None,
                background_fill_color=color, output_backend="svg",
            )

    layout = row([plot("red"), plot("blue")])

    with silenced(MISSING_RENDERERS):
        with selenium_warning():
            svgs0 = bie.get_svg(layout, driver=webdriver)
        with selenium_warning():
            svgs1 = bie.get_svg(layout, driver=webdriver)

    svgs2 = [
        '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="40" height="20">'
            '<defs/>'
            '<path fill="rgb(0,0,0)" stroke="none" paint-order="stroke" d="M 0 0 L 40 0 L 40 20 L 0 20 L 0 0 Z" fill-opacity="0"/>'
            '<path fill="red" stroke="none" paint-order="stroke" d="M 5.5 5.5 L 15.5 5.5 L 15.5 15.5 L 5.5 15.5 L 5.5 5.5 Z"/>'
            '<g transform="matrix(1, 0, 0, 1, 20, 0)">'
                '<path fill="blue" stroke="none" paint-order="stroke" d="M 5.5 5.5 L 15.5 5.5 L 15.5 15.5 L 5.5 15.5 L 5.5 5.5 Z"/>'
            '</g>'
        '</svg>',
    ]

    assert svgs0 == svgs2
    assert svgs1 == svgs2

@pytest.mark.selenium
def test_get_svg_with_implicit_document_and_theme(webdriver: WebDriver) -> None:
    state = curstate()
    state.reset()
    try:
        state.document.theme = Theme(json={
            "attrs": {
                "Plot": {
                    "background_fill_color": "#2f3f4f",
                },
            },
        })

        def p(color: str):
            with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
                plot = Plot(
                    x_range=Range1d(-1, 1), y_range=Range1d(-1, 1),
                    height=200, width=200,
                    toolbar_location=None,
                    output_backend="svg",
                )
            plot.add_glyph(Circle(x=0, y=0, radius=1, fill_color=color))
            return plot

        with selenium_warning():
            [svg] = bie.get_svg(row([p("red"), p("blue")]), driver=webdriver)
        assert len(re.findall(r'fill="#2f3f4f"', svg)) == 2
    finally:
        state.reset()

@pytest.mark.selenium
def test_get_svgs_no_svg_present() -> None:
    with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
        layout = Plot(x_range=Range1d(), y_range=Range1d(), height=20, width=20, toolbar_location=None)

    with silenced(MISSING_RENDERERS):
        svgs = bie.get_svgs(layout)

    assert svgs == []

@pytest.mark.selenium
def test_get_svgs_with_svg_present(webdriver: WebDriver) -> None:
    def plot(color: str):
        with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
            return Plot(
                x_range=Range1d(), y_range=Range1d(),
                height=20, width=20, toolbar_location=None,
                outline_line_color=None, border_fill_color=None,
                background_fill_color=color, output_backend="svg",
            )

    layout = row([plot("red"), plot("blue")])

    with silenced(MISSING_RENDERERS):
        with selenium_warning():
            svgs0 = bie.get_svgs(layout, driver=webdriver)
        with selenium_warning():
            svgs1 = bie.get_svgs(layout, driver=webdriver)

    svgs2 = [
        '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="20" height="20">'
            '<defs/>'
            '<path fill="red" stroke="none" paint-order="stroke" d="M 5.5 5.5 L 15.5 5.5 L 15.5 15.5 L 5.5 15.5 L 5.5 5.5 Z"/>'
        '</svg>',
        '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="20" height="20">'
            '<defs/>'
            '<path fill="blue" stroke="none" paint-order="stroke" d="M 5.5 5.5 L 15.5 5.5 L 15.5 15.5 L 5.5 15.5 L 5.5 5.5 Z"/>'
        '</svg>',
    ]

    assert svgs0 == svgs2
    assert svgs1 == svgs2

@pytest.mark.selenium
def test_get_svgs_with_Legend__issue_14502(webdriver: WebDriver) -> None:
    def plot(color: str):
        with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
            return Plot(
                x_range=DataRange1d(), y_range=DataRange1d(),
                width=100, height=100,
                min_border=0,
                toolbar_location=None,
                outline_line_color=None,
                border_fill_color=None,
                output_backend="svg",
                renderers=[],
                center=[Legend(items=[LegendItem(label=f"Legend Item: {color}")])],
            )

    layout = row([plot("red"), plot("blue")])

    with silenced(MISSING_RENDERERS):
        with selenium_warning():
            svgs = bie.get_svgs(layout, driver=webdriver)

    assert len(svgs) == 2

    # can't compare svg output, because of random defs IDs (clip-path, etc.)
    assert "Legend Item: red" in svgs[0]
    assert "Legend Item: blue" in svgs[1]


# -- Playwright-backend tests -------------------------------------------------

def _call_in_fresh_thread[T](context: Literal["sync", "async"], fn: Callable[[], T]) -> T:
    def call() -> T:
        if context == "sync":
            return fn()

        async def call_async() -> T:
            return fn()

        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            return runner.run(call_async())

    with ThreadPoolExecutor(max_workers=1) as executor:
        return executor.submit(call).result(timeout=60)


@pytest.mark.skipif(not _has_playwright, reason="Playwright not installed")
class TestPlaywrightPNG:

    @pytest.mark.parametrize("dimensions", [(14, 14), (44, 44), (144, 144), (444, 444)])
    def test_screenshot_dimensions(self, dimensions: tuple[int, int], browser: Browser) -> None:
        width, height = dimensions
        border = 5

        with plot_hidpi_warnings():
            layout = Plot(x_range=Range1d(), y_range=Range1d(),
                          height=width, width=height,
                          min_border=border,
                          hidpi=False,
                          toolbar_location=None,
                          outline_line_color=None, background_fill_color="#00ff00", border_fill_color="#00ff00")

        with silenced(MISSING_RENDERERS):
            png = bie.get_screenshot_as_png(layout, driver=browser)

        assert png.size == (width, height)
        data = png.tobytes()
        assert len(data) == 4*width*height
        assert data == b"\x00\xff\x00\xff"*width*height

    def test_screenshot_with_glyph(self, browser: Browser) -> None:
        width, height = 144, 144
        border = 5

        with plot_hidpi_warnings():
            layout = Plot(x_range=Range1d(-1, 1), y_range=Range1d(-1, 1),
                          height=width, width=height,
                          toolbar_location=None,
                          min_border=border,
                          hidpi=False,
                          outline_line_color=None, background_fill_color="#00ff00", border_fill_color="#00ff00")
        glyph = Rect(x="x", y="y", width=2, height=2, fill_color="#ff0000", line_color="#ff0000")
        source = ColumnDataSource(data=dict(x=[0], y=[0]))
        layout.add_glyph(source, glyph)

        png = bie.get_screenshot_as_png(layout, driver=browser)
        assert png.size == (width, height)

        data = png.tobytes()

        # The layout is a green border of width ``border`` surrounding a red
        # center rectangle. Count pixels of each color to verify both the
        # center fill (red) and the border (green) render as expected.
        red_pixel = b"\xff\x00\x00\xff"
        green_pixel = b"\x00\xff\x00\xff"
        red_count = sum(1 for x in range(width*height) if data[x*4:x*4+4] == red_pixel)
        green_count = sum(1 for x in range(width*height) if data[x*4:x*4+4] == green_pixel)

        w, h, b = width, height, border
        expected_red = w*h - 2*b*(w + h) + 4*b**2
        expected_green = w*h - expected_red
        assert red_count == expected_red
        assert green_count == expected_green

    def test_screenshot_fractional_sizing(self, browser: Browser) -> None:
        div = Div(text="Something", styles=dict(width="100.64px", height="50.34px"))
        png = bie.get_screenshot_as_png(div, driver=browser)
        assert len(png.tobytes()) > 0


@pytest.mark.skipif(not _has_playwright, reason="Playwright not installed")
class TestPlaywrightSVG:

    def test_get_svg(self, browser: Browser) -> None:
        # Use a canvas-backend plot with a solid red background; the canvas
        # renderer emits a single <path> filled with that color, which gives
        # us a concrete marker to assert on.
        with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
            layout = Plot(
                x_range=Range1d(), y_range=Range1d(),
                toolbar_location=None, height=20, width=20,
                min_border=0, outline_line_color=None,
                border_fill_color=None, background_fill_color="red",
                output_backend="canvas",
            )
        with silenced(MISSING_RENDERERS):
            svgs = bie.get_svg(layout, driver=browser)
        assert isinstance(svgs, list) and len(svgs) == 1
        [svg] = svgs
        assert 'fill="red"' in svg

    def test_get_svgs(self, browser: Browser) -> None:
        # Add a Legend with a distinct label per plot so each SVG has a
        # text marker we can assert on. Mirrors the selenium-side
        # test_get_svgs_with_Legend__issue_14502.
        def plot(color: str):
            with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
                return Plot(
                    x_range=DataRange1d(), y_range=DataRange1d(),
                    width=100, height=100,
                    min_border=0, toolbar_location=None,
                    outline_line_color=None, border_fill_color=None,
                    output_backend="svg", renderers=[],
                    center=[Legend(items=[LegendItem(label=f"Legend Item: {color}")])],
                )
        layout = row([plot("red"), plot("blue")])
        with silenced(MISSING_RENDERERS):
            svgs = bie.get_svgs(layout, driver=browser)
        assert len(svgs) == 2
        assert "Legend Item: red" in svgs[0]
        assert "Legend Item: blue" in svgs[1]


@pytest.mark.skipif(not _has_playwright, reason="Playwright not installed")
@pytest.mark.parametrize("contexts", [("sync", "async"), ("async", "sync")])
def test_implicit_playwright_browser_across_execution_contexts__issues_15401_15402(
    tmp_path: Path,
    contexts: tuple[Literal["sync", "async"], Literal["sync", "async"]],
) -> None:
    with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
        layout = Plot(
            x_range=Range1d(), y_range=Range1d(),
            toolbar_location=None, height=20, width=20,
            min_border=0, outline_line_color=None,
            border_fill_color=None, background_fill_color="red",
            output_backend="canvas",
        )

    suffix = "-".join(contexts)
    svg_path = tmp_path / f"plot-{suffix}.svg"
    png_path = tmp_path / f"plot-{suffix}.png"

    def export_svg() -> list[str]:
        with silenced(MISSING_RENDERERS):
            return bie.export_svg(layout, filename=svg_path, backend="playwright")

    def export_png() -> str:
        with silenced(MISSING_RENDERERS):
            return bie.export_png(layout, filename=png_path, backend="playwright")

    async def browser_identity() -> int:
        assert bib.playwright_control._browser is not None
        return id(bib.playwright_control._browser)

    bib._cleanup()
    try:
        svg_filenames = _call_in_fresh_thread(contexts[0], export_svg)
        first_browser = bib._playwright_thread.run(browser_identity)
        png_filename = _call_in_fresh_thread(contexts[1], export_png)
        second_browser = bib._playwright_thread.run(browser_identity)
    finally:
        bib._cleanup()

    assert svg_filenames == [str(svg_path)]
    assert 'fill="red"' in svg_path.read_text()
    assert png_filename == str(png_path)
    with PIL.Image.open(png_filename) as png:
        assert png.size == (20, 20)
    assert first_browser == second_browser


# -- Backend resolution tests --------------------------------------------------

class TestResolveBackend:

    def test_driver_forces_selenium(self) -> None:
        with selenium_warning():
            assert bie._resolve_backend(driver="fake_driver", backend=None) is bie._selenium_backend

    @pytest.mark.skipif(not _has_playwright, reason="Playwright not installed")
    def test_playwright_browser_forces_playwright(self, browser: Browser) -> None:
        assert bie._resolve_backend(driver=browser, backend=None) is bie._playwright_backend

    def test_explicit_backend_param(self) -> None:
        assert bie._resolve_backend(driver=None, backend="playwright") is bie._playwright_backend
        with pytest.warns(BokehDeprecationWarning, match='backend="playwright"'):
            assert bie._resolve_backend(driver=None, backend="selenium") is bie._selenium_backend

    def test_explicit_setting(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("BOKEH_EXPORT_BACKEND", "selenium")
        assert bie._resolve_backend(None, "playwright") is bie._playwright_backend
        with pytest.warns(BokehDeprecationWarning, match="BOKEH_EXPORT_BACKEND=playwright") as caught:
            assert bie._resolve_backend(None, None) is bie._selenium_backend
        assert len(caught) == 1
        assert caught[0].filename == __file__
        monkeypatch.setenv("BOKEH_EXPORT_BACKEND", "auto")
        assert bie._resolve_backend(None, None) is (bie._selenium_backend if _has_selenium else bie._playwright_backend)

    def test_invalid_backend_raises(self) -> None:
        with pytest.raises(ValueError, match="Invalid export backend"):
            bie._resolve_backend(driver=None, backend="puppeteer")


# -- Non-backend-specific tests ------------------------------------------------

def test_get_layout_html_resets_plot_dims() -> None:
    initial_height, initial_width = 200, 250

    with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
        layout = Plot(x_range=Range1d(), y_range=Range1d(),
                      height=initial_height, width=initial_width)

    with silenced(MISSING_RENDERERS):
        bie.get_layout_html(layout, height=100, width=100)

    assert layout.height == initial_height
    assert layout.width == initial_width

def test_layout_html_on_child_first() -> None:
    with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
        p = Plot(x_range=Range1d(), y_range=Range1d())

    with silenced(MISSING_RENDERERS):
        bie.get_layout_html(p, height=100, width=100)

    with silenced(MISSING_RENDERERS):
        layout = row(p)
        bie.get_layout_html(layout)

def test_layout_html_on_parent_first() -> None:
    with pytest.warns(BokehDeprecationWarning, match="Direct Plot"):
        p = Plot(x_range=Range1d(), y_range=Range1d())

    with silenced(MISSING_RENDERERS):
        layout = row(p)
        bie.get_layout_html(layout)

    with silenced(MISSING_RENDERERS):
        bie.get_layout_html(p, height=100, width=100)

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------


@pytest.mark.skipif(not _has_playwright, reason="Playwright not installed")
@pytest.mark.parametrize("use_context", [False, True])
def test_browser_exports(browser: Browser, use_context: bool, tmp_path: Path) -> None:
    from bokeh.plotting import figure

    p = figure(width=150, height=100, output_backend="svg")
    p.scatter([1], [2])
    client = browser.new_context(device_scale_factor=2) if use_context else browser
    try:
        png = bie.export_png(p, filename=tmp_path/"plot.png", browser=client, timeout=10, scale_factor=2)
        with PIL.Image.open(png) as image:
            assert image.size == (300, 200)
        svg = bie.export_svg(p, filename=tmp_path/"plot.svg", browser=client)
        assert "<svg" in Path(svg[0]).read_text()
        paths = bie.export_svgs(row(p, p.clone()), filename=str(tmp_path/"many.svg"), browser=client)
        assert len(paths) == 2
        assert all("<svg" in Path(path).read_text() for path in paths)
        assert browser.is_connected()
        page = client.new_page()
        page.close()
    finally:
        if client is not browser:
            client.close()


@pytest.mark.parametrize("export", [bie.export_png, bie.export_svg, bie.export_svgs])
def test_browser_conflicts(export) -> None:
    with pytest.raises(ValueError, match="cannot be combined"):
        export(Div(), browser=object(), webdriver=object())
    with pytest.raises(ValueError, match="cannot be combined"):
        export(Div(), browser=object(), backend="selenium")
    with pytest.raises(TypeError, match="Playwright"):
        export(Div(), browser=object())
