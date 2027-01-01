#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Models for representing top-level plot objects.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportArgumentType=false, reportAssignmentType=false, reportAttributeAccessIssue=false, reportGeneralTypeIssues=false, reportInconsistentOverload=false, reportOperatorIssue=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from contextlib import contextmanager
from math import isfinite, pi
from numbers import Real
from typing import (
    TYPE_CHECKING,
    Any,
    Generator,
    Literal,
    Self,
    cast,
    overload,
)

from ..core.collections import Many
from ..core.enums import (
    Location,
    OutputBackend,
    Place,
    PlaceType,
    ResetPolicy,
    WindowAxis,
)
from ..core.has_props import abstract
from ..core.property.container import Dict, List, Tuple
from ..core.property.either import Either
from ..core.property.enum import Enum
from ..core.property.include import Include
from ..core.property.instance import Instance, InstanceDefault
from ..core.property.nullable import Nullable
from ..core.property.override import Override
from ..core.property.primitive import (
    Bool,
    Int,
    Null,
    Num,
    String,
)
from ..core.property.readonly import Readonly
from ..core.property.struct import Optional, Struct
from ..core.property_mixins import ScalarFillProps, ScalarHatchProps, ScalarLineProps
from ..core.query import find
from ..core.serialization import DeserializationError
from ..core.validation import error, warning
from ..core.validation.errors import (
    BAD_EXTRA_RANGE_NAME,
    INCOMPATIBLE_SCALE_AND_RANGE,
    INVALID_PROPERTY_VALUE,
    REPEATED_LAYOUT_CHILD,
    REQUIRED_RANGE,
    REQUIRED_SCALE,
)
from ..core.validation.warnings import MISSING_RENDERERS
from ..model import Model
from .annotations import Annotation, Label, Legend, Title
from .axes import AngularAxis, Axis, PolarAxis, RadialAxis
from .coordinates import CartesianMapping, CoordinateMapping, PlotMapping, PolarMapping
from .dom import HTML
from .glyph import Glyph
from .glyphs import PolarSector
from .grids import Grid, PolarGrid
from .layouts import GridCommon, LayoutDOM
from .nodes import Coordinate
from .ranges import (
    DataRange1d,
    FactorRange,
    Range,
    Range1d,
)
from .renderers import (
    CompositeRenderer,
    DataRenderer,
    GlyphRenderer,
    Renderer,
    TileRenderer,
)
from .scales import (
    CategoricalScale,
    LinearScale,
    LogScale,
    Scale,
)
from .sources import ColumnDataSource, IndexedDataSource
from .tiles import TileSource, WMTSTileSource
from .tools import (
    HoverTool,
    Tool,
    Toolbar,
    ToolProxy,
)
from .ui import StyledElement

if TYPE_CHECKING:
    import xyzservices

    from ..core.types import ID
    from ..document.origin import Setter

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'GridPlot',
    'Plot',
    'PolarPlot',
    'XYPlot',
)

