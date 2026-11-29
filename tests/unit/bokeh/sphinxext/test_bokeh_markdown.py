from __future__ import annotations

import re
from io import StringIO
from pathlib import Path
from textwrap import dedent
from types import SimpleNamespace

import pandas as pd
import pytest
from docutils import nodes
from docutils.utils import new_document
from sphinx.application import Sphinx
from sphinx.environment import CONFIG_OK

import bokeh.palettes
from bokeh.palettes import Blues8, Category20_20, viridis
from bokeh.sphinxext._internal.bokeh_dataframe import _dataframe_markdown
from bokeh.sphinxext._internal.bokeh_markdown import (
    _fail_on_warnings,
    is_markdown_build,
)
from bokeh.sphinxext._internal.bokeh_palette import _palette_markdown
from bokeh.sphinxext._internal.bokeh_palette_group import _palette_group_markdown
from bokeh.sphinxext._internal.templates import RELEASE_DETAIL
from bokeh.sphinxext.bokeh_plot import (
    add_page_resources,
    autoload_script,
    build_finished,
)

# a 1x1 pixel image
_PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000d49444154789c6360000002000001e221bc330000000049454e44ae426082",
)


def _build_markdown(source: Path, tmp_path: Path) -> list[str]:
    """Run a Markdown build and return its warnings."""
    warnings = StringIO()
    app = Sphinx(
        str(source), str(source), str(tmp_path / "out"), str(tmp_path / "doctrees"), "markdown",
        status=None, warning=warnings, freshenv=True,
    )
    app.build()
    # Sphinx warns about its own nodes when a process creates more than one application
    return [line for line in warnings.getvalue().splitlines() if "is already registered" not in line]


@pytest.mark.parametrize("builder, warncount, statuscode", [
    (SimpleNamespace(format="markdown"), 0, 0),
    (SimpleNamespace(format="markdown"), 1, 1),
    (SimpleNamespace(format="html"), 1, 0),
    (None, 1, 0),
])
def test_only_markdown_builds_fail_on_warnings(builder: SimpleNamespace | None, warncount: int, statuscode: int) -> None:
    # _fail_on_warnings depends on this private attribute
    assert "_warncount" in Sphinx.__annotations__

    app = SimpleNamespace(builder=builder, _warncount=warncount, statuscode=0)
    assert is_markdown_build(app) == (getattr(builder, "format", None) == "markdown")
    _fail_on_warnings(app, None)
    assert app.statuscode == statuscode


def test_release_template_links_to_the_sri_hashes() -> None:
    # a link instead of a table of hashes, which is the same in HTML and Markdown
    rendered = RELEASE_DETAIL.render(version="3.0.0", has_sri=True)
    assert ":bokeh-tree:`src/bokeh/_sri/3.0.0.json`" in rendered
    assert "raw::" not in rendered
    assert "_sri" not in RELEASE_DETAIL.render(version="3.0.0", has_sri=False)


@pytest.mark.parametrize("palette, expected", [
    (Blues8, ", ".join(f"`{color}`" for color in Blues8)),
    # the middle colors of a categorical palette can not be derived from the others
    (Category20_20, ", ".join(f"`{color}`" for color in Category20_20)),
    # only the large palettes are abbreviated
    (viridis(256), "`#440154`, `#440255`, `#440357`, ..., `#F8E621`, `#FAE622`, `#FDE724` (256 colors)"),
])
def test_palette_markdown(palette: tuple[str, ...], expected: str) -> None:
    assert _palette_markdown(palette) == expected


def test_dataframe_markdown_is_a_pipe_table() -> None:
    df = pd.DataFrame({"name": ["a|b", "c"], "value": [1, 2]}, index=["x", "y"])
    assert _dataframe_markdown(df).split("\n") == [
        "|  | name | value |",
        "| --- | --- | --- |",
        "| x | a\\|b | 1 |",
        "| y | c | 2 |",
    ]


def test_palette_group_markdown_lists_all_sizes() -> None:
    lines = _palette_group_markdown("mpl").split("\n")
    [viridis_line] = [line for line in lines if line.startswith("* **Viridis**")]
    # the 256 color variant is named, so that a reader knows that it exists
    assert "(sizes: 3, 4, 5, 6, 7, 8, 9, 10, 11, 256)" in viridis_line
    # the colors are those of the largest small size
    assert "Viridis11: `#440154`" in viridis_line
    assert "Viridis256:" not in viridis_line


