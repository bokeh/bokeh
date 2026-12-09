.. _ug_topics_polar:

Polar plots
===========

Use :class:`~bokeh.plotting.polar_figure` to plot radius and angle pairs in
a circular frame. The plot owns its radial and angular ranges as ordinary
Bokeh properties:

.. code-block:: python

    from bokeh.plotting import polar_figure

    p = polar_figure(radial_range=(0, 10))
    p.scatter(radius=[2, 4, 6], theta=[0, 45, 90], size=10)

The default angular range is 0 to 360 degrees. Angle zero points east, and
angles increase counterclockwise. Set ``zero_angle`` and ``direction``
on the mapping to change these conventions. ``angle_units`` accepts
``"deg"``, ``"rad"``, ``"grad"``, or ``"turn"``. Set angular range bounds
in the same units as the data. When changing ``angle_units``, supply
``angular_range`` explicitly. For example, radians use
``angular_range=Range1d(0, 2*pi)``. The default angular range always uses
numeric bounds of 0 and 360.

For a full circle with named angular positions, pass a flat
:class:`~bokeh.models.ranges.FactorRange`. The figure chooses categorical
ticks and labels automatically. Radii remain numeric:

.. code-block:: python

    from bokeh.models import FactorRange
    from bokeh.plotting import polar_figure

    p = polar_figure(radial_range=(0, 10),
                     angular_range=FactorRange(factors=["North", "East", "South", "West"]))
    p.scatter(radius=[2, 4, 6, 8], theta=["North", "East", "South", "West"])

Factors appear in their range order around the circle. Grouped factors and
categorical sectors are not supported. For hover to show the original factor,
use a field reference such as ``@y`` in a tooltip.

``zero_angle`` also accepts a finite numeric angle in ``angle_units``,
measured counterclockwise from east. For example, ``zero_angle=30`` in
degrees puts the zero spoke 30 degrees counterclockwise from east.
``direction`` controls how ``theta`` increases from that spoke and does not
change the meaning of ``zero_angle``.

Sectors and invalid data
------------------------

Set ``angular_range`` to display a sector. Its bounds must increase and span
at most one revolution. Use unwrapped bounds for a sector crossing zero,
such as ``Range1d(300, 420)``. Input angles wrap into the interval starting
at the lower bound, so 30 degrees appears at 390 degrees in this sector.
Angles outside the sector are omitted. Sectors retain the center and radius
of a full circle. They do not resize to fill the frame.

Radial limits must be finite, nonnegative, and increasing. The lower limit
maps to the center, and the upper limit maps to the outer circumference.
Negative radii, nonfinite coordinates, and points outside the radial limits
are omitted. Radial and angular auto-ranging are not supported in this
initial implementation.

Axes and grids
--------------

Polar figures create a :class:`~bokeh.models.axes.RadialAxis` and an
:class:`~bokeh.models.axes.AngularAxis`.
The radial axis follows the starting spoke, and the angular axis follows
the circumference. Use ``p.radial_axis`` and ``p.angular_axis`` to configure
them individually, or ``p.radial_axes`` and ``p.angular_axes`` for collections.
Only the angular axis has ``wrap_labels``. Each axis has a configurable ``ticker`` and ``formatter``,
``axis_line_*`` properties, and ``major_label_text_*`` properties.
Ticks share the axis line style and have a fixed length of five screen pixels.
For either dimension, assigning a sequence such as ``axis.ticker = [0, 5, 10]``
creates a :class:`~bokeh.models.tickers.FixedTicker` at those locations.

Each :class:`~bokeh.models.grids.PolarGrid` draws one kind of grid line.
A grid attached to a radial axis draws rings, and a grid attached to an
angular axis draws spokes. Polar figures create two separate grid instances,
so their colors, line styles, and visibility are independent. Customize each
grid's ``grid_line_*`` properties, or set ``visible=False`` to hide it. The mapping's ``padding``
reserves space inside the rectangular frame for tick labels. Increase it for
longer labels or larger fonts. Guides are clipped at the frame boundary.