def LRTB(type: Any) -> Struct:
    return Struct(left=type, right=type, top=type, bottom=type)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class Plot(LayoutDOM):
    ''' Model representing a plot, containing glyphs, guides, annotations.

    '''

    @classmethod
    def _new(cls, id: ID) -> Self:
        if cls is Plot:
            raise DeserializationError("Plot is abstract. Regenerate serialized plots as XYPlot")
        return cast(Self, super()._new(id))

    def __init__(self, **kwargs: Any) -> None:
        if type(self) is Plot:
            raise TypeError("Plot is abstract. Use XYPlot or figure")
        super().__init__(**kwargs)
        if not isinstance(getattr(self, "coordinate_system", None), PlotMapping):
            raise TypeError("A concrete plot requires a coordinate mapping property")

    coordinate_system: PlotMapping

    def _coordinates_error(self, coordinates: CoordinateMapping | None) -> str | None:
        return None

    def _iter_renderers(self) -> Generator[Renderer]:
        pending = [*self.renderers, *self.center, *self.above, *self.below, *self.left, *self.right]
        seen: set[Model] = set()
        while pending:
            renderer = pending.pop()
            if renderer in seen:
                continue
            seen.add(renderer)
            if isinstance(renderer, Renderer):
                yield renderer
            if isinstance(renderer, CompositeRenderer):
                pending.extend(renderer.renderers)

    def _renderer_coordinate_error(self, renderer: Renderer) -> str | None:
        if (problem := self._coordinates_error(renderer.coordinates)) is not None:
            return problem
        if isinstance(renderer, DataRenderer):
            mapping = renderer.coordinates.get_mapping(self.coordinate_system) if renderer.coordinates is not None else self.coordinate_system
            return renderer.coordinate_error(mapping)
        return None

    @error(INVALID_PROPERTY_VALUE)
    def _check_coordinate_renderers(self) -> str | None:
        for renderer in self._iter_renderers():
            if (problem := self._renderer_coordinate_error(renderer)) is not None:
                return f"{problem}: {renderer} [{self}]"
        return None

    def apply_theme(self, property_values: dict[str, Any]) -> None:
        if "coordinate_system" in property_values:
            raise RuntimeError("Plot.coordinate_system is a readonly property. Set it during construction")
        super().apply_theme(property_values)

    def _set_from_json(self, name: str, value: Any, *, setter: Setter | None = None) -> None:
        # Deserialization binds the initial mapper before its default is read.
        # Later protocol patches must respect the construction-time choice.
        if name == "coordinate_system" and any(name in values for values in (
            self._property_values, self._materialized_defaults, self._materialized_themed_defaults,
        )):
            raise RuntimeError("Plot.coordinate_system is a readonly property. Set it during construction")
        super()._set_from_json(name, value, setter=setter)

    def select(self, *args, **kwargs) -> Many[Model]:
        ''' Query this object and all of its references for objects that
        match the given selector.

        There are a few different ways to call the ``select`` method.
        The most general is to supply a JSON-like query dictionary as the
        single argument or as keyword arguments:

        Args:
            selector (JSON-like) : some sample text

        Keyword Arguments:
            kwargs : query dict key/values as keyword arguments

        Additionally, for compatibility with ``Model.select``, a selector
        dict may be passed as ``selector`` keyword argument, in which case
        the value of ``kwargs['selector']`` is used for the query.

        For convenience, queries on just names can be made by supplying
        the ``name`` string as the single parameter:

        Args:
            name (str) : the name to query on

        Also queries on just type can be made simply by supplying the
        ``Model`` subclass as the single parameter:

        Args:
            type (Model) : the type to query on

        Returns:
            Many[Model]

        Examples:

            .. code-block:: python

                # These three are equivalent
                p.select(selector={"type": HoverTool})
                p.select({"type": HoverTool})
                p.select(HoverTool)

                # These two are also equivalent
                p.select({"name": "mycircle"})
                p.select("mycircle")

                # Keyword arguments can be supplied in place of selector dict
                p.select({"name": "foo", "type": HoverTool})
                p.select(name="foo", type=HoverTool)

        '''

        selector = _select_helper(args, kwargs)

        # Want to pass selector that is a dictionary
        return Many(find(self.references(), selector))

    def _guides[T: Renderer](self, cls: type[T], *names: str) -> Many[T]:
        """ Collect owned guides in layout order without following model references. """
        return Many(dict.fromkeys(
            obj
            for name in names or ("renderers", "above", "below", "left", "right", "center")
            for obj in getattr(self, name)
            if isinstance(obj, cls)
        ))

    def _first[T](self, objects: Many[T], description: str, plural_accessor: str) -> T:
        first = objects.first
        if first is None:
            raise LookupError(
                f"This plot has no {description}. Use plot.{plural_accessor} to access the collection, including when it is empty.",
            )
        return first

    @property
    def legend(self) -> Legend:
        ''' The first |Legend| object.

        Raises:
            LookupError: if this plot has no legends. Use :attr:`legends` for optional access.

        '''
        return self._first(self.legends, "legend", "legends")

    @property
    def legends(self) -> Many[Legend]:
        ''' Collection of all |Legend| objects.

        '''
        return Many(
            obj
            for side in ("above", "below", "left", "right", "center")
            for obj in getattr(self, side, [])
            if isinstance(obj, Legend)
        )

    @property
    def hover(self) -> HoverTool:
        ''' The first :class:`~bokeh.models.tools.HoverTool` object.

        Raises:
            LookupError: if this plot has no hover tools. Use :attr:`hovers` for optional access.

        '''
        return self._first(self.hovers, "hover tool", "hovers")

    @property
    def hovers(self) -> Many[HoverTool]:
        ''' Collection of all :class:`~bokeh.models.tools.HoverTool` objects.

        '''
        return Many(obj for obj in self.tools if isinstance(obj, HoverTool))

    @property
    def tools(self) -> list[Tool | ToolProxy]:
        return self.toolbar.tools

    @tools.setter
    def tools(self, tools: list[Tool]):
        self.toolbar.tools = tools

    def add_layout(self, obj: Renderer | StyledElement, place: PlaceType = "center") -> None:
        ''' Adds an object to the plot in the specified place.

        If the renderer is already a part of a plot, this operation will move
        it to the new location. If you need finer control than this, you can
        manipulate ``left``, ``right``, ``above``, ``below`` or ``center``
        Plot's properties manually.

        Args:
            obj (Renderer) : the object to add to the Plot
            place (str, optional) : where to add the object (default: 'center')
                Valid places are: 'left', 'right', 'above', 'below', 'center'.

        Returns:
            None

        '''
        if place not in Place:
            from ..util.strings import nice_join

            raise ValueError(
                f"Invalid place '{place}' specified. Valid place values are: {nice_join(Place)}",
            )

        for name in Place:
            panel = getattr(self, name)
            while obj in panel:
                panel.remove(obj)

        getattr(self, place).append(obj)

    def add_tools(self, *tools: Tool | str) -> None:
        ''' Adds tools to the plot.

        Args:
            *tools (Tool) : the tools to add to the Plot

        Returns:
            None

        '''
        for tool in tools:
            if isinstance(tool, str):
                tool_obj = Tool.from_string(tool)
            elif isinstance(tool, Tool):
                tool_obj = tool
            else:
                raise ValueError(f"expected a string or Tool instance, got {tool!r}")

            self.toolbar.tools.append(tool_obj)

    def remove_tools(self, *tools: Tool) -> None:
        ''' Removes tools from the plot.

        Args:
            *tools (Tool) : the tools to remove from the Plot

        Returns:
            None

        '''
        for tool in tools:
            if not isinstance(tool, Tool):
                raise ValueError("All arguments to remove_tool must be Tool subclasses.")
            elif tool not in self.toolbar.tools:
                from ..util.strings import nice_join

                raise ValueError(f"Invalid tool {tool} specified. Available tools are {nice_join(self.toolbar.tools)}")
            self.toolbar.tools.remove(tool)

    @overload
    def add_glyph(self, glyph: Glyph, **kwargs: Any) -> GlyphRenderer: ...
    @overload
    def add_glyph(self, source: IndexedDataSource, glyph: Glyph, **kwargs: Any) -> GlyphRenderer: ...

    def add_glyph(self, source_or_glyph: Glyph | IndexedDataSource, glyph: Glyph | None = None, **kwargs: Any) -> GlyphRenderer:
        ''' Adds a glyph to the plot with associated data sources and ranges.

        This function will take care of creating and configuring a Glyph object,
        and then add it to the plot's list of renderers.

        Args:
            source_or_glyph (Glyph | IndexedDataSource): a data source for the
                glyphs or a glyph to add to the Plot
            source (IndexedDataSource) : a data source for the glyphs to all use
            glyph (Glyph) : the glyph to add to the Plot


        Keyword Arguments:
            Any additional keyword arguments are passed on as-is to the
            Glyph initializer.

        Returns:
            GlyphRenderer

        '''
        if isinstance(source_or_glyph, IndexedDataSource):
            source = source_or_glyph
        else:
            source, glyph = ColumnDataSource(), source_or_glyph

        if not isinstance(source, IndexedDataSource):
            raise ValueError("'source' argument to add_glyph() must be IndexedDataSource subclass")

        if not isinstance(glyph, Glyph):
            raise ValueError("'glyph' argument to add_glyph() must be Glyph subclass")

        g = GlyphRenderer(data_source=source, glyph=glyph, **kwargs)
        if (problem := self._renderer_coordinate_error(g)) is not None:
            raise ValueError(problem)
        self.renderers.append(g)
        return g

    @contextmanager
    def hold(self, *, render: bool) -> Generator[None]:
        ''' Takes care of turning a property on and off within a scope.

        Args:
            render (bool) :
                Turns the property hold_render on and off.
        '''
        if render:
            self.hold_render = True
            try:
                yield
            finally:
                self.hold_render = False

    @warning(MISSING_RENDERERS)
    def _check_missing_renderers(self) -> str | None:
        if len(self.renderers) == 0 and len([x for x in self.center if isinstance(x, Annotation)]) == 0:
            return str(self)

    title = Either(Null, Instance(Title), default=InstanceDefault(Title, text=""), help="""
    A title for the plot. Can be a text string or a Title annotation.
    """).accepts(String, lambda text: Title(text=text))

    title_location = Nullable(Enum(Location), default="above", help="""
    Where the title will be located. Titles on the left or right side
    will be rotated.
    """)

    outline_props = Include(ScalarLineProps, prefix="outline", help="""
    The {prop} for the plot border outline.
    """)

    _outline_line_color = Override(default="#e5e5e5")

    renderers = List(Instance(Renderer), help="""
    A list of all glyph renderers for this plot.

    This property can be manipulated by hand, but the ``add_glyph`` is
    recommended to help make sure all necessary setup is performed.
    """)

    toolbar = Instance(Toolbar, default=InstanceDefault(Toolbar), help="""
    The toolbar associated with this plot which holds all the tools. It is
    automatically created with the plot if necessary.
    """)

    toolbar_location = Nullable(Enum(Location), default="right", help="""
    Where the toolbar will be located. If set to None, no toolbar
    will be attached to the plot.
    """)

    toolbar_sticky = Bool(default=True, help="""
    Stick the toolbar to the edge of the plot. Default: True. If False,
    the toolbar will be outside of the axes, titles etc.
    """)

    toolbar_inner = Bool(default=False, help="""
    Locate the toolbar inside the frame. Setting this property to ``True``
    makes most sense with auto-hidden toolbars.
    """)

    left = List(Either(Instance(Renderer), Instance(StyledElement)), help="""
    A list of renderers to occupy the area to the left of the plot.
    """)

    right = List(Either(Instance(Renderer), Instance(StyledElement)), help="""
    A list of renderers to occupy the area to the right of the plot.
    """)

    above = List(Either(Instance(Renderer), Instance(StyledElement)), help="""
    A list of renderers to occupy the area above of the plot.
    """)

    below = List(Either(Instance(Renderer), Instance(StyledElement)), help="""
    A list of renderers to occupy the area below of the plot.
    """)

    center = List(Either(Instance(Renderer), Instance(StyledElement)), help="""
    A list of renderers to occupy the center area (frame) of the plot.
    """)

    _width = Override(default=600)

    _height = Override(default=600)

    frame_width = Nullable(Int, help="""
    The width of a plot frame or the inner width of a plot, excluding any
    axes, titles, border padding, etc.
    """)

    frame_height = Nullable(Int, help="""
    The height of a plot frame or the inner height of a plot, excluding any
    axes, titles, border padding, etc.
    """)

    frame_align = Either(Bool, LRTB(Optional(Bool)), default=True, help="""
    Allows to specify which frame edges to align in multiple-plot layouts.

    The default is to align all edges, but users can opt-out from alignment
    of each individual edge or all edges. Note also that other properties
    may disable alignment of certain edges, especially when using fixed frame
    size (``frame_width`` and ``frame_height`` properties).
    """)

    inner_width = Readonly(Int, help="""
    This is the exact width of the plotting canvas, i.e. the width of
    the actual plot, without toolbars etc. Note this is computed in a
    web browser, so this property will work only in backends capable of
    bidirectional communication (server, notebook).

    .. note::
        This is an experimental feature and the API may change in near future.

    """)

    inner_height = Readonly(Int, help="""
    This is the exact height of the plotting canvas, i.e. the height of
    the actual plot, without toolbars etc. Note this is computed in a
    web browser, so this property will work only in backends capable of
    bidirectional communication (server, notebook).

    .. note::
        This is an experimental feature and the API may change in near future.

    """)

    outer_width = Readonly(Int, help="""
    This is the exact width of the layout, i.e. the height of
    the actual plot, with toolbars etc. Note this is computed in a
    web browser, so this property will work only in backends capable of
    bidirectional communication (server, notebook).

    .. note::
        This is an experimental feature and the API may change in near future.

    """)

    outer_height = Readonly(Int, help="""
    This is the exact height of the layout, i.e. the height of
    the actual plot, with toolbars etc. Note this is computed in a
    web browser, so this property will work only in backends capable of
    bidirectional communication (server, notebook).

    .. note::
        This is an experimental feature and the API may change in near future.

    """)

    background_fill_props = Include(ScalarFillProps, prefix="background", help="""
    The {prop} for the plot background style.
    """)

    background_hatch_props = Include(ScalarHatchProps, prefix="background", help="""
    The {prop} for the plot background style.
    """)

    _background_fill_color = Override(default='#ffffff')

    border_line_props = Include(ScalarLineProps, prefix="border", help="""
    The {prop} for the plot border style.
    """)

    border_fill_props = Include(ScalarFillProps, prefix="border", help="""
    The {prop} for the plot border style.
    """)

    border_hatch_props = Include(ScalarHatchProps, prefix="border", help="""
    The {prop} for the plot border style.
    """)

    _border_line_color = Override(default=None)

    _border_fill_color = Override(default='#ffffff')

    min_border_top = Nullable(Int, help="""
    Minimum size in pixels of the padding region above the top of the
    central plot region.

    .. note::
        This is a *minimum*. The padding region may expand as needed to
        accommodate titles or axes, etc.

    """)

    min_border_bottom = Nullable(Int, help="""
    Minimum size in pixels of the padding region below the bottom of
    the central plot region.

    .. note::
        This is a *minimum*. The padding region may expand as needed to
        accommodate titles or axes, etc.

    """)

    min_border_left = Nullable(Int, help="""
    Minimum size in pixels of the padding region to the left of
    the central plot region.

    .. note::
        This is a *minimum*. The padding region may expand as needed to
        accommodate titles or axes, etc.

    """)

    min_border_right = Nullable(Int, help="""
    Minimum size in pixels of the padding region to the right of
    the central plot region.

    .. note::
        This is a *minimum*. The padding region may expand as needed to
        accommodate titles or axes, etc.

    """)

    min_border = Nullable(Int, default=5, help="""
    A convenience property to set all all the ``min_border_X`` properties
    to the same value. If an individual border property is explicitly set,
    it will override ``min_border``.
    """)

    lod_factor = Int(10, help="""
    Decimation factor to use when applying level-of-detail mode.

    A ``lod_factor`` of N means that only every Nth point in the data source
    will be drawn while interactive events are active. For example, if
    ``lod_factor=200`` then only every 200th point will be drawn.

    The level-of-detail mode is intended to preserve interactive response
    times on HTML canvas plots when there are a large number of data points.

    Note that a possible alternative to level-of-detail mode is using the
    WebGL ``output_backend``. WebGL rendering may allow very large data sets
    to remain interactive without any level-of-detail downsampling. When
    WebGL output is enabled, level-of-detail mode is not used.
    """)

    lod_threshold = Nullable(Int, default=2000, help="""
    A number of data points, above which level-of-detail downsampling may
    be performed by glyph renderers. For example, if ``lod_threshold=10000``
    then level-of-detail mode will not be activated if there are fewer than
    10000 points in the data source.

    Set to ``None`` to disable any level-of-detail downsampling at all.
    """)

    lod_interval = Int(300, help="""
    Interval (in ms) during which an interactive tool event will enable
    level-of-detail downsampling.

    If a plot needs to be re-drawn within ``lod_interval`` milliseconds
    of the last interactive event starting, then level-of-detail mode will
    be activated. Larger values mean the level-of-detail mode will be
    "easier" to turn on.
    """)

    lod_timeout = Int(500, help="""
    Timeout (in ms) for checking whether interactive tool events are still
    occurring. Once level-of-detail mode is enabled, a check is made every
    ``lod_timeout`` ms. If no interactive tool events have happened,
    level-of-detail mode is disabled. Larger values mean the level-of-detail
    mode will be "slower" to turn off.
    """)

    output_backend = Enum(OutputBackend, default="canvas", help="""
    Specify the output backend for the plot area. Default is HTML5 Canvas.

    .. note::
        When set to ``webgl``, glyphs without a WebGL rendering implementation
        will fall back to rendering onto 2D canvas.
    """)

    reset_policy = Enum(ResetPolicy, default="standard", help="""
    How a plot should respond to being reset. By default, the standard actions
    are to clear any tool state history, return plot ranges to their original
    values, undo all selections, and emit a ``Reset`` event. If customization
    is desired, this property may be set to ``"event_only"``, which will
    suppress all of the actions except the Reset event.
    """)

    hold_render = Bool(default=False, help="""
    When set to True all requests to repaint the plot will be hold off.

    This is useful when periodically updating many glyphs. For example, let's
    assume we have 10 lines on a plot, each with its own datasource. We stream
    to all of them every second in a for loop like so:

    .. code:: python

        for line in lines:
            line.stream(new_points())

    The problem with this code is that every stream triggers a re-rendering of
    the plot. Even tough repainting only on the last stream would produce almost
    identical visual effect. Especially for lines with many points this becomes
    computationally expensive and can freeze your browser. Using a convenience
    method `hold`, we can control when rendering is initiated like so:

    .. code:: python

        with plot.hold(render=True):
            for line in lines:
                line.stream(new_points())

    In this case we render newly appended points only after the last stream.
    """)

    attribution = List(Either(Instance(HTML), String), default=[], help="""
    Allows to acknowledge or give credit to data, tile, etc. providers.

    This can be in either HTML or plain text forms. Renderers, like
    tile renderers, can provide additional attributions which will
    be added after attributions provided here.

    .. note::
        This feature is experimental and may change in the short term.
    """)

    no_data_message = Nullable(Either(Instance(HTML), String), help="""
    A message to show in the center of the plot frame when there is no data
    to display.

    The message is shown when none of the plot's data renderers (for example
    glyph renderers) have any data points with finite coordinates. This
    includes plots without data renderers. Annotations don't count as data.
    The message is hidden again as soon as any data renderer has data.

    This can be either plain text or HTML. By default no message is shown.
    """)

    _context_menu = Override(default="auto")

