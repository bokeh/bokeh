#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

# Standard library imports
from pathlib import Path

# External imports
import pytest

# Bokeh imports
from bokeh.document import Document
from bokeh.embed import (
    EmbedBuildError,
    EmbedResult,
    EmbedRoot,
    EmbedValidationError,
    components,
    embed,
    embed_server,
    file_html,
)
from bokeh.embed.resources import requirements_for_objs, use_tables
from bokeh.models import DataTable, Div, Slider
from bokeh.resources import CDN
from bokeh.themes import Theme


def test_snapshot_and_targets(tmp_path: Path) -> None:
    a = Div(name="twin", text="before</script><script>unexpected()")
    b = Slider(name="twin", start=0, end=1, value=0)
    result = embed({"left": a, "right": b})
    assert a.document is b.document is None
    a.text = "after"
    fragment = result.fragment()
    assert list(fragment.divs) == ["left", "right"]
    assert fragment.divs != result.fragment().divs
    assert fragment.html.index(fragment.divs["left"]) < fragment.html.index(fragment.divs["right"])
    assert fragment.html.endswith(fragment.script)
    assert "before" in fragment.script and "after" not in fragment.script
    assert "</script><script>unexpected()" not in fragment.html
    assert "cdn.bokeh.org" not in fragment.html
    assert "cdn.bokeh.org" in result.page(CDN)
    template = tmp_path / "host.html"
    template.write_text("{% block contents %}{{ msg }}{{ roots.right.html }}{{ roots.left.html }}{% endblock %}")
    page = result.page("none", template=template, template_variables={"msg": "host-marker"})
    assert page.index("host-marker") < page.index(b.id) < page.index(a.id)


def test_document_and_resources() -> None:
    doc = Document(title="one & two")
    root = Div(text="example")
    doc.add_root(root)
    doc.add_root(DataTable())
    result = embed(doc, theme=Theme(json={"attrs": {"Div": {"width": 123}}}))
    assert root.document is doc and root.width is None
    assert "one &amp; two" in result.page("inline")
    assert [m.key for m in result.fragment().mounts] == ["root-0", "root-1"]
    assert result.requires.components == ("bokeh/core", "bokeh/widgets", "bokeh/tables")
    assert requirements_for_objs([doc, root]).components == result.requires.components
    assert requirements_for_objs([]).components == ("bokeh/core",)
    assert use_tables(set(doc.roots))
    assert "bokeh-tables" in result.page("cdn")
    assert "bokeh-tables" in file_html(doc, CDN)
    assert root.id in components(root)[0]
    assert [r.key for r in embed({"rows": doc}).roots] == ["rows:0", "rows:1"]
    assert [r.key for r in embed([root]).roots] == ["root-0"]


def test_host_document() -> None:
    doc = Document()
    doc.add_root(Div(text="first"))
    doc.add_root(Div(text="last"))
    result = EmbedResult(source={"kind": "standalone", "documents": [doc.to_json(deferred=False)]},
                         roots=(EmbedRoot("chosen", 0, 1),), requires=requirements_for_objs([doc]))
    assert result.fragment().mounts[0].id == doc.roots[1].id
    assert result.fragment().requirements is result.requires
    result.source.clear()
    assert result.source["kind"] == "standalone"
    with pytest.raises(EmbedValidationError):
        EmbedResult(result.source, (EmbedRoot("bad", 0, 2),))


def test_validation() -> None:
    root = Div()
    with pytest.raises(EmbedBuildError):
        embed([root, root])
    with pytest.raises(EmbedBuildError):
        embed(Document())
    root.on_change("text", lambda attr, old, new: None)
    with pytest.raises(EmbedBuildError):
        embed(root, callback_policy="error")
    assert root.id in embed(root, callback_policy="suppress").fragment().script


def test_session() -> None:
    url = "https://example.test/prefix/app"
    result = embed_server(url, arguments={"title": "a & b"}, headers={"X-Test": "yes"}, session_id="existing")
    fragment = result.fragment()
    assert f"{url}/autoload.js" in fragment.html
    assert "resources=none" in fragment.html
    assert "resources=none" not in result.fragment("server").html
    assert "title=a+%26+b" in fragment.html
    assert "X-Test" in fragment.script and "Bokeh-Session-Id" in fragment.script
    assert "bokeh-absolute-url" not in embed_server(url, relative_urls=True).fragment().script
    token = embed_server(".", token="abc", roots={"main": "p1"})
    assert list(token.fragment().divs) == ["main"]
    assert "autoload.js" not in token.fragment().script
    with pytest.raises(EmbedBuildError):
        embed_server(url, token="x", session_id="y")
    with pytest.raises(EmbedBuildError):
        embed_server(url, headers={"X-Test": "</script>"})
    with pytest.raises(EmbedBuildError):
        embed_server("ws://example.test")
