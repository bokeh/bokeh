#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Functions for arranging bokeh layout objects.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

import math
from collections import defaultdict
from dataclasses import dataclass
from typing import (
    TYPE_CHECKING,
    Any,
    Callable,
    Iterable,
    Iterator,
    Sequence,
    cast,
    overload,
)

from .core.enums import Location
from .core.property.singletons import Undefined
from .models.layouts import (
    Column,
    FlexBox,
    GridBox,
    LayoutDOM,
    Row,
    Spacer,
)
from .models.plots import GridPlot, Plot
from .models.tools import (
    CopyTool,
    ExamineTool,
    FullscreenTool,
    SaveTool,
    Tool,
    Toolbar,
    ToolProxy,
)
from .models.ui import UIElement

if TYPE_CHECKING:
    from .core.enums import LocationType, SizingModeType
    from .core.property.singletons import UndefinedType
    from .models.tools import _ToolbarOptions as ToolbarOptions

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'column',
    'grid',
    'gridplot',
    'layout',
    'row',
    'Spacer',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@overload
def row(children: list[UIElement], *, sizing_mode: SizingModeType | None = None, **kwargs: Any) -> Row: ...
@overload
def row(*children: UIElement, sizing_mode: SizingModeType | None = None, **kwargs: Any) -> Row: ...

def row(*children: UIElement | list[UIElement], sizing_mode: SizingModeType | None = None, **kwargs: Any) -> Row:
    """ Create a row of Bokeh Layout objects. Forces all objects to
    have the same sizing_mode, which is required for complex layouts to work.

    Args:
        children (list of :class:`~bokeh.models.LayoutDOM` ): A list of instances for
            the row. Can be any of the following - |Plot|,
            :class:`~bokeh.models.Widget`,
            :class:`~bokeh.models.Row`,
            :class:`~bokeh.models.Column`,
            :class:`~bokeh.models.Spacer`.

        sizing_mode (``"fixed"``, ``"stretch_both"``, ``"scale_width"``, ``"scale_height"``, ``"scale_both"`` ): How
            will the items in the layout resize to fill the available space.
            Default is ``"fixed"``. For more information on the different
            modes see :attr:`~bokeh.models.LayoutDOM.sizing_mode`
            description on :class:`~bokeh.models.LayoutDOM`.

    Returns:
        Row: A row of LayoutDOM objects all with the same sizing_mode.

    Examples:

        >>> row(plot1, plot2)
        >>> row(children=[widgets, plot], sizing_mode='stretch_both')
    """
    _children = _parse_children_arg(*children, children=kwargs.pop("children", None))
    _handle_child_sizing(_children, sizing_mode, widget="row")
    return Row(children=_children, sizing_mode=sizing_mode, **kwargs)

@overload
def column(children: list[UIElement], *, sizing_mode: SizingModeType | None = None, **kwargs: Any) -> Column: ...
@overload
def column(*children: UIElement, sizing_mode: SizingModeType | None = None, **kwargs: Any) -> Column: ...

def column(*children: UIElement | list[UIElement], sizing_mode: SizingModeType | None = None, **kwargs: Any) -> Column:
    """ Create a column of Bokeh Layout objects. Forces all objects to
    have the same sizing_mode, which is required for complex layouts to work.

    Args:
        children (list of :class:`~bokeh.models.LayoutDOM` ): A list of instances for
            the column. Can be any of the following - |Plot|,
            :class:`~bokeh.models.Widget`,
            :class:`~bokeh.models.Row`,
            :class:`~bokeh.models.Column`,
            :class:`~bokeh.models.Spacer`.

        sizing_mode (``"fixed"``, ``"stretch_both"``, ``"scale_width"``, ``"scale_height"``, ``"scale_both"`` ): How
            will the items in the layout resize to fill the available space.
            Default is ``"fixed"``. For more information on the different
            modes see :attr:`~bokeh.models.LayoutDOM.sizing_mode`
            description on :class:`~bokeh.models.LayoutDOM`.

    Returns:
        Column: A column of LayoutDOM objects all with the same sizing_mode.

    Examples:

        >>> column(plot1, plot2)
        >>> column(children=[widgets, plot], sizing_mode='stretch_both')
    """
    _children = _parse_children_arg(*children, children=kwargs.pop("children", None))
    _handle_child_sizing(_children, sizing_mode, widget="column")
    return Column(children=_children, sizing_mode=sizing_mode, **kwargs)