class PolarPlot(Plot):
    """ A plot with radial and angular data ranges and a polar transform.

    Pan and wheel zoom move a screen-space viewport owned by each plot view.
    They preserve the data ranges and do not link navigation between views.
    The viewport resets when a view is rebuilt. Range updates remain ordinary
    Bokeh property changes.
    """

    def _renderer_coordinate_error(self, renderer: Renderer) -> str | None:
        if (problem := super()._renderer_coordinate_error(renderer)) is not None:
            return problem
        if isinstance(self.angular_range, FactorRange) and isinstance(renderer, GlyphRenderer) and isinstance(renderer.glyph, PolarSector):
            return "PolarSector requires numeric angular ranges"
        return None

    @error(INVALID_PROPERTY_VALUE)
    def _check_coordinate_labels(self) -> str | None:
        for renderer in self._iter_renderers():
            if isinstance(renderer, Label):
                if (renderer.x_units == "data") != (renderer.y_units == "data"):
                    return f"Polar labels require both x_units and y_units to be data, or neither: {renderer} [{self}]"
                if renderer.x_units == "data":
                    for name in ("x", "y"):
                        if not renderer.lookup(name).value_is_unset(renderer) and isinstance(getattr(renderer, name), Coordinate):
                            return f"Polar data labels require numeric radius and angle positions: {renderer} [{self}]"
        return None

    def _coordinates_error(self, coordinates: CoordinateMapping | None) -> str | None:
        return "Subplots and renderer-level coordinate systems require a Cartesian parent plot" if coordinates is not None else None

    @property
    def axis(self) -> PolarAxis:
        """ The first polar axis. Use axes for optional or multiple guides.

        Raises:
            LookupError: If no matching guide exists.
        """
        return self._first(self.axes, "axis", "axes")

    @property
    def grid(self) -> PolarGrid:
        """ The first polar grid. Use grids for optional or multiple guides.

        Raises:
            LookupError: If no matching guide exists.
        """
        return self._first(self.grids, "grid", "grids")

    @property
    def axes(self) -> Many[PolarAxis]:
        """ Collection of polar axes. """
        return self._guides(PolarAxis)

    @property
    def grids(self) -> Many[PolarGrid]:
        """ Collection of polar grids. """
        return self._guides(PolarGrid)

    @property
    def radial_axis(self) -> RadialAxis:
        """ The first radial axis. Use radial_axes for optional or multiple guides.

        Raises:
            LookupError: If no matching guide exists.
        """
        return self._first(self.radial_axes, "radial axis", "radial_axes")

    @property
    def radial_axes(self) -> Many[RadialAxis]:
        """ The radial axes owned by this plot. """
        return self._guides(RadialAxis)

    @property
    def angular_axis(self) -> AngularAxis:
        """ The first angular axis. Use angular_axes for optional or multiple guides.

        Raises:
            LookupError: If no matching guide exists.
        """
        return self._first(self.angular_axes, "angular axis", "angular_axes")

    @property
    def angular_axes(self) -> Many[AngularAxis]:
        """ The angular axes owned by this plot. """
        return self._guides(AngularAxis)

    @property
    def radial_grid(self) -> PolarGrid:
        """ The first ring grid. Use radial_grids for optional or multiple guides.

        Raises:
            LookupError: If no matching guide exists.
        """
        return self._first(self.radial_grids, "radial grid", "radial_grids")

    @property
    def radial_grids(self) -> Many[PolarGrid]:
        """ Collection of grids drawing rings at radial tick locations. """
        return Many(grid for grid in self.grids if isinstance(grid.axis, RadialAxis))

    @property
    def angular_grid(self) -> PolarGrid:
        """ The first spoke grid. Use angular_grids for optional or multiple guides.

        Raises:
            LookupError: If no matching guide exists.
        """
        return self._first(self.angular_grids, "angular grid", "angular_grids")

    @property
    def angular_grids(self) -> Many[PolarGrid]:
        """ Collection of grids drawing spokes at angular tick locations. """
        return Many(grid for grid in self.grids if isinstance(grid.axis, AngularAxis))

    coordinate_system = Readonly(Instance(PolarMapping), default=InstanceDefault(PolarMapping), help="""
    Polar transform configuration, fixed at construction. The plot owns its ranges.
    """)

    radial_range = Instance(Range1d, default=InstanceDefault(Range1d, start=0, end=1), help="""
    Finite, increasing radial limits. The lower limit must be nonnegative.
    """)

    angular_range = Either(Instance(Range1d), Instance(FactorRange), default=InstanceDefault(Range1d, start=0, end=360), help="""
    Increasing angular limits in the mapping's angle units, spanning at most one revolution,
    or a flat FactorRange covering a full circle.
    """)

    @error(INVALID_PROPERTY_VALUE)
    def _check_polar_ranges(self) -> str | None:
        r, a = self.radial_range, self.angular_range
        if isinstance(a, FactorRange):
            if not a.factors or not all(isinstance(factor, str) for factor in a.factors):
                return f"PolarPlot angular factors must be nonempty and flat [{self}]"
            values = (r.start, r.end)
        else:
            values = (r.start, r.end, a.start, a.end)
        if not all(isinstance(value, Real) for value in values):
            return f"PolarPlot range limits must be numeric [{self}]"
        if not all(isfinite(value) for value in values):
            return f"PolarPlot range limits must be finite [{self}]"
        r0, r1 = r.start, r.end
        if r0 < 0 or r1 <= r0:
            return f"PolarPlot radial limits must be nonnegative and increasing [{self}]"
        if isinstance(a, FactorRange):
            return None
        a0, a1 = a.start, a.end
        period = dict(deg=360, rad=2*pi, grad=400, turn=1)[self.coordinate_system.angle_units]
        if not 0 < a1 - a0 <= period*(1 + 1e-10):
            return (f"PolarPlot angular limits must increase and span at most one revolution in angle_units. "
                    f"Set angular_range explicitly when changing angle_units [{self}]")
        return None


