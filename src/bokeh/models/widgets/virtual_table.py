#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' A lightweight table widget with virtual rendering of rows.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAssignmentType=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
from typing import TYPE_CHECKING, Any

# Bokeh imports
from ...core.enums import BuiltinFormatter, TextAlign
from ...core.property.container import List
from ...core.property.dataspec import ColorSpec
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.instance import Instance, InstanceDefault
from ...core.property.nullable import Nullable
from ...core.property.numeric import NonNegative, Positive
from ...core.property.override import Override
from ...core.property.primitive import Bool, Int, String
from ...core.property.required import Required
from ...model import Model
from ..sources import ColumnarDataSource, ColumnDataSource, IndexedSubset
from .widget import Widget

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "VirtualColumn",
    "VirtualTable",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class VirtualColumn(Model):
    ''' A column of a ``VirtualTable``.

    '''

    if TYPE_CHECKING:
        def __init__(self, *args: Any, **kwargs: Any) -> None: ...

    field = Required(String, help="""
    The name of the field mapping to a column in the data source.
    """)

    title = Nullable(String, help="""
    The title of this column. If not set, the column's field is used instead.
    """)

    width = Nullable(NonNegative(Int), help="""
    The width of this column in pixels.

    If not set, the column takes a share of the remaining width of the table,
    but no less than a minimum width.

    Resizing the column by dragging the right edge of its title sets this
    property, when the drag ends.
    """)

    align = Enum(TextAlign, default="left", help="""
    The horizontal alignment of contents of this column, including its title.
    """)

    text_color = ColorSpec(default=None, help="""
    The color of the text of this column's cells. A field name can be used to
    give each row its own color, also with a color mapper, e.g.
    ``linear_cmap("price", "Viridis256", low=0, high=100)``.

    Color mappers without ``low`` and ``high`` map values of all rows of the
    data source, also of those that are filtered out.
    """)

    background_color = ColorSpec(default=None, help="""
    The background color of this column's cells. A field name can be used to
    give each row its own color, also with a color mapper, e.g.
    ``factor_cmap("region", "Category10_5", regions)``.

    Color mappers without ``low`` and ``high`` map values of all rows of the
    data source, also of those that are filtered out.
    """)

    format = Nullable(String, help="""
    The format of values of this column, interpreted by ``formatter``. If not
    set, values are displayed as they are, unless ``formatter`` is an instance
    of ``CustomJSHover``.

    Only the displayed text is formatted. Sorting and editing use the values
    in the data source.
    """)

    formatter = Either(Enum(BuiltinFormatter), Instance(".models.tools.CustomJSHover"), default="numeral", help="""
    Either a named value formatter, which interprets ``format``, or an instance
    of ``CustomJSHover``, which receives ``format`` (an empty string if not set)
    and special variables ``index`` (of the row in the data source) and ``field``.

    For example, use ``format="0,0.00"`` with the default ``"numeral"`` formatter
    for numbers, ``format="%Y-%m-%d"`` with ``"datetime"`` for dates and times,
    or ``format="%.3e"`` with ``"printf"``.
    """)

    sortable = Bool(True, help="""
    Whether this column can be sorted by clicking its title. The table has
    to be sortable as well.
    """)

    resizable = Bool(True, help="""
    Whether this column can be resized by dragging the right edge of its title.
    The table has to have ``resizable_columns`` enabled as well.
    """)

    editable = Bool(True, help="""
    Whether cells of this column can be edited. The table has to be editable
    as well.
    """)

    visible = Bool(True, help="""
    Whether this column is displayed.
    """)