Style the rings and spokes independently with ``radial_grid`` and
``angular_grid``. Each singular accessor returns the first matching grid.
Use ``radial_grids`` or ``angular_grids`` to style a collection, including
when it is empty or contains multiple grids.

.. bokeh-plot::
    :source-position: above

    from bokeh.plotting import polar_figure, show

    p = polar_figure(radial_range=(0, 10), width=450, height=450, tools=None)
    p.scatter(radius=[3, 5, 8], theta=[30, 120, 250], size=10)
    p.radial_grid.grid_line_color = "navy"
    p.radial_grid.grid_line_dash = "dashed"
    p.angular_grid.grid_line_color = "gray"
    p.angular_grid.grid_line_alpha = 0.3
    show(p)

Polar axes and grids require a polar coordinate mapping. On a Cartesian
parent, attach them to a ``PolarSubplot`` context. BokehJS raises an error
if they use the parent's Cartesian coordinates.

Degree-based polar figures use 45-degree spacing around a full circle by
default. Angular labels wrap into a single revolution starting at zero, so
the 300 to 420 degree sector is labeled 300, 330, 0, 30, and 60 when using
30-degree ticks. Set ``wrap_labels=False`` on ``p.angular_axis`` to
display unwrapped values instead.

.. code-block:: python

    p.angular_axis.ticker = [0, 90, 180, 270]

Interaction
-----------

Hover reports radius as ``$x`` and theta, the unwrapped angular coordinate,
as ``$y``. The angle at the frame center is undefined. Use field references
such as ``@theta`` to display the original input angle instead.

Tap, rectangle, and lasso selection operate in screen space. Dragging pans
the whole polar frame horizontally and vertically. Wheel zoom magnifies the
frame around the pointer. Both operations preserve the radial and angular
limits. The rectangular
viewport clips the magnified or translated frame. Marker sizes and label fonts
remain screen-sized. Reset restores the original frame position, magnification,
and ranges. Undo and redo include view changes.

The coordinate-system reference is fixed at construction. Its orientation
and padding settings remain editable. Use reset to return to the initial view.

Pan and zoom are local to each plot view. Shared ranges still link changes to
the data limits, but do not link view translation or magnification.
Rebuilding a plot view resets its translation and magnification.

The initial support requires unrestricted pan and wheel zoom tools with
``dimensions="both"``. They operate on the polar view. Dimension-restricted variants,
box zoom, zoom-in and zoom-out buttons, click pan, wheel pan, editing tools,
and the range tool are unsupported. Browser-side compatibility checks raise
errors for unsupported tools during initialization and later configuration changes.
The toolbar disables pan modes that are incompatible with any plot sharing
the tool.

For selection events, ``x`` is radius and ``y`` is angle. Rectangle events
report the paired inverse coordinates of their two screen corners in
``x0, y0`` and ``x1, y1``. These are corner values rather than independent
radial and angular bounds. The screen rectangle remains authoritative.

The plot owns ``radial_range`` and ``angular_range``. Assign a new range or
update its bounds to change the data limits. These are Bokeh properties, so
``on_change``, ``js_on_change``, and linking work normally. For low-level
construction, use :class:`~bokeh.models.plots.PolarPlot`.

Scatter markers
---------------

Use ``radius`` and ``theta`` together, or pass radius and theta as the first
and second positional arguments to ``scatter``. The ``angle`` argument controls
marker rotation, as it does for Cartesian scatter plots. Marker sizes remain
in screen pixels.

.. bokeh-plot:: __REPO__/examples/topics/polar/scatter.py
    :source-position: above

Angular direction and orientation
---------------------------------

For compass bearings, set ``zero_angle="north"`` and ``direction="clock"``
on the mapping. This example plots synthetic wind observations with speed as
``radius`` and bearing as ``theta``. Color shows temperature, and marker size shows
the gust increment above the sustained speed. Hover over a marker to inspect
the original observation fields.
The angular axis uses ``major_label_overrides`` to replace numeric ticks with
compass labels such as ``N`` and ``NE``. Overrides use wrapped angular values
when ``wrap_labels=True``, and unwrapped values otherwise.