class XYPlot(Plot):
    """ A plot with independent horizontal and vertical ranges and scales.

    Use this model for low-level Cartesian plotting, or use
    :class:`~bokeh.plotting.figure` for the plotting API.
    """

    def _axis(self, *sides: PlaceType) -> Many[Axis]:
        return self._guides(Axis, *sides)

    @property
    def xaxis(self) -> Axis:
        ''' The first :class:`~bokeh.models.axes.Axis` object for the x dimension.

        Raises:
            LookupError: if this plot has no x-axis. Use :attr:`xaxes` for optional access.

        '''
        return self._first(self.xaxes, "x-axis", "xaxes")

    @property
    def xaxes(self) -> Many[Axis]:
        ''' Collection of :class:`~bokeh.models.axes.Axis` objects for the x dimension.

        '''
        return self._axis("above", "below")

    @property
    def yaxis(self) -> Axis:
        ''' The first :class:`~bokeh.models.axes.Axis` object for the y dimension.

        Raises:
            LookupError: if this plot has no y-axis. Use :attr:`yaxes` for optional access.

        '''
        return self._first(self.yaxes, "y-axis", "yaxes")

    @property
    def yaxes(self) -> Many[Axis]:
        ''' Collection of :class:`~bokeh.models.axes.Axis` objects for the y dimension.

        '''
        return self._axis("left", "right")

    @property
    def axis(self) -> Axis:
        ''' The first :class:`~bokeh.models.axes.Axis` object.

        Raises:
            LookupError: if this plot has no axes. Use :attr:`axes` for optional access.

        '''
        return self._first(self.axes, "axis", "axes")

    @property
    def axes(self) -> Many[Axis]:
        ''' Collection of all :class:`~bokeh.models.axes.Axis` objects.

        '''
        return self._axis("above", "below", "left", "right")

    def _grids(self, *dimensions: Literal[0, 1]) -> Many[Grid]:
        return Many(
            obj
            for dimension in dimensions
            for obj in self._guides(Grid, "center")
            if obj.dimension == dimension
        )

    @property
    def xgrid(self) -> Grid:
        ''' The first :class:`~bokeh.models.grids.Grid` object for the x dimension.

        Raises:
            LookupError: if this plot has no x-grid. Use :attr:`xgrids` for optional access.

        '''
        return self._first(self.xgrids, "x-grid", "xgrids")

    @property
    def xgrids(self) -> Many[Grid]:
        ''' Collection of :class:`~bokeh.models.grids.Grid` objects for the x dimension.

        '''
        return self._grids(0)

    @property
    def ygrid(self) -> Grid:
        ''' The first :class:`~bokeh.models.grids.Grid` object for the y dimension.

        Raises:
            LookupError: if this plot has no y-grid. Use :attr:`ygrids` for optional access.

        '''
        return self._first(self.ygrids, "y-grid", "ygrids")

    @property
    def ygrids(self) -> Many[Grid]:
        ''' Collection of :class:`~bokeh.models.grids.Grid` objects for the y dimension.

        '''
        return self._grids(1)

    @property
    def grid(self) -> Grid:
        ''' The first :class:`~bokeh.models.grids.Grid` object.

        Raises:
            LookupError: if this plot has no grids. Use :attr:`grids` for optional access.

        '''
        return self._first(self.grids, "grid", "grids")

    @property
    def grids(self) -> Many[Grid]:
        ''' Collection of all :class:`~bokeh.models.grids.Grid` objects.

        '''
        return self._grids(0, 1)

    def add_tile(self, tile_source: TileSource | xyzservices.TileProvider | str, retina: bool = False, **kwargs: Any) -> TileRenderer:
        ''' Adds new ``TileRenderer`` into ``Plot.renderers``

        Args:
            tile_source (TileSource, xyzservices.TileProvider, str) :
                A tile source instance which contain tileset configuration

            retina (bool) :
                Whether to use retina version of tiles (if available). This
                also sets ``TileSource.pixel_ratio``, so that the tiles are
                displayed at their natural size.

        Keyword Arguments:
            Additional keyword arguments are passed on as-is to the tile renderer

        Returns:
            TileRenderer : TileRenderer

        '''
        if not isinstance(tile_source, TileSource):
            import xyzservices

            if isinstance(tile_source, xyzservices.TileProvider):
                selected_provider = tile_source

            # allow the same string input you can now pass to get_provider
            elif isinstance(tile_source, str):
                # Mapping of custom keys to those used in xyzservices
                tile_source = tile_source.lower()

                if tile_source == "esri_imagery":
                    tile_source = "esri_worldimagery"
                if tile_source == "osm":
                    tile_source = "openstreetmap_mapnik"
                if tile_source.startswith("stamen"):
                    tile_source = f"stadia.{tile_source}"
                if "retina" in tile_source:
                    tile_source = tile_source.replace("retina", "")
                    retina = True

                selected_provider = xyzservices.providers.query_name(tile_source)
            else:
                raise ValueError(f"expected a TileSource, xyzservices.TileProvider, or str, got {tile_source!r}")

            scale_factor = "@2x" if retina else None
            url = selected_provider.build_url(scale_factor=scale_factor)

            # a provider without a scale factor placeholder ignores the request
            # for retina tiles, in which case the tiles are of the usual size
            high_res = retina and "{r}" in selected_provider.get("url", "")

            tile_source = WMTSTileSource(
                url=url,
                pixel_ratio=2 if high_res else 1,
                attribution=selected_provider.html_attribution,
                min_zoom=selected_provider.get("min_zoom", 0),
                max_zoom=selected_provider.get("max_zoom", 30),
            )

        tile_renderer = TileRenderer(tile_source=tile_source, **kwargs)
        self.renderers.append(tile_renderer)
        return tile_renderer

    coordinate_system = Readonly(Instance(CartesianMapping), default=InstanceDefault(CartesianMapping), help="""
    The Cartesian mapping, fixed during construction. Each plot gets a fresh
    mapping by default. The mapping uses this plot's ranges and scales.
    """)

    @error(REQUIRED_RANGE)
    def _check_required_range(self) -> str | None:
        missing: list[str] = []
        if not self.x_range: missing.append('x_range')
        if not self.y_range: missing.append('y_range')
        if missing:
            return ", ".join(missing) + f" [{self}]"

    @error(REQUIRED_SCALE)
    def _check_required_scale(self) -> str | None:
        missing: list[str] = []
        if not self.x_scale: missing.append('x_scale')
        if not self.y_scale: missing.append('y_scale')
        if missing:
            return ", ".join(missing) + f" [{self}]"

    @error(INCOMPATIBLE_SCALE_AND_RANGE)
    def _check_compatible_scale_and_ranges(self) -> str | None:
        incompatible: list[str] = []
        x_ranges = list(self.extra_x_ranges.values())
        if self.x_range: x_ranges.append(self.x_range)
        y_ranges = list(self.extra_y_ranges.values())
        if self.y_range: y_ranges.append(self.y_range)

        if self.x_scale is not None:
            for rng in x_ranges:
                if isinstance(rng, (DataRange1d, Range1d)) and not isinstance(self.x_scale, (LinearScale, LogScale)):
                    incompatible.append(f"incompatibility on x-dimension: {rng}, {self.x_scale}")
                elif isinstance(rng, FactorRange) and not isinstance(self.x_scale, CategoricalScale):
                    incompatible.append(f"incompatibility on x-dimension: {rng}, {self.x_scale}")

        if self.y_scale is not None:
            for rng in y_ranges:
                if isinstance(rng, (DataRange1d, Range1d)) and not isinstance(self.y_scale, (LinearScale, LogScale)):
                    incompatible.append(f"incompatibility on y-dimension: {rng}, {self.y_scale}")
                elif isinstance(rng, FactorRange) and not isinstance(self.y_scale, CategoricalScale):
                    incompatible.append(f"incompatibility on y-dimension: {rng}, {self.y_scale}")

        if incompatible:
            return ", ".join(incompatible) + f" [{self}]"

    @error(BAD_EXTRA_RANGE_NAME)
    def _check_bad_extra_range_name(self) -> str | None:
        msg: str = ""
        valid = {
            f'{axis}_name': {'default', *getattr(self, f"extra_{axis}s")}
            for axis in ("x_range", "y_range")
        }
        for place in [*list(Place), 'renderers']:
            for ref in getattr(self, place):
                bad = ', '.join(
                    f"{axis}='{getattr(ref, axis)}'"
                    for axis, keys in valid.items()
                    if getattr(ref, axis, 'default') not in keys
                )
                if bad:
                    msg += (", " if msg else "") + f"{bad} [{ref}]"
        if msg:
            return msg

    x_range = Instance(Range, default=InstanceDefault(DataRange1d), help="""
    The (default) data range of the horizontal dimension of the plot.
    """)

    y_range = Instance(Range, default=InstanceDefault(DataRange1d), help="""
    The (default) data range of the vertical dimension of the plot.
    """)

    x_scale = Instance(Scale, default=InstanceDefault(LinearScale), help="""
    What kind of scale to use to convert x-coordinates in data space
    into x-coordinates in screen space.
    """)

    y_scale = Instance(Scale, default=InstanceDefault(LinearScale), help="""
    What kind of scale to use to convert y-coordinates in data space
    into y-coordinates in screen space.
    """)

    extra_x_ranges = Dict(String, Instance(Range), help="""
    Additional named ranges to make available for mapping x-coordinates.

    This is useful for adding additional axes.
    """)

    extra_y_ranges = Dict(String, Instance(Range), help="""
    Additional named ranges to make available for mapping y-coordinates.

    This is useful for adding additional axes.
    """)

    extra_x_scales = Dict(String, Instance(Scale), help="""
    Additional named scales to make available for mapping x-coordinates.

    This is useful for adding additional axes.

    .. note:: This feature is experimental and may change in the short term.
    """)

    extra_y_scales = Dict(String, Instance(Scale), help="""
    Additional named scales to make available for mapping y-coordinates.

    This is useful for adding additional axes.

    .. note:: This feature is experimental and may change in the short term.
    """)

    window_axis = Enum(WindowAxis, default="none", help="""
    An axis to use for windowed auto-ranging when there are data ranges
    present on the plot. For example, if ``window_axis`` is set to the
    value ``"x"`` then any data ranges in the y-dimension will compute their
    auto-ranged extents using only data inside the range bounds for the
    x-axis as configured in the current viewport.

    If set to "none" (the default) then auto-ranging will use all available
    data, regardless of viewport.
    """)

    match_aspect = Bool(default=False, help="""
    Specify the aspect ratio behavior of the plot. Aspect ratio is defined as
    the ratio of width over height. This property controls whether Bokeh should
    attempt to match the (width/height) of *data space* to the (width/height)
    in pixels of *screen space*.

    Default is ``False`` which indicates that the *data* aspect ratio and the
    *screen* aspect ratio vary independently. ``True`` indicates that the plot
    aspect ratio of the axes will match the aspect ratio of the pixel extent
    the axes. The end result is that a 1x1 area in data space is a square in
    pixels, and conversely that a 1x1 pixel is a square in data units.

    .. note::
        This setting only takes effect when there are two dataranges. This
        setting only sets the initial plot draw and subsequent resets. It is
        possible for tools (single axis zoom, unconstrained box zoom) to
        change the aspect ratio.

    .. warning::
        This setting is incompatible with linking dataranges across multiple
        plots. Doing so may result in undefined behavior.
    """)

    aspect_scale = Num(default=1, help="""
    A value to be given for increased aspect ratio control. This value is added
    multiplicatively to the calculated value required for ``match_aspect``.
    ``aspect_scale`` is defined as the ratio of width over height of the figure.

    For example, a plot with ``aspect_scale`` value of 2 will result in a
    square in *data units* to be drawn on the screen as a rectangle with a
    pixel width twice as long as its pixel height.

    .. note::
        This setting only takes effect if ``match_aspect`` is set to ``True``.
    """)