def test_palette_group_markdown_lists_a_palette_with_only_large_sizes(monkeypatch: pytest.MonkeyPatch) -> None:
    group = {"Huge": {256: viridis(256), 512: viridis(256) * 2}, "Tiny": {3: viridis(3)}}
    monkeypatch.setattr(bokeh.palettes, "made_up_group", group, raising=False)
    assert _palette_group_markdown("made_up_group").split("\n") == [
        "* **Huge** (sizes: 256, 512).",
        # there is no bokeh.palettes.Tiny3, so the name is how to get it from the group
        "* **Tiny** (sizes: 3). made_up_group['Tiny'][3]: `#440154`, `#208F8C`, `#FDE724`",
    ]


@pytest.mark.parametrize("group", ["bokeh", "brewer", "colorblind", "d3", "mpl", "tol"])
def test_palette_group_markdown_uses_the_names_in_bokeh_palettes(group: str) -> None:
    # not all names are the name of the palette followed by the size, e.g. Category20_20
    for line in _palette_group_markdown(group).split("\n"):
        name, colors = line.split("). ")[1].split(": ")
        assert ", ".join(f"`{color}`" for color in getattr(bokeh.palettes, name)) == colors


def test_plots_and_their_targets_are_removed_from_markdown() -> None:
    document = new_document("plots")
    # docutils moves the id of a bokeh-plot target to the node that follows it
    document += nodes.target("", "", refid="page.bokeh-content-abc-page.json")
    document += nodes.target("", "", refid="a-real-label")
    document += nodes.paragraph("", "docstring", ids=["page.bokeh-content-abc-page.json", "a-real-label"])
    document += autoload_script(ids=["page.bokeh-content-def-page.json"])
    document += nodes.literal_block("", "show(p)")

    add_page_resources(SimpleNamespace(builder=SimpleNamespace(format="markdown")), document, "plots")

    assert list(document.findall(autoload_script)) == []
    assert [target["refid"] for target in document.findall(nodes.target)] == ["a-real-label"]
    assert [node["ids"] for node in document.findall(nodes.Element) if node["ids"]] == [["a-real-label"]]
    assert document.astext().split() == ["docstring", "show(p)"]


@pytest.mark.parametrize("builder_format, copied", [("html", True), ("markdown", False)])
def test_plot_payloads_are_only_copied_for_html(tmp_path: Path, builder_format: str, copied: bool) -> None:
    payload = tmp_path / "bokeh-content-abc-page.json"
    payload.write_text("{}")
    outdir = tmp_path / "out"
    app = SimpleNamespace(
        builder=SimpleNamespace(format=builder_format, outdir=str(outdir)),
        env=SimpleNamespace(bokeh_plot_files={"docs/page": {str(payload)}}, bokeh_plot_timings=[]),
        verbosity=0,
    )

    build_finished(app, None)

    assert (outdir / "docs" / payload.name).exists() == copied