.. bokeh-plot:: __REPO__/examples/topics/polar/wind_observations.py
    :source-position: below


Supported combinations
----------------------

Native polar plotting supports ``Scatter``, ``Text``, ``Line``, ``Patch``, ``MultiLine``
and ``PolarSector``, linear radial scaling, and canvas rendering. Plots
requesting WebGL use canvas for polar glyphs. Other glyphs remain unsupported.
Browser-side compatibility checks reject unsupported renderers and tools
during initialization and later configuration changes. The small
``polar_figure`` API exposes only the supported polar methods. Use
:class:`~bokeh.plotting.figure` for Cartesian plotting.

``Text`` glyphs, ``Label``, and ``LabelSet`` support polar data positions.
For text glyphs, use ``radius`` and ``theta`` for position and ``angle``
for rotation. For labels, ``x`` is radius and ``y`` is angle, with both
``x_units`` and ``y_units`` set to ``"data"``. Text sizes, rotation, and
pixel offsets retain their usual screen-space meaning. Labels may also use
screen or canvas coordinates, with neither dimension in data units.
Polar data labels require numeric positions. Mixed data and screen units
and symbolic data positions produce a validation error. BokehJS warns and
skips these labels so other renderers can still paint.
Other annotations using data coordinates are not supported in polar contexts.
Cartesian axes, grids, ``Slope``, and ``ScaleBar`` require Cartesian coordinates,
including on a Cartesian parent when the guide or annotation itself is
assigned a ``PolarSubplot`` context. Legends and color bars retain their own layout and coordinate contexts.
Attached labels accept screen offsets. Data offsets are unsupported.

A polar parent cannot host renderers with a different coordinate mapping.
Cartesian subplots continue to use ``figure.subplot`` and ``CoordinateMapping``.
The existing ``PolarTransform`` expressions remain available for plotting
polar data on Cartesian figures, including signed radii.

Lines and filled regions
------------------------

``line`` and ``patch`` accept the same ``radius`` and ``theta`` aliases as
``scatter``. Each vertex is mapped independently. Adjacent vertices connect
with straight segments in screen space. Sample curves densely to draw arcs,
spirals, and curved boundaries. A line with endpoints at angles 0 and 360
has coincident endpoints rather than a full circular arc.

``patch`` closes each subpath with a straight segment and uses the usual
even-odd fill rule. Construct a filled band by following its outer boundary
and then its inner boundary in reverse order. Invalid or out-of-range
vertices break a line and separate patch subpaths. Subpaths are closed
independently. Geometry is clipped to the circular frame or sector.

Angles wrap for each vertex. A densely sampled line can wind through several
turns even though the displayed angular range spans at most one turn.

.. bokeh-plot:: __REPO__/examples/topics/polar/lines.py
    :source-position: above

Sectors and multiple trajectories
---------------------------------

Use ``polar_sector(inner_radius, outer_radius, start_angle, end_angle)`` for
wind-rose bars and annular heatmap cells. Each row defines an annular sector
centered on the plot origin. An inner radius of zero produces a bar. Nonzero
inner radii produce stacked bars or heatmap rings. Bar height represents
radius rather than equal area.

Angular bounds use the mapping's units and direction. They must increase and
span at most one turn. Use bounds such as 350 and 370 for a cell crossing zero.
Radial bounds must be finite, nonnegative, and increasing. Invalid cells are
omitted. Cells that intersect the visible radial or angular ranges are clipped
to those ranges. Hover and tap operate on the visible cell area, including
its curved edges and excluding its central hole. Rectangle and lasso selection
are not implemented for cells.

``AnnularWedge`` draws the same shape but has a separate center, angle units,
and direction. ``PolarSector`` describes bounds in the plot's coordinate system
and inherits its radial limits and angular convention. The two glyphs share the
same annular-wedge path construction.

