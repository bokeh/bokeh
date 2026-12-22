#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

# External imports
import pytest

# Bokeh imports
from bokeh.core.serialization import Serializer
from bokeh.document import Document
from bokeh.model import get_class
from bokeh.models import (
    CDSView,
    ColumnDataSource,
    CustomJS,
    DataTable,
    GroupFilter,
    IndexedSubset,
)
from bokeh.plotting import figure
from bokeh.util.warnings import BokehDeprecationWarning


def test_indexed_subset() -> None:
    assert IndexedSubset is CDSView
    assert get_class("CDSView") is IndexedSubset
    with pytest.raises(KeyError):
        get_class("IndexedSubset")
    view = IndexedSubset(filter=GroupFilter(field_name="kind", group="a"))
    source = ColumnDataSource(data=dict(x=[1, 2], kind=["a", "b"]))
    p = figure()
    renderer = p.scatter("x", "x", source=source, view=view)
    table = DataTable(source=source, view=view)
    source.selected.indices = [0]
    source.stream(dict(x=[3], kind=["a"]))
    assert table.view is renderer.view is view
    assert source.selected.indices == [0]
    doc = Document()
    doc.add_root(view)
    data = doc.to_json(deferred=False)
    assert data["roots"][0]["name"] == "CDSView"
    [copy] = Document.from_json(data).roots
    assert type(copy) is IndexedSubset
    assert isinstance(copy.filter, GroupFilter)
    assert copy.filter.field_name == "kind"


def test_filter_names() -> None:
    with pytest.warns(BokehDeprecationWarning, match="field_name") as caught:
        old = GroupFilter(column_name="kind", group="a")
    assert len(caught) == 1
    assert caught[0].filename == __file__
    assert GroupFilter("kind", "a").field_name == "kind"
    new = GroupFilter(field_name="kind", group="a")
    for f in [new, old]:
        assert f.field_name == f.column_name == "kind"
        assert Serializer().encode(f)["attributes"] == {"column_name": "kind", "group": "a"}
        changes = []

        def callback(attr, old, new):
            changes.append((attr, old, new))

        f.on_change("field_name", callback)
        f.field_name = "species"
        assert f.column_name == "species"
        f.remove_on_change("column_name", callback)
        f.column_name = "kind"
        assert f.field_name == "kind"
        assert changes == [("column_name", "kind", "species")]
    with pytest.raises(ValueError, match="only one"):
        GroupFilter(field_name="a", column_name="b", group=1)


def test_js_remove_on_change() -> None:
    f = GroupFilter(field_name="kind", group="a")
    a, b = CustomJS(), CustomJS()
    f.js_on_change("field_name", a, a, b)
    assert f.js_property_callbacks == {"change:column_name": [a, b]}
    doc = Document()
    doc.add_root(f)
    changes = []
    doc.on_change(changes.append)
    with pytest.raises(ValueError):
        f.js_remove_on_change("field_name", a, CustomJS())
    assert f.js_property_callbacks == {"change:column_name": [a, b]}
    assert not changes
    f.js_remove_on_change("change:field_name", a)
    assert f.js_property_callbacks == {"change:column_name": [b]}
    f.js_remove_on_change("column_name", b)
    assert not f.js_property_callbacks
    assert [event.attr for event in changes] == ["js_property_callbacks"]*2
    with pytest.raises(ValueError):
        f.js_remove_on_change("column_name", b)
    with pytest.raises(ValueError):
        f.js_remove_on_change("group")
    f.js_on_change("streaming", a)
    f.js_remove_on_change("streaming", a)
    assert not f.js_property_callbacks


@pytest.mark.parametrize(("fit", "mode"), [(True, "force_fit"), (False, "none")])
def test_table_sizing(fit: bool, mode: str) -> None:
    assert DataTable().fit_columns is None
    assert DataTable(fit_columns=None).fit_columns is None
    with pytest.warns(BokehDeprecationWarning, match=mode) as caught:
        table = DataTable(fit_columns=fit, autosize_mode="fit_columns")
    assert len(caught) == 1
    assert caught[0].filename == __file__
    assert table.fit_columns is fit
    assert table.autosize_mode == "fit_columns"
    doc = Document()
    doc.add_root(table)
    [copy] = Document.from_json(doc.to_json(deferred=False)).roots
    assert isinstance(copy, DataTable)
    assert copy.fit_columns is fit
    assert copy.autosize_mode == "fit_columns"
    copy.fit_columns = None
    with pytest.warns(BokehDeprecationWarning, match=mode):
        copy.fit_columns = fit