type LayoutChild = UIElement | list[LayoutChild]

def layout(*args: LayoutChild, children: list[LayoutChild] | None = None, sizing_mode: SizingModeType | None = None, **kwargs: Any) -> Column:
    """ Create a grid-based arrangement of Bokeh Layout objects.

    Args:
        children (list of lists of :class:`~bokeh.models.LayoutDOM` ): A list of lists of instances
            for a grid layout. Can be any of the following - |Plot|,
            :class:`~bokeh.models.Widget`,
            :class:`~bokeh.models.Row`,
            :class:`~bokeh.models.Column`,
            :class:`~bokeh.models.Spacer`.

        sizing_mode (``"fixed"``, ``"stretch_both"``, ``"scale_width"``, ``"scale_height"``, ``"scale_both"`` ): How
            will the items in the layout resize to fill the available space.
            Default is ``"fixed"``. For more information on the different
            modes see :attr:`~bokeh.models.LayoutDOM.sizing_mode`
            description on :class:`~bokeh.models.LayoutDOM`.

    Returns:
        Column: A column of ``Row`` layouts of the children, all with the same sizing_mode.

    Examples:

        >>> layout([[plot_1, plot_2], [plot_3, plot_4]])
        >>> layout(
                children=[
                    [widget_1, plot_1],
                    [slider],
                    [widget_2, plot_2, plot_3]
                ],
                sizing_mode='fixed',
            )

    """
    _children = _parse_children_arg(*args, children=children)
    grid = _create_grid(_children, sizing_mode, **kwargs)
    assert isinstance(grid, Column) # the top-level layer is always a column
    return grid


@overload
def gridplot(
    children: list[UIElement | None],
    *,
    sizing_mode: SizingModeType | None = None,
    toolbar_location: LocationType | None = "above",
    ncols: int,
    width: int | None = None,
    height: int | None = None,
    toolbar_options: ToolbarOptions | None = None,
    merge_tools: bool = True,
) -> GridPlot:
    ...


@overload
def gridplot(
    children: list[list[UIElement | None]],
    *,
    sizing_mode: SizingModeType | None = None,
    toolbar_location: LocationType | None = "above",
    ncols: None = None,
    width: int | None = None,
    height: int | None = None,
    toolbar_options: ToolbarOptions | None = None,
    merge_tools: bool = True,
) -> GridPlot:
    ...