Use ``multi_line(xs=radii, ys=angles)`` for multiple trajectories. Each source
row contains a sequence of radii and a matching sequence of angles. Colors,
widths, hover, and selection apply to individual trajectories. The straight
segment and invalid-vertex rules for ``line`` also apply to ``multi_line``.
Source streaming and patching update the mapped paths.

.. bokeh-plot:: __REPO__/examples/topics/polar/wind_rose.py
    :source-position: above

.. bokeh-plot:: __REPO__/examples/topics/polar/heatmap.py
    :source-position: above

.. bokeh-plot:: __REPO__/examples/topics/polar/trajectories.py
    :source-position: above

Categorical and custom angular labels
-------------------------------------

Use a ``FactorRange`` for named angular categories, such as the features in
the radar profiles below. Pass feature names directly as ``theta`` values.
Ticks and labels are configured automatically. Repeat the first factor to
close a line around the circle.

For continuous angular positions such as clock hours, use ``FixedTicker``
and a tick formatter. The daily traffic profile samples a continuous curve
densely, while the radar profiles connect their categories with straight
segments.

.. bokeh-plot:: __REPO__/examples/topics/polar/radar.py
    :source-position: above

.. bokeh-plot:: __REPO__/examples/topics/polar/daily_profile.py
    :source-position: above

Native polar subplots
---------------------

Use ``figure.polar_subplot`` to embed a polar context in a Cartesian figure.
The target ranges describe a rectangle in the parent's data coordinates.
The returned small polar glyph API creates paths, markers and sectors in
local radius and angle coordinates:

.. code-block:: python

    from bokeh.models import PolarMapping, Range1d
    from bokeh.plotting import figure

    parent = figure(x_range=(0, 2), y_range=(0, 1))
    sub = parent.polar_subplot(
        radial_range=(0, 10),
        coordinate_system=PolarMapping(zero_angle="north"),
        x_target=Range1d(0, 1), y_target=Range1d(0, 1),
    )
    sub.line(radius=[2, 5, 8], theta=[0, 90, 180])

The :class:`~bokeh.models.coordinates.PolarSubplot` context is available as
``sub.coordinates``. It owns real ``radial_range`` and ``angular_range``
properties, including callbacks, links and serialization. Assign a range or
change its bounds directly. Its required ``coordinate_system`` is fixed at
construction and contains only orientation, units and padding settings.
Sharing a mapping shares those settings, while each context keeps its own
range properties. Share a range object explicitly to link data limits.

Each polar context creates local axes and grids and clips its data to its
circular frame or angular sector. Hover and selection resolve coordinates
from the renderer's own context. Parent pan and zoom move the target
rectangles without changing local polar limits. A subplot has no separate
canvas, toolbar or view camera. The parent must be Cartesian.

Cartesian subplots continue to use ``figure.subplot`` and
:class:`~bokeh.models.coordinates.CoordinateMapping`, with ``x_source``,
``y_source`` and local scales. Their source ranges can auto-range independently.
Parent auto-ranging uses target rectangles. A source range shared by several
contexts or the parent auto-ranges over the union of associated renderers.

.. bokeh-plot:: __REPO__/examples/topics/polar/subplots.py
    :source-position: above

Existing polar transforms
-------------------------

:class:`~bokeh.models.expressions.PolarTransform` remains useful for projecting
polar values into ordinary Cartesian coordinates, including signed radii.
The existing ``examples/plotting/polar.py`` and
``examples/plotting/polar_subcoordinates.py`` retain their Cartesian guides
and interaction semantics. ``PolarTransform`` defaults to radians.
Native ``polar_figure`` defaults to degrees and rejects negative radii.

Labeled observations
--------------------

Use a shared source to keep point labels aligned with observations as data
changes. ``Label`` highlights a single reference point, ``LabelSet`` names
each station, and a text glyph marks the base. Labels follow polar pan,
zoom, and source range changes.

.. bokeh-plot:: __REPO__/examples/topics/polar/labeled_points.py
    :source-position: above
