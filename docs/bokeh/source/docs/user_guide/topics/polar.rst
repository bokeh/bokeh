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

The ``scatter`` method creates a :class:`~bokeh.models.glyphs.PolarScatter`
with ``radius`` and ``theta`` coordinate properties. Its ``angle`` property
rotates each marker independently of its polar position.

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
use a field reference such as ``@theta`` in a tooltip.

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

Polar axes and grids require a polar coordinate mapping. BokehJS raises an error if these
guides are attached to a Cartesian plot.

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
Add :class:`~bokeh.models.glyphs.PolarScatter` to a low-level polar plot.

Scatter markers
---------------

Pass ``radius`` and ``theta`` as keywords or as the first two positional
arguments to ``scatter``. An omitted coordinate keeps its default field
reference, ``radius`` or ``theta``. The ``angle`` argument controls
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