class GridPlot(LayoutDOM, GridCommon):
    """ Collection of plots and other layoutables on arranged on a rectangular grid.

    """

    toolbar = Instance(Toolbar, default=InstanceDefault(Toolbar), help="""
    The toolbar associated with this grid plot, which holds all the tools.
    It is automatically created with the plot if necessary.
    """)

    toolbar_location = Nullable(Enum(Location), default="above", help="""
    Indicates where the layout the toolbar will be located. If set to None,
    no toolbar will be attached to the grid plot.
    """)

    children = List(Either(
        Tuple(Instance(LayoutDOM), Int, Int),
        Tuple(Instance(LayoutDOM), Int, Int, Int, Int)), default=[], help="""
    A list of subplots with their associated position in the grid, row and column
    index and optional row and column spans (the default span is 1).
    """)

    @error(REPEATED_LAYOUT_CHILD)
    def _check_repeated_layout_children(self):
        children = [ child[0] for child in self.children ]
        if len(children) != len(set(children)):
            return str(self)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _check_conflicting_kwargs(a1, a2, kwargs):
    if a1 in kwargs and a2 in kwargs:
        raise ValueError(f"Conflicting properties set on plot: {a1!r} and {a2!r}")

def _select_helper(args, kwargs):
    """ Allow flexible selector syntax.

    Returns:
        dict

    """
    if len(args) > 1:
        raise TypeError("select accepts at most ONE positional argument.")

    if len(args) > 0 and len(kwargs) > 0:
        raise TypeError("select accepts EITHER a positional argument, OR keyword arguments (not both).")

    if len(args) == 0 and len(kwargs) == 0:
        raise TypeError("select requires EITHER a positional argument, OR keyword arguments.")

    if args:
        arg = args[0]
        if isinstance(arg, dict):
            selector = arg
        elif isinstance(arg, str):
            selector = dict(name=arg)
        elif isinstance(arg, type) and issubclass(arg, Model):
            selector = {"type": arg}
        else:
            raise TypeError("selector must be a dictionary, string or plot object.")

    elif 'selector' in kwargs:
        if len(kwargs) == 1:
            selector = kwargs['selector']
        else:
            raise TypeError("when passing 'selector' keyword arg, not other keyword args may be present")

    else:
        selector = kwargs

    return selector

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