def gridplot(
    children: list[UIElement | None] | list[list[UIElement | None]],
    *,
    sizing_mode: SizingModeType | None = None,
    toolbar_location: LocationType | None = "above",
    ncols: int | None = None,
    width: int | None = None,
    height: int | None = None,
    toolbar_options: ToolbarOptions | None = None,
    merge_tools: bool = True,
) -> GridPlot:
    ''' Create a grid of plots rendered on separate canvases.

    The ``gridplot`` function builds a single toolbar for all the plots in the
    grid. ``gridplot`` is designed to lay out a set of plots. For general
    grid layout, use the :func:`~bokeh.layouts.layout` function.

    Args:
        children (list or list of lists of |Plot|): An array of plots to display in a
            grid, given as a list of lists of Plot objects. To leave a position
            in the grid empty, pass None for that position in the children list.
            OR list of |Plot| if called with ncols.

        sizing_mode (``"fixed"``, ``"stretch_both"``, ``"scale_width"``, ``"scale_height"``, ``"scale_both"`` ): How
            will the items in the layout resize to fill the available space.
            Default is ``"fixed"``. For more information on the different
            modes see :attr:`~bokeh.models.LayoutDOM.sizing_mode`
            description on :class:`~bokeh.models.LayoutDOM`.

        toolbar_location (``above``, ``below``, ``left``, ``right`` ): Where the
            toolbar will be located, with respect to the grid. Default is
            ``above``. If set to None, no toolbar will be attached to the grid.

        ncols (int, optional): Specify the number of columns you would like in your grid.
            You must only pass an un-nested list of plots (as opposed to a list of lists of plots)
            when using ncols.

        width (int, optional): The width you would like all your plots to be

        height (int, optional): The height you would like all your plots to be.

        toolbar_options (dict, optional) : A dictionary of ``logo``, ``autohide``,
            ``group``, ``group_types`` and ``active_*`` properties of the grid's
            toolbar (an instance of :class:`~bokeh.models.Toolbar`). These take
            precedence over values merged from toolbars of the children. If none
            is supplied, merged values or Toolbar's defaults will be used.

        merge_tools (``True``, ``False``): Combine tools from all child plots into
            a single toolbar.

    Returns:
        GridPlot:

    Examples:

        >>> gridplot([[plot_1, plot_2], [plot_3, plot_4]])
        >>> gridplot([plot_1, plot_2, plot_3, plot_4], ncols=2, width=200, height=100)
        >>> gridplot(
                children=[[plot_1, plot_2], [None, plot_3]],
                toolbar_location='right',
                sizing_mode='fixed',
                toolbar_options={"logo": "grey"},
            )

    '''
    if toolbar_options is None:
        toolbar_options = {}

    # all properties of Toolbar, except tools and these inherited from UIElement
    supported_options = Toolbar.properties().keys() - UIElement.properties().keys() - {"tools"}
    if unsupported_options := toolbar_options.keys() - supported_options:
        raise ValueError(f"Unsupported toolbar options: {', '.join(sorted(unsupported_options))}")

    if toolbar_location:
        if not hasattr(Location, toolbar_location):
            raise ValueError(f"Invalid value of toolbar_location: {toolbar_location}")

    if ncols is not None:
        if not (isinstance(ncols, int) and ncols > 0):
            raise ValueError("ncols must be a positive integer")

    rows: list[Sequence[UIElement | None]] = []
    if ncols:
        flat_children: list[UIElement | None] = []
        for child in children:
            if isinstance(child, list):
                raise ValueError("Cannot provide a nested list when using ncols")
            flat_children.append(child)
        rows.extend(_chunks(flat_children, ncols))
    else:
        for child in children:
            if child is None or isinstance(child, UIElement):
                raise TypeError("Expected a nested list of children when not using ncols")
            rows.append(child)

    # Make the grid
    toolbars: list[Toolbar] = []
    items: list[tuple[LayoutDOM, int, int] | tuple[LayoutDOM, int, int, int, int]] = []

    for y, row in enumerate(rows):
        for x, item in enumerate(row):
            if item is None:
                continue
            elif isinstance(item, LayoutDOM):
                if merge_tools:
                    for plot in item.select(dict(type=Plot)):
                        assert isinstance(plot, Plot)
                        toolbars.append(plot.toolbar)
                        plot.toolbar_location = None

                if width is not None:
                    item.width = width
                if height is not None:
                    item.height = height

                if sizing_mode is not None and _has_auto_sizing(item):
                    item.sizing_mode = sizing_mode

                items.append((item, y, x))
            elif isinstance(item, UIElement):
                continue
            else:
                raise ValueError("Only UIElement and LayoutDOM items can be inserted into a grid")

    def merge(cls: type[Tool], group: list[Tool]) -> Tool | ToolProxy | None:
        if issubclass(cls, (SaveTool, CopyTool, ExamineTool, FullscreenTool)):
            return cls()
        else:
            return None

    tools: list[Tool | ToolProxy] = []

    for toolbar in toolbars:
        tools.extend(toolbar.tools)

    if merge_tools:
        tools = group_tools(tools, merge=merge)

    def map_to_proxy[T](active_tool: T) -> T | ToolProxy:
        if isinstance(active_tool, Tool):
            for tool_or_proxy in tools:
                if isinstance(tool_or_proxy, ToolProxy) and active_tool in tool_or_proxy.tools:
                    return tool_or_proxy
        return active_tool

    logos = [ toolbar.logo for toolbar in toolbars ]
    autohides = [ toolbar.autohide for toolbar in toolbars ]
    active_drags = [ map_to_proxy(toolbar.active_drag) for toolbar in toolbars ]
    active_inspects = [ map_to_proxy(toolbar.active_inspect) for toolbar in toolbars ] # TODO list[Tool]
    active_scrolls = [ map_to_proxy(toolbar.active_scroll) for toolbar in toolbars ]
    active_taps = [ map_to_proxy(toolbar.active_tap) for toolbar in toolbars ]
    active_multis = [ map_to_proxy(toolbar.active_multi) for toolbar in toolbars ]

    def assert_unique[V](values: list[V], name: str) -> V | UndefinedType:
        # explicit options take precedence over values merged from child toolbars
        if name in toolbar_options:
            return Undefined
        n = len(set(values))
        if n == 0:
            return Undefined
        elif n > 1:
            from .util.warnings import warn

            warn(f"found multiple competing values for 'toolbar.{name}' property; using the latest value")
        return values[-1]

    toolbar_props: dict[str, Any] = dict(
        logo=assert_unique(logos, "logo"),
        autohide=assert_unique(autohides, "autohide"),
        active_drag=assert_unique(active_drags, "active_drag"),
        active_inspect=assert_unique(active_inspects, "active_inspect"),
        active_scroll=assert_unique(active_scrolls, "active_scroll"),
        active_tap=assert_unique(active_taps, "active_tap"),
        active_multi=assert_unique(active_multis, "active_multi"),
    )
    toolbar_props.update(toolbar_options)
    toolbar = Toolbar(tools=tools, **{name: value for name, value in toolbar_props.items() if value is not Undefined})

    gp = GridPlot(
        children=items,
        toolbar=toolbar,
        toolbar_location=toolbar_location,
        sizing_mode=sizing_mode,
    )

    return gp