# the bokeh-tree role uses a deprecated Sphinx API
@pytest.mark.filterwarnings("ignore:.*BuildEnvironment.app.*")
def test_markdown_build_of_html_only_content(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    pytest.importorskip("sphinx_markdown_builder")
    # REPO_TOP is derived from the working directory of a documentation build
    monkeypatch.setattr("bokeh.sphinxext._internal.REPO_TOP", Path(__file__).parents[4])

    source = tmp_path / "source"
    source.mkdir()
    (source / "conf.py").write_text(dedent("""
        extensions = [
            "sphinx_markdown_builder",
            "bokeh.sphinxext.bokeh_plot",
            "bokeh.sphinxext._internal.bokeh_markdown",
            "bokeh.sphinxext._internal.bokeh_palette",
            "bokeh.sphinxext._internal.bokeh_palette_group",
            "bokeh.sphinxext._internal.bokehjs_content",
            "bokeh.sphinxext._internal.bokeh_color",
            "bokeh.sphinxext._internal.bokeh_roles",
        ]
        version = "4.0.0"
    """))
    (source / "index.rst").write_text(dedent("""
        .. meta::
            :description: Not part of the page

        Title
        =====

        .. toctree::

            sub/page

        .. an author comment

        The :abbr:`API (application programming interface)` reference.

        .. raw:: html

            <div class="html-only"></div>

        .. hlist::
            :columns: 2

            * first
            * second

        Blues: :bokeh-palette:`Blues3`

        .. bokeh-palette-group:: tol

        .. bokeh-color:: aliceblue

        .. bokeh-plot::

            from bokeh.plotting import figure, show

            p = figure()
            p.line([1, 2], [3, 4])
            show(p)

        .. bokehjs-content::
            :disable_codepen: true

            const plot = Bokeh.Plotting.figure()

        A plot from a file, without its source:

        .. bokeh-plot:: __REPO__/examples/basic/lines/line_steps.py
            :source-position: none

        A plot without its source:

        .. bokeh-plot::
            :source-position: none

            from bokeh.plotting import figure, show

            hidden = figure()
            hidden.scatter([1, 2], [3, 4])
            show(hidden)

        .. raw:: markdown

            [written for Markdown](https://example.org)
    """))
    (source / "pics").mkdir()
    (source / "pics" / "dot.png").write_bytes(_PNG)
    (source / "sub").mkdir()
    (source / "sub" / "page.rst").write_text(dedent("""
        Page
        ====

        .. image:: /pics/dot.png
            :alt: a dot

        .. image:: https://example.org/remote.png
            :alt: remote
    """))

    assert _build_markdown(source, tmp_path) == []

    text = (tmp_path / "out" / "index.md").read_text()
    assert "# Title" in text
    assert "The API reference." in text
    assert "* first" in text and "* second" in text
    assert "Blues: `#3182bd`, `#9ecae1`, `#deebf7`" in text
    assert "* **Bright** (sizes: " in text
    assert "p.line([1, 2], [3, 4])" in text
    assert "const plot = Bokeh.Plotting.figure()" in text
    assert "aliceblue: `#f0f8ff`" in text
    # a plot without source links to its file
    assert "[examples/basic/lines/line_steps.py](https://github.com/bokeh/bokeh/tree/4.0.0/examples/basic/lines/line_steps.py)" in text
    assert "p.step(" not in text
    # a plot without source and without a file to link to keeps its source
    assert "hidden.scatter([1, 2], [3, 4])" in text
    assert "\n\n[written for Markdown](https://example.org)\n" in text

    # images are linked where the HTML build puts them
    page = (tmp_path / "out" / "sub" / "page.md").read_text()
    assert "![a dot](../_images/dot.png)" in page
    assert "![remote](https://example.org/remote.png)" in page

    for html_only in ("Not part of the page", "an author comment", "html-only", "<script", "bokeh-content-", "<span"):
        assert html_only not in text


# sphinx_llm uses a deprecated docutils API
@pytest.mark.filterwarnings("ignore:.*traverse.*")
def test_html_and_markdown_pages_are_published_together(tmp_path: Path) -> None:
    pytest.importorskip("sphinx_llm")

    source = tmp_path / "source"
    (source / "pics").mkdir(parents=True)
    (source / "pics" / "dot.png").write_bytes(_PNG)
    (source / "sub").mkdir()
    (source / "conf.py").write_text(dedent("""
        project = "Test"
        extensions = [
            "sphinx_llm.txt",
            "bokeh.sphinxext.bokeh_plot",
            "bokeh.sphinxext._internal.bokeh_markdown",
        ]
        llms_txt_build_parallel = False
        llms_txt_nested_enabled = False
        llms_txt_suffix_mode = "replace"
    """))
    (source / "index.rst").write_text(dedent("""
        Title
        =====

        .. toctree::

            sub/page
    """))
    (source / "sub" / "moved.rst").write_text(dedent("""
        :orphan:
        :no-sitemap:

        Moved
        =====

        This page has moved.
    """))
    (source / "sub" / "page.rst").write_text(dedent("""
        Page
        ====

        Back to :doc:`the start </index>`.

        .. image:: /pics/dot.png
            :alt: a dot

        .. bokeh-plot::
            :source-position: none

            from bokeh.plotting import figure, show

            hidden = figure()
            hidden.scatter([1, 2], [3, 4])
            show(hidden)
    """))

    out = tmp_path / "out"
    warnings = StringIO()
    app = Sphinx(str(source), str(source), str(out), str(tmp_path / "doctrees"), "html", status=None, warning=warnings)
    app.build()
    assert [line for line in warnings.getvalue().splitlines() if "is already registered" not in line] == []

    # a page that opts out of the sitemap has a Markdown version, but is not listed
    index = (out / "llms.txt").read_text()
    assert "(sub/page.md)" in index
    assert (out / "sub" / "moved.md").is_file()
    assert "moved" not in index
    # leaving out that page must not make the next build read all sources again
    again = Sphinx(str(source), str(source), str(out), str(tmp_path / "doctrees"), "html", status=None, warning=StringIO())
    assert again.env.config_status == CONFIG_OK

    html = (out / "sub" / "page.html").read_text()
    assert 'type="text/markdown" href="page.md"' in html
    # the stand-in for the source of the plot is only for Markdown
    assert "hidden.scatter" not in html

    page = (out / "sub" / "page.md").read_text()
    assert "hidden.scatter([1, 2], [3, 4])" in page
    assert "<script" not in page
    targets = re.findall(r"\]\(([^)#]+)", page)
    assert "../index.md" in targets
    assert "../_images/dot.png" in targets
    for target in targets:
        assert (out / "sub" / target).is_file(), target