class VirtualTable(Widget):
    ''' A lightweight table that renders only the rows in its viewport.

    Unlike ``DataTable``, this table doesn't depend on any external libraries,
    so it doesn't require the ``bokeh-tables`` bundle. Rows have a fixed height
    and columns have widths that don't depend on their contents, which allows
    to display large data sets efficiently.

    Rows can be filtered (with ``view``), selected (synchronized with the data
    source's selection), sorted by one or more columns and, if enabled, edited
    as plain text. Edits of numeric columns are converted to numbers, and edits
    of boolean columns accept ``true`` or ``false`` (in any case) and ``1`` or
    ``0``. If enabled, columns can be resized by dragging the right edges of
    their titles.

    Ctrl or Cmd + C copies selected rows (or the active cell, if no rows are
    selected) as tab-separated text with a header row, which can be pasted into
    spreadsheet applications. Values are copied as displayed, i.e. formatted,
    or with Ctrl or Cmd + Shift + C as raw values, e.g. numbers without units
    or thousands separators and dates as timestamps.

    '''

    if TYPE_CHECKING:
        def __init__(self, *args: Any, **kwargs: Any) -> None: ...

    source = Instance(ColumnarDataSource, default=InstanceDefault(ColumnDataSource), help="""
    The data source of the table.
    """)

    view = Instance(IndexedSubset, default=InstanceDefault(IndexedSubset), help="""
    A view into the data source, which determines which rows are displayed.

    By default all rows are displayed. Use a filter, e.g. ``BooleanFilter``,
    ``IndexFilter`` or ``CustomJSFilter``, to display only some of them. Rows
    that are filtered out keep their selection, unless the table is not
    ``multi_selectable`` and a row is selected in the table.
    """)

    columns = List(Instance(VirtualColumn), help="""
    The columns of the table.
    """)

    selectable = Either(Bool(True), Enum("checkbox"), help="""
    Whether rows can be selected. Using ``"checkbox"`` additionally shows a
    column with a checkbox in each row and, if ``multi_selectable``, one in
    the header to select all rows.

    By default, clicking a row or moving to it with arrow keys, Page Up/Down,
    Home or End only activates (highlights) it. Space or Enter toggles the
    selection of the active row, and Ctrl or Cmd + click toggles a clicked row.
    Shift + click, Shift + Space and Shift + Enter add the range of rows from
    the row of the previous selection change. See ``select_on_activate`` for
    selecting rows on activation.
    """)

    multi_selectable = Bool(True, help="""
    Whether multiple rows can be selected.
    """)

    select_on_activate = Bool(False, help="""
    Whether activating a row (by clicking it or moving to it with the keyboard)
    also selects it, replacing the selection. Ctrl or Cmd + click then toggles
    a row, and Shift + click or Shift + arrow keys select a range of rows.
    """)

    sortable = Bool(True, help="""
    Whether the table can be sorted by clicking column titles. Clicking cycles
    through ascending, descending and the original order. Shift + click adds
    a column to sort by rows that are equal in the previously sorted columns,
    or changes its order if it's already sorted. Sorting only affects the
    displayed order, not the data source.
    """)

    resizable_columns = Bool(False, help="""
    Whether columns can be resized by dragging the right edge of their titles,
    which sets their ``width`` when the drag ends. Only columns that are
    resizable themselves can be resized.
    """)

    editable = Bool(False, help="""
    Whether cells can be edited, by double click or by pressing F2.
    Only columns that are editable themselves can be edited.
    """)

    show_header = Bool(True, help="""
    Whether to show a header row with column titles.
    """)

    show_index = Bool(False, help="""
    Whether to show a column with row indices in the data source.
    """)

    index_header = String("#", help="""
    The title of the index column, if shown.
    """)

    index_width = Nullable(NonNegative(Int), help="""
    The width of the index column in pixels, if shown. If not set, the column
    fits the largest index.
    """)

    row_height = Positive(Int, default=25, help="""
    The height of each row in pixels. All rows have the same height.
    """)

    scroll_to_selection = Bool(True, help="""
    Whether to scroll to the first selected row when the selection changes
    outside the table and no selected row is in the viewport.
    """)

    _width = Override(default=600)

    _height = Override(default=400)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