type GridChild = UIElement | None | Sequence[GridChild]
type GridChildren = Sequence[GridChild]

@overload
def grid(children: list[UIElement | list[UIElement | list[Any]]], *, sizing_mode: SizingModeType | None = ...) -> GridBox: ...
@overload
def grid(children: Row | Column, *, sizing_mode: SizingModeType | None = ...) -> GridBox: ...
@overload
def grid(children: list[UIElement | None], *, sizing_mode: SizingModeType | None = ..., nrows: int) -> GridBox: ...
@overload
def grid(children: list[UIElement | None], *, sizing_mode: SizingModeType | None = ..., ncols: int) -> GridBox: ...
@overload
def grid(children: list[UIElement | None], *, sizing_mode: SizingModeType | None = ..., nrows: int, ncols: int) -> GridBox: ...
@overload
def grid(children: str, *, sizing_mode: SizingModeType | None = ...) -> GridBox: ...

def grid(
    children: str | GridChildren | Row | Column = (),
    sizing_mode: SizingModeType | None = None,
    nrows: int | None = None,
    ncols: int | None = None,
) -> GridBox:
    """
    Conveniently create a grid of layoutable objects.

    Grids are created by using ``GridBox`` model. This gives the most control over
    the layout of a grid, but is also tedious and may result in unreadable code in
    practical applications. ``grid()`` function remedies this by reducing the level
    of control, but in turn providing a more convenient API.

    Supported patterns:

    1. Nested lists of layoutable objects. Assumes the top-level list represents
       a column and alternates between rows and columns in subsequent nesting
       levels. One can use ``None`` for padding purpose.

       >>> grid([p1, [[p2, p3], p4]])
       GridBox(children=[
           (p1, 0, 0, 1, 2),
           (p2, 1, 0, 1, 1),
           (p3, 2, 0, 1, 1),
           (p4, 1, 1, 2, 1),
       ])

    2. Nested ``Row`` and ``Column`` instances. Similar to the first pattern, just
       instead of using nested lists, it uses nested ``Row`` and ``Column`` models.
       This can be much more readable that the former. Note, however, that only
       models that don't have ``sizing_mode`` set are used.

       >>> grid(column(p1, row(column(p2, p3), p4)))
       GridBox(children=[
           (p1, 0, 0, 1, 2),
           (p2, 1, 0, 1, 1),
           (p3, 2, 0, 1, 1),
           (p4, 1, 1, 2, 1),
       ])

    3. Flat list of layoutable objects. This requires ``nrows`` and/or ``ncols`` to
       be set. The input list will be rearranged into a 2D array accordingly. One
       can use ``None`` for padding purpose.

       >>> grid([p1, p2, p3, p4], ncols=2)
       GridBox(children=[
           (p1, 0, 0, 1, 1),
           (p2, 0, 1, 1, 1),
           (p3, 1, 0, 1, 1),
           (p4, 1, 1, 1, 1),
       ])

    """
    @dataclass
    class RowNode:
        children: list[RowNode | ColNode | UIElement | None]
    @dataclass
    class ColNode:
        children: list[RowNode | ColNode | UIElement | None]

    @dataclass
    class Item:
        layout: UIElement | None
        r0: int
        c0: int
        r1: int
        c1: int

    @dataclass
    class Grid:
        nrows: int
        ncols: int
        items: list[Item]

    def flatten(layout: RowNode | ColNode | UIElement | None) -> GridBox:
        def gcd(a: int, b: int) -> int:
            a, b = abs(a), abs(b)
            while b != 0:
                a, b = b, a % b
            return a

        def lcm(a: int, *rest: int) -> int:
            for b in rest:
                a = (a*b) // gcd(a, b)
            return a

        def nonempty(child: Grid) -> bool:
            return child.nrows != 0 and child.ncols != 0

        def _flatten(layout: RowNode | ColNode | UIElement | None) -> Grid:
            if isinstance(layout, RowNode):
                children = list(filter(nonempty, map(_flatten, layout.children)))
                if not children:
                    return Grid(0, 0, [])

                nrows = lcm(*[ child.nrows for child in children ])
                ncols = sum(child.ncols for child in children)

                items: list[Item] = []
                offset = 0
                for child in children:
                    factor = nrows//child.nrows

                    for i in child.items:
                        items.append(Item(i.layout, factor*i.r0, i.c0 + offset, factor*i.r1, i.c1 + offset))

                    offset += child.ncols

                return Grid(nrows, ncols, items)
            elif isinstance(layout, ColNode):
                children = list(filter(nonempty, map(_flatten, layout.children)))
                if not children:
                    return Grid(0, 0, [])

                nrows = sum(child.nrows for child in children)
                ncols = lcm(*[ child.ncols for child in children ])

                items = []
                offset = 0
                for child in children:
                    factor = ncols//child.ncols

                    for i in child.items:
                        items.append(Item(i.layout, i.r0 + offset, factor*i.c0, i.r1 + offset, factor*i.c1))

                    offset += child.nrows

                return Grid(nrows, ncols, items)
            else:
                return Grid(1, 1, [Item(layout, 0, 0, 1, 1)])

        grid = _flatten(layout)

        children: list[tuple[UIElement, int, int] | tuple[UIElement, int, int, int, int]] = []
        for i in grid.items:
            if i.layout is not None:
                children.append((i.layout, i.r0, i.c0, i.r1 - i.r0, i.c1 - i.c0))

        return GridBox(children=children)

    layout: RowNode | ColNode | UIElement | None
    if isinstance(children, str):
        raise NotImplementedError
    elif isinstance(children, Sequence):
        children = list(children)
        if nrows is not None or ncols is not None:
            if nrows is not None:
                if not (isinstance(nrows, int) and nrows > 0):
                    raise ValueError("nrows must be a positive integer")
            if ncols is not None:
                if not (isinstance(ncols, int) and ncols > 0):
                    raise ValueError("ncols must be a positive integer")
            flat_children: list[UIElement | None] = []
            for child in children:
                if isinstance(child, Sequence):
                    raise ValueError("Cannot provide a nested list when using nrows or ncols")
                flat_children.append(child)
            N = len(flat_children)
            if N == 0:
                layout = ColNode([])
            else:
                if ncols is None:
                    assert nrows is not None
                    ncols = math.ceil(N/nrows)
                layout = ColNode([ RowNode(list(flat_children[i:i+ncols])) for i in range(0, N, ncols) ])
        else:
            def traverse_list(children: GridChild, level: int = 0) -> RowNode | ColNode | UIElement | None:
                if children is None or isinstance(children, UIElement):
                    return children
                elif isinstance(children, str):
                    raise ValueError("expected a UIElement, None or a list of these, got a string")
                else:
                    container = ColNode if level % 2 == 0 else RowNode
                    return container([ traverse_list(child, level+1) for child in children ])

            layout = traverse_list(children)
    elif isinstance(children, LayoutDOM):
        def is_usable(child: FlexBox) -> bool:
            return _has_auto_sizing(child) and child.spacing == 0

        def traverse_layout(item: UIElement, top_level: bool = False) -> RowNode | ColNode | UIElement:
            if isinstance(item, FlexBox) and (top_level or is_usable(item)):
                container = ColNode if isinstance(item, Column) else RowNode
                return container([ traverse_layout(child) for child in item.children ])
            else:
                return item

        layout = traverse_layout(children, top_level=True)
    else:
        raise ValueError("expected a sequence, string, Row or Column")

    grid = flatten(layout)

    if sizing_mode is not None:
        grid.sizing_mode = sizing_mode

        for entry in grid.children:
            item = entry[0]
            if isinstance(item, LayoutDOM) and _has_auto_sizing(item):
                item.sizing_mode = sizing_mode

    return grid

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

