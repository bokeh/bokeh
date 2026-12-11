#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

import pytest

from bokeh.embed.resources import requirements_for_objs
from bokeh.models import (
    ColumnDataSource,
    CustomJSHover,
    VirtualColumn,
    VirtualTable,
)


class TestVirtualColumn:
    def test_text_color(self) -> None:
        assert VirtualColumn(field="name", text_color="color").text_color == "color"
        assert VirtualColumn(field="name", text_color="red").text_color == "red"

    def test_width(self) -> None:
        assert VirtualColumn(field="name").width is None
        with pytest.raises(ValueError):
            VirtualColumn(field="name", width=-1)

    def test_format(self) -> None:
        column = VirtualColumn(field="name")
        assert column.format is None
        assert column.formatter == "numeral"

        column = VirtualColumn(field="name", format="%Y", formatter="datetime")
        assert column.format == "%Y"
        assert column.formatter == "datetime"

        hover = CustomJSHover(code="return value")
        assert VirtualColumn(field="name", formatter=hover).formatter is hover

        with pytest.raises(ValueError):
            VirtualColumn(field="name", formatter="invalid") # type: ignore[arg-type]


class TestVirtualTable:
    def test_selectable(self) -> None:
        table = VirtualTable()
        assert table.selectable is True
        table.selectable = "checkbox"
        table.selectable = False
        with pytest.raises(ValueError):
            table.selectable = "radio" # type: ignore[assignment]

    def test_row_height(self) -> None:
        table = VirtualTable()
        with pytest.raises(ValueError):
            table.row_height = 0

    def test_requires_only_widgets_bundle(self) -> None:
        source = ColumnDataSource(data=dict(name=["a"]))
        table = VirtualTable(source=source, columns=[VirtualColumn(field="name")])
        components = requirements_for_objs([table]).components
        assert "bokeh/widgets" in components
        assert "bokeh/tables" not in components