type MergeFn[T] = Callable[[type[T], list[T]], Tool | ToolProxy | None]

@dataclass
class ToolEntry:
    tool: Tool
    props: Any

def group_tools(tools: list[Tool | ToolProxy], *, merge: MergeFn[Tool] | None = None,
        ignore: set[str] | None = None) -> list[Tool | ToolProxy]:
    """ Group common tools into tool proxies. """
    by_type: defaultdict[type[Tool], list[ToolEntry]] = defaultdict(list)
    computed: list[Tool | ToolProxy] = []

    if ignore is None:
        ignore = {"overlay", "renderers", "axis_labels"}

    for tool in tools:
        if isinstance(tool, ToolProxy):
            computed.append(tool)
        else:
            props = tool.properties_with_values()
            filtered_props = {k: v for k, v in props.items() if k not in ignore}
            by_type[tool.__class__].append(ToolEntry(tool, filtered_props))

    for cls, entries in by_type.items():
        if merge is not None:
            merged = merge(cls, [entry.tool for entry in entries])
            if merged is not None:
                computed.append(merged)
                continue

        items: list[ToolEntry | None] = list(entries)
        for i, head in enumerate(items):
            if head is None:
                continue
            items[i] = None
            group: list[Tool] = [head.tool]
            for j in range(i + 1, len(items)):
                item = items[j]
                if item is not None and item.props == head.props:
                    group.append(item.tool)
                    items[j] = None

            if merge is not None and (merged := merge(cls, group)) is not None:
                computed.append(merged)
            else:
                computed.append(ToolProxy(tools=group))

    return computed

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _has_auto_sizing(item: LayoutDOM) -> bool:
    return item.sizing_mode is None and item.width_policy == "auto" and item.height_policy == "auto"

def _parse_children_arg[T](*args: T | list[T], children: list[T] | None = None) -> list[T]:
    # Set-up Children from args or kwargs
    if len(args) > 0 and children is not None:
        raise ValueError("'children' keyword cannot be used with positional arguments")

    if not children:
        if len(args) == 1:
            [arg] = args
            if isinstance(arg, list):
                return arg

        # Lists mixed with other positional arguments are excluded by signatures of callers.
        return cast(list[T], list(args))

    return children

def _handle_child_sizing(children: list[UIElement], sizing_mode: SizingModeType | None, *, widget: str) -> None:
    for item in children:
        if isinstance(item, LayoutDOM):
            if sizing_mode is not None and _has_auto_sizing(item):
                item.sizing_mode = sizing_mode
        elif not isinstance(item, UIElement):
            raise ValueError(f"Only LayoutDOM items can be inserted into a {widget}. Tried to insert: {item} of type {type(item)}")

def _create_grid(iterable: Iterable[LayoutChild], sizing_mode: SizingModeType | None, layer: int = 0, **kwargs: Any) -> Row | Column:
    """Recursively create grid from input lists."""
    return_list: list[UIElement] = []
    for item in iterable:
        if isinstance(item, list):
            return_list.append(_create_grid(item, sizing_mode, layer + 1))
        elif isinstance(item, LayoutDOM):
            if sizing_mode is not None and _has_auto_sizing(item):
                item.sizing_mode = sizing_mode
            return_list.append(item)
        elif isinstance(item, UIElement):
            return_list.append(item)
        else:
            raise ValueError(
                f"""Only LayoutDOM items can be inserted into a layout.
                Tried to insert: {item} of type {type(item)}""",
            )
    if layer % 2 == 0:
        return column(children=return_list, sizing_mode=sizing_mode, **kwargs)
    else:
        return row(children=return_list, sizing_mode=sizing_mode, **kwargs)

def _chunks[T](l: Sequence[T], ncols: int) -> Iterator[Sequence[T]]:
    """Yield successive n-sized chunks from list, l."""
    assert isinstance(ncols, int), "ncols must be an integer"
    for i in range(0, len(l), ncols):
        yield l[i: i + ncols]

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
