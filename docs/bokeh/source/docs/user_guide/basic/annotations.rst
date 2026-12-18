.. _ug_basic_annotations:

Annotations
===========

Bokeh includes several different types of :term:`annotations <Annotation>` you
can use to add supplemental information to your visualizations.

.. _ug_basic_annotations_attached:

Labels attached to glyphs
-------------------------

Call :meth:`~bokeh.models.GlyphRenderer.add_labels` on a glyph renderer to
place labels at its glyphs. A string selects a column from the renderer's data
source. Wrap literal text in ``value()``. The method accepts standard text
styles and returns a model you can update.

By default, labels use the value end of a bar, the midpoint of a path,
or the position of the source row. On Line, Step, and Patch
glyphs, each row corresponds to a vertex. Set ``at`` to choose a different
anchor, such as ``"top_right"`` on a bar or ``"end"`` on a segment. Segments,
multi-lines, Geometry lines, arcs, wedges, annular wedges and Bézier curves
also accept a fraction between 0 and 1 measured along the mapped screen path. Use
``x_offset`` and ``y_offset`` to position text. They use screen pixels by
default, positive to the right and up. On paths that accept fractions,
``normal_offset`` moves text perpendicular to the local path direction.
All three offsets also accept data units.
``rows`` selects source row
indices. Filtering the renderer also hides the corresponding labels. The helper
checks that the glyph supports the requested anchor when you call it.

To place labels at explicit data coordinates while keeping them attached to
their source rows, provide both ``x`` and ``y``. Each can be a scalar or a
source field. ``at`` still supplies path information for path-oriented text
and normal offsets, while the explicit coordinates determine the label's
position.

.. code-block:: python

    from bokeh.core.properties import field
    from bokeh.models import ColumnDataSource
    from bokeh.plotting import figure

    source = ColumnDataSource(data={
        "x": [0, 1], "y": [0, 0], "radius": [1, 1.5],
        "start_angle": [0, 0], "end_angle": [1.5, 2.5],
        "label": ["A", "B"], "label_x": [2, 3], "label_y": [2, 1],
    })
    p = figure()
    arcs = p.arc(x="x", y="y", radius="radius", start_angle="start_angle",
                 end_angle="end_angle", source=source)
    arcs.add_labels("label", x=field("label_x"), y=field("label_y"), at="middle")

.. bokeh-plot:: __REPO__/examples/basic/annotations/attached_labels.py
    :source-position: above

The same helper is available in BokehJS. Use ``{value: ...}`` for literal
text, or pass a string to select a column.

.. code-block:: javascript

    bars.add_labels("total")

.. _ug_basic_annotations_attached_options:

Attached label options
~~~~~~~~~~~~~~~~~~~~~~

``GlyphRenderer.add_labels()``, ``GraphRenderer.add_node_labels()`` and
``GraphRenderer.add_edge_labels()`` return an :class:`~bokeh.models.AttachedLabels`
model and accept these options. ``text`` is the required argument. All other
options are keyword arguments. Update the returned model to change the labels
later.

.. list-table::
    :header-rows: 1
    :widths: 23 20 57

    * - Option
      - Default
      - Meaning
    * - ``text``
      - Required
      - Source column name, or literal text wrapped in ``value()``. Null and empty entries are skipped.
    * - ``at``
      - ``"auto"``
      - Host anchor. Bars use their value end, points their source position, and paths their screen-space midpoint. Use ``field()`` for per-row path fractions. See placement details below.
    * - ``x``, ``y``
      - ``None``
      - Paired explicit data coordinates for the label position. Each accepts a scalar or source field. When supplied, ``at`` still provides host path information for orientation and normal offsets.
    * - ``rows``
      - ``None``
      - Source row indices to label. By default all rows in the filtered renderer view are eligible.
    * - ``x_offset``
      - ``0``
      - Horizontal offset. Screen pixels by default, positive right. Data units follow the x scale.
    * - ``y_offset``
      - ``0``
      - Vertical offset. Screen pixels by default, positive up. Data units follow the y scale.
    * - ``normal_offset``
      - ``0``
      - Offset to the left of the directed path. Screen pixels by default. Data units measure distance in x/y data coordinates. Ignored on glyphs without a path tangent.
    * - ``orientation``
      - ``"screen"``
      - ``"screen"`` keeps text horizontal. ``"path"`` follows the local tangent on Segment, MultiLine, Geometry lines, Arc, Wedge, AnnularWedge and Bézier paths. Use ``field()`` for per-row orientation. Other glyphs remain horizontal.
    * - ``keep_upright``
      - ``True``
      - Flip path-oriented text when necessary to avoid upside-down labels. Does not change the normal-offset direction.
    * - ``background_fill_color``
      - ``None``
      - Optional label background color.
    * - ``background_fill_alpha``
      - ``1``
      - Background opacity, from 0 to 1.
    * - ``padding``
      - ``3``
      - Background padding in screen pixels.
    * - ``visible``
      - ``True``
      - Show or hide the labels.
    * - ``text_color``
      - ``"#444444"``
      - Text color.
    * - ``text_alpha``
      - ``1``
      - Text opacity, from 0 to 1.
    * - ``text_font``
      - ``"helvetica"``
      - Font family.
    * - ``text_font_size``
      - ``"10pt"``
      - CSS font size.
    * - ``text_font_style``
      - ``"normal"``
      - ``"normal"``, ``"italic"``, ``"bold"`` or ``"bold italic"``.
    * - ``text_align``
      - ``"center"``
      - ``"left"``, ``"center"`` or ``"right"``.
    * - ``text_baseline``
      - ``"middle"``
      - ``"top"``, ``"middle"``, ``"bottom"``, ``"alphabetic"``, ``"hanging"`` or ``"ideographic"``.
    * - ``text_line_height``
      - ``1.2``
      - Line spacing as a multiple of the font height.
    * - ``text_outline_color``
      - ``None``
      - Optional text outline color.
    * - ``text_outline_width``
      - ``1``
      - Text outline width in screen pixels.
    * - ``name``
      - ``None``
      - Optional model name.
    * - ``tags``
      - ``[]``
      - Arbitrary model tags.
    * - ``syncable``
      - ``True``
      - Synchronize browser-side model changes with a Bokeh server.

The three offsets and the text style properties support source-backed values.
Set ``x_offset_units``, ``y_offset_units`` or ``normal_offset_units`` to
``"data"`` to change an offset's units. Screen units remain the default.
Data-unit x and y offsets add to the inverse-mapped anchor coordinates before
the scales map them back to the screen. Positive data offsets follow the data
axes, including reversed axes. A data-unit normal offset has Euclidean length
in x/y data coordinates. Its direction comes from inverse-mapping a one-pixel
screen normal at the anchor. On nonlinear scales, the full data displacement
is mapped back through the scales. Data offsets are combined before any
screen-pixel offsets are added. Data-unit offsets require numeric axes.

``at`` and ``orientation`` also accept ``field()`` specifications. A placement
field on a path glyph supplies fractions from 0 to 1. Other values skip that
row. An orientation field supplies ``"screen"`` or ``"path"``. Null or unknown
orientations also skip the row. Named scalar anchors and
orientations remain literal values. Use explicit ``field()`` or ``value()``
specifications when needed to distinguish column names from literals.

Bars and quads accept side and corner anchors, such as ``"top"``,
``"center_left"`` and ``"top_right"``. Bars also accept ``"start"``,
``"middle"`` and ``"end"``. Segment, MultiLine, Geometry lines, Arc, Wedge, AnnularWedge and Bézier paths accept those
three positions or a fraction from 0 to 1 measured along the mapped screen
path. For Bézier paths, this measures path length rather than the curve
parameter. ``add_edge_labels()`` defaults to ``at="middle"``. Other XY glyphs use their source row position and accept
``"auto"``, ``"middle"``, ``"center"`` and ``"center_center"``.

Wedge and AnnularWedge path placement follows the outer circular boundary.
``"middle"`` and fractional positions use that boundary. ``"center"`` keeps
the interior anchor, and ``"auto"`` retains the default interior placement.

Arc placement follows the rendered sweep, including its direction and wrapping
across a full turn. Fractions measure distance along the circular arc, and
``"auto"`` places the label at its midpoint. For example:

.. code-block:: python

    arcs = p.arc(x=0, y=0, radius=1, start_angle=0, end_angle=1.5)
    arcs.add_labels(value("Angle"), at="middle", orientation="path", normal_offset=12)

The following example groups the placement controls beside the arc. Toggle
``Follow arc direction`` to compare horizontal and path-aligned text.

.. bokeh-plot:: __REPO__/examples/basic/annotations/arc_labels.py
    :source-position: above

Normal offsets follow the directed tangent independently of text rotation.
With centered text anchors, they measure distance to the label center, not
minimum clearance between the text box and the curve. See
:ref:`ug_topics_graph_edge_labels` for examples.

.. _ug_basic_annotations_axis_labels:

Axis labels and crosshair readouts
----------------------------------

An :class:`~bokeh.models.GlyphAxisLabel` displays text from a glyph anchor on an
axis rule or frame edge. Create one with
:meth:`~bokeh.models.GlyphRenderer.add_axis_labels`. For a transient cursor
readout, :meth:`~bokeh.models.CrosshairTool.add_axis_labels` returns a
:class:`~bokeh.models.CrosshairAxisLabel`. Both helpers return a model that
you can update later.

Set ``axis`` to target an axis rule, including one with a fixed location or an
extra range. Set ``side`` to ``"left"``, ``"right"``, ``"above"``, or
``"below"`` to target a frame edge. These options are mutually exclusive.
An explicit axis supplies its scale and tick formatter. A frame side uses the
renderer coordinate range and a matching axis formatter when available.

The ``template`` property of either model uses a plain-text subset of the
:ref:`HoverTool field syntax <ug_interaction_tools_formatting_tooltip_fields>`,
with ``$value`` for the projected coordinate:

.. list-table::
    :header-rows: 1
    :widths: 23 52 25

    * - Template syntax
      - Meaning
      - Example
    * - Literal text
      - Prints exactly as written.
      - ``"Peak"``
    * - ``@field``
      - Reads a column from the attached renderer's data source at the anchor's source row.
      - ``@series``
    * - ``@{field name}``
      - Reads a source column whose name contains spaces.
      - ``@{series name}``
    * - ``$value``
      - Uses the projected coordinate. Without a format, it uses the target axis formatter.
      - ``$value``
    * - ``{format}``
      - Appends a format to a placeholder. Map that placeholder to ``"numeral"``, ``"datetime"``, or ``"printf"`` in ``formatters`` when needed.
      - ``$value{%F}``
    * - ``\@`` or ``\$``
      - Prints a placeholder-like character literally.
      - ``r"\@name"``

For a date readout, use ``template="$value{%F}"`` with
``formatters={"$value": "datetime"}``.
Each renderer anchor retains its source row. For a path position on a single
``Line``, the nearest source vertex provides that row. ``rows`` filters those
source rows. If it excludes the vertex nearest a fractional anchor, that
anchor has no label.
Interpolated content remains text rather than HTML.

.. note::

    Crosshair readouts have no renderer source row. Their templates can use
    ``$value``, but cannot use ``@field`` or ``@{field name}``.

Style either helper's returned model with the usual text properties, such as
``text_font_size``, ``text_font_style``, ``text_color``, and ``text_alpha``.
For source-backed colors, pass a column name such as ``color="color"``. You
can also reuse a glyph's color spec, for example
``color=line.glyph.line_color``.
``background_fill_color``, ``background_fill_alpha``, and ``padding`` control
the text box. Crosshair readouts use a dark fill and light text by default.
You can update these properties on the returned model after display.

.. _ug_basic_annotations_axis_labels_line_ends:

Labels at line ends
~~~~~~~~~~~~~~~~~~~

The ``at`` and ``rows`` options select host anchors and source rows. Multi-line,
segment, arc, Bézier, wedge, and annular wedge paths accept named endpoints,
fractions of mapped path length, lists of fractions, and a source field
containing a list per row. Wedge placements follow the outer circular boundary.
Persistent labels reserve space at the targeted frame side. Set
``avoid_overlap=True`` to move colliding boxes from the same GlyphAxisLabel along
that edge. A label with no free position is hidden. The projected coordinate
and displayed value stay fixed. Each visible anchor creates a text box, so use
``rows`` to limit labels on large sources.

.. bokeh-plot:: __REPO__/examples/basic/annotations/axis_labels_line_ends.py
    :source-position: above

.. _ug_basic_annotations_axis_labels_paths:

Labels at path attachments
~~~~~~~~~~~~~~~~~~~~~~~~~~

An axis label can follow any supported path attachment, including a point
between the endpoints. On a single ``Line``, a fraction measures position along
the whole rendered path. Give a path marking, an attached text label, and an
axis label the same ``at`` value to keep them at one point as the line changes.
The example uses ``at=0.5`` for the midpoint. The renderer helper defaults to
the line end when ``at`` is omitted.

.. bokeh-plot:: __REPO__/examples/basic/annotations/axis_labels_midpoint.py
    :source-position: above

.. _ug_basic_annotations_axis_labels_crosshair:

Crosshair readouts
~~~~~~~~~~~~~~~~~~

A crosshair supplies its coordinate automatically, so it does not accept
``at``, ``rows``, or source fields. Its labels sit in the axis area by default.
Set ``inside=True`` to place a text box just inside the frame instead. Set an
individual readout's ``visible`` property to control it from code. The
crosshair toolbar menu changes ``show_axis_labels`` to show or hide all its
readouts together. Individual ``CrosshairAxisLabel.visible`` settings remain
independent. Visible readouts are included in plot exports.

.. bokeh-plot:: __REPO__/examples/basic/annotations/axis_labels_crosshair.py
    :source-position: above

.. _ug_basic_annotations_titles:

Titles
------

Use |Title| annotations to add descriptive text which is rendered around
the edges of a plot.

If you use the |plotting interface|, the quickest way to add a basic title is to
pass the text as the ``title`` parameter to |figure|:

.. bokeh-plot:: __REPO__/examples/basic/annotations/title_basic.py
    :source-position: above

The default title is generally located above a plot, aligned to the left.

The title text may value contain newline characters which will result in a
multi-line title.

.. code-block:: python

    p = figure(title="A longer title\nwith a second line underneath")

To define the placement of the title in relation to the plot, use the
``title_location`` parameter. A title can be located above, below, left, or
right of a plot. For example:

.. bokeh-plot:: __REPO__/examples/basic/annotations/title_location.py
    :source-position: above

Use your plot's ``.title`` property to customize the default |Title|. Use the
standard |text properties| to define visual properties such as font, border, and
background.

This example uses the ``.title`` property to set the font and background
properties as well as the title text and title alignment:

.. bokeh-plot:: __REPO__/examples/basic/annotations/title_visuals.py
    :source-position: above

Note that the ``align`` property is relative to the direction of the text. For
example: If you have placed your title on the left side of your plot, setting
the ``align`` property to ``"left"`` means your text is rendered in the lower
left corner.

To add more titles to your document, you need to create additional |Title|
objects. Use the |add layout| method of your plot to include those additional
|Title| objects in your document:

.. bokeh-plot:: __REPO__/examples/basic/annotations/title_additional.py
    :source-position: above

If a title and a :ref:`toolbar <ug_interaction_tools>` are placed on the same side
of a plot, they will occupy the same space:

.. bokeh-plot:: __REPO__/examples/basic/annotations/title_toolbar.py
    :source-position: above

If the plot size is large enough, this can result in a more compact plot.
However, if the plot size is not large enough, the title and toolbar may
visually overlap.

.. _ug_basic_annotations_legends:

Legends
-------

The easiest way to add a legend to your plot is to include any of the
:ref:`legend_label <ug_basic_annotations_legends_legend_label>`,
:ref:`legend_group <ug_basic_annotations_legends_legend_group>`,
or :ref:`legend_field <ug_basic_annotations_legends_legend_field>` properties
when calling glyph methods. Bokeh then creates a |Legend| object for you
automatically.

For more advanced control over a plot's legend, access the |Legend| object
:ref:`directly <ug_basic_annotations_legends_manual>`.

.. _ug_basic_annotations_legends_legend_label:

Basic legend label
~~~~~~~~~~~~~~~~~~

To provide a simple explicit label for a glyph, pass the ``legend_label``
keyword argument:

.. code-block:: python

    p.scatter('x', 'y', legend_label="some label")

If you assign the same label name to multiple glyphs, all the glyphs will be
combined into a single legend item with that label.

.. bokeh-plot:: __REPO__/examples/basic/annotations/legend_label.py
    :source-position: above

.. _ug_basic_annotations_legends_legend_group:

Automatic grouping (Python-side)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

If your data is in the form of a |ColumnDataSource|, Bokeh can generate legend
entries from strings in one of the ColumnDataSource's columns. This way, you can
create legend entries based on groups of glyphs.

To use data from a column of a ColumnDataSource to generate your plot's legend,
pass the column name as the ``legend_group`` keyword argument to a glyph method:

.. code-block:: python

    p.circle('x', 'y', radius=0.5, legend_group="colname", source=source)

Because ``legend_group`` references a column of a ColumnDataSource, you need to
always provide a ``source`` argument to the glyph method as well. Additionally,
the column containing the label names has to be present in the data source at
that point:

.. bokeh-plot:: __REPO__/examples/basic/annotations/legend_group.py
    :source-position: above

Using ``legend_group`` means that Bokeh groups the legend entries immediately.
Therefore, any subsequent Python code will be able to see the individual legend
items in the ``Legend.items`` property. This way, you can re-arrange or modify
the legend at any time.

.. _ug_basic_annotations_legends_legend_field:

Automatic grouping (browser-side)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

You also have the option to only group elements within your legend on the
:term:`JavaScript side <BokehJS>`, in the browser. Using browser-side grouping
makes sense if you want to group a column that is only computed on the
JavaScript side, for example.

.. code-block:: python

    p.circle('x', 'y', radius=0.5, legend_field="colname", source=source)

In this case, the Python code does *not* see multiple items in ``Legend.items``.
Instead, there is only a single item that represents the grouping, and the
grouping happens in the browser.

.. bokeh-plot:: __REPO__/examples/basic/annotations/legend_field.py
    :source-position: above

.. _ug_basic_annotations_legends_item_visibility:

Hiding legend items
~~~~~~~~~~~~~~~~~~~

To manually control the visibility of individual legend items, set the
``visible`` property of a :class:`~bokeh.models.annotations.LegendItem` to
either ``True`` or ``False``.

.. bokeh-plot:: __REPO__/examples/basic/annotations/legends_item_visibility.py
    :source-position: above

.. note::
    If all items in a legend are invisible, the entire legend will be hidden.
    Also, if you use
    :ref:`automatic grouping on the browser side <ug_basic_annotations_legends_legend_field>`
    and set the visibility of a ``legend_field`` item to ``False``, the entire
    group will be invisible.

.. _ug_basic_annotations_legends_two_dimensions:

Two dimensional legends
~~~~~~~~~~~~~~~~~~~~~~~

To get a legend with more than one column or row, it is possible to set the
``nrows`` or ``ncols`` property of the |Legend| with a positive integer.
This can be useful if there is not enough space for all legend items in one line
and can avoid a truncated legend.
The definition of the rows and columns depends on the ``orientation`` of the legend.

.. bokeh-plot:: __REPO__/examples/basic/annotations/legend_two_dimensions.py
    :source-position: above

.. _ug_basic_annotations_legends_manual:

Manual legends
~~~~~~~~~~~~~~

To build a legend by hand, don't use any of the ``legend`` arguments and instead
assign values to the various properties of a |Legend| object directly.

.. bokeh-plot:: __REPO__/examples/models/legends.py
    :source-position: none

To see the source code which creates the figure above please visit the complete
:doc:`legend example</docs/examples/models/legends>` single page.

Explicit index
~~~~~~~~~~~~~~

To explicitly specify which index into a |ColumnDataSource| to use in a legend,
set the ``index`` property of a :class:`~bokeh.models.annotations.LegendItem`.

This is useful for displaying multiple entries in a legend when you use glyphs
that are rendered in several parts, such as
:class:`~bokeh.models.glyphs.MultiLine`
(:func:`~bokeh.plotting.figure.multi_line`) or
:class:`~bokeh.models.glyphs.Patches` :func:`~bokeh.plotting.figure.patches`:

.. bokeh-plot:: __REPO__/examples/basic/annotations/legends_multi_index.py
    :source-position: above

Interactive legends
~~~~~~~~~~~~~~~~~~~

You can use legends as interactive elements to control some aspects of the
appearance of your plot. Clicking or tapping on interactive legend entries
controls the visibility of the glyphs associated with the legend entry.

See |interactive legends| in the user guide for more information and examples.

.. note::
    The features of |interactive legends| currently only work on the basic
    legend labels described :ref:`above <ug_basic_annotations_legends_legend_label>`.
    Legends that are created by specifying a column to automatically group do
    not yet support interactive features.

.. _ug_basic_annotations_color_bars:

Color bars
----------

To create a |ColorBar|, you can pass an instance of |ColorMapper| containing
a color palette, for example:

.. code:: python

    color_bar = ColorBar(color_mapper=color_mapper, padding=5)

However, for many glyphs, you can call ``construct_color_bar`` on the renderer
returned by the glyph method to create a color bar automatically, if the glyph
already has a color mapping configured:

.. code:: python

    color_bar = r.construct_color_bar(padding=5)

Color bars can be located inside as well as left, right, below, or above the
plot. Specify the location of a color bar when adding the |ColorBar| object to
the plot using the |add layout| method.

.. bokeh-plot:: __REPO__/examples/basic/annotations/colorbar_log.py
    :source-position: above

.. _ug_basic_annotations_size_bars:

Size bars
---------

|SizeBar| is a visual indicator that allows you to gauge the size of radial glyphs,
like |Circle| or |Ngon| (N-sided polygons), which essentially allows you to add a third dimension to
2D scatter plots.

To create a |SizeBar| the user needs at least to provide a reference to a glyph
renderer, either an explicit or an implicit one.

.. code:: python

    from bokeh.models import SizeBar
    from bokeh.plotting import figure

    plot = figure()
    cr = plot.circle([1, 2, 3], [1, 2, 3], radius=[0.1, 0.5, 1.7])
    size_bar = SizeBar(renderer=cr) # or leave the default "auto"
    plot.add_layout(size_bar, "below")

The |SizeBar| can be positioned on any side of the plot using the |add layout| method.
Common positioning options include ``"below"``, ``"above"``, ``"left"``, or ``"right"``.

You can customize the appearance and behavior of the size bar using various properties:

* ``orientation``: Set to ``"horizontal"`` or ``"vertical"`` to control the bar's orientation
* ``title``: Add a descriptive title to the size bar
* ``width`` and ``height``: Control the size bar dimensions
* Standard styling properties like ``background_fill_color``, ``border_line_color``, etc.

.. code:: python

    from bokeh.models import SizeBar
    from bokeh.plotting import figure

    plot = figure(width=400, height=300)
    cr = plot.circle([1, 2, 3, 4], [1, 2, 3, 4], radius=[0.2, 0.4, 0.6, 0.8])

    size_bar = SizeBar(
        renderer=cr,
        orientation="vertical",
        title="Circle Size",
        width=100,
        background_fill_color="lightgray",
        border_line_color="black"
    )
    plot.add_layout(size_bar, "right")

.. bokeh-plot:: __REPO__/examples/basic/annotations/size_bar.py
    :source-position: above

.. _ug_basic_annotations_scale_bars:

Scale bars
----------

|ScaleBar| is a visual indicator that allows to gauge the size of features on
a plot. This is particularly useful with maps or images like CT or MRI scans,
and in situations where using axes would be otherwise inappropriate or too
verbose.

To create a |ScaleBar| the user needs at least to provide a |Range|, either
an explicit or an implicit one.

.. code:: python

    from bokeh.models import Range1d, ScaleBar

    scale_bar = ScaleBar(range=Range1d(start=0, end=1000))
    plot.add_layout(scale_bar)

The range can also be shared with a plot:

.. code:: python

    from bokeh.models import Range1d, ScaleBar

    scale_bar = ScaleBar(range=plot.y_range)
    plot.add_layout(scale_bar)

The default range for a |ScaleBar| is ``"auto"``, which uses the default x or y
range of a plot the scale bar is associated with, depending on the orientation
of the scale bar (``XYPlot.x_range`` for ``"horizontal"`` and ``XYPlot.y_range`` for
``"vertical"`` orientation).

Additionally the user can provide units of measurement (``ScaleBar.dimensional``,
which takes an instance of ``Dimensional`` model) and the unit of the data range
(``ScaleBar.unit``). The default units of measurement is metric length represented
by ``MetricLength`` model and the default unit of data range is meter (``"m"``),
the same as the base unit of the default measurement system.

If the unit of the data range is different from the base unit, then the user can
indicate this by changing ``ScaleBar.unit`` appropriately. For example, if the
range is in kilometers, then the user would indicate this with:

.. code:: python

    from bokeh.models import ScaleBar, Metric

    scale_bar = ScaleBar(
        range=plot.y_range,
        unit="km",
    )
    plot.add_layout(scale_bar)

Other units of measurement can be provided by configuring ``ScaleBar.dimensional``
property. This can be other predefined units of measurement like imperial length
(``ImperialLength``) or angular units (``Angular``). The user can also define
custom units of measurement. To define custom metric units, for example for a plot
involving electron volts (eV), the user would use ``Metric(base_unit="eV")`` as
the basis:

.. code:: python

    from bokeh.models import ScaleBar, Metric

    scale_bar = ScaleBar(
        range=plot.y_range,
        unit="MeV",
        dimensional=Metric(base_unit="eV"),
    )
    plot.add_layout(scale_bar)

Non-metric units of measurement can be constructed with ``CustomDimensional``
model. For example, angular units of measurements can be defined as follows:

.. code:: python

    from bokeh.models import ScaleBar
    from bokeh.models.annotations.dimensional import CustomDimensional

    units = CustomDimensional(
        basis={
            "°":  (1,      "^\\circ",           "degree"),
            "'":  (1/60,   "^\\prime",          "minute"),
            "''": (1/3600, "^{\\prime\\prime}", "second"),
        }
        ticks=[1, 3, 6, 12, 60, 120, 240, 360]
    )

    scale_bar = ScaleBar(
        range=plot.y_range,
        unit="''",
        dimensional=units,
    )
    plot.add_layout(scale_bar)

A complete example of a scale bar with custom units of measurement:

.. bokeh-plot:: __REPO__/examples/basic/annotations/scale_bar_custom_units.py
    :source-position: above

.. _ug_basic_annotations_arrows:

Arrows
------

Use :meth:`~bokeh.plotting.figure.arrow` to connect glyphs and labels or to
highlight plot regions. It creates a ``Segment`` glyph renderer with reusable
|ArrowHead| decorations, so arrows support data sources, selection, hover, and
server updates like other glyphs.

By default, ``figure.arrow()`` creates a one-sided arrow with an ``OpenHead``
at ``end`` and no marking at ``start``. For a double-sided arrow, set both
``start`` and ``end`` to arrowhead instances.

The available arrowheads are:

.. bokeh-plot:: __REPO__/examples/basic/annotations/arrowheads.py
    :source-position: none

Control the appearance of an arrowhead with these properties:

* use the ``size`` property to control the size of any arrowheads
* use the standard |line properties| such as ``line_color`` and ``line_alpha``
  to control the appearance of the outline of the arrowhead.
* use ``fill_color`` and ``fill_alpha`` to control the appearance of the
  arrowhead's inner surface, if applicable.

Pass standard |line properties| to ``figure.arrow()`` to control the arrow
shaft. For example:

.. code-block:: python

    my_arrow = plot.arrow(
        x_start=0, y_start=0,
        x_end=1, y_end=1,
        line_color="blue", line_alpha=0.6,
    )

The return value is a ``GlyphRenderer``. This means you can update the shaft
through ``my_arrow.glyph`` and use the renderer with selection and inspection
tools. The ``x_range_name`` and ``y_range_name`` keyword arguments select
non-default ranges as described in :ref:`ug_basic_axes_twin`.

.. bokeh-plot:: __REPO__/examples/basic/annotations/arrow.py
    :source-position: above

To draw a vector field, use ``p.quiver(x, y, u, v, scale=scale)``. Each
arrow starts at ``(x, y)`` and ends at ``(x + scale*u, y + scale*v)`` in
data coordinates. Pass four equally sized arrays, or pass four column
names and a data source. With a source, the endpoints update when the
underlying data changes. The following example colors
both the shafts and arrowheads by vector magnitude:

.. bokeh-plot:: __REPO__/examples/basic/annotations/quiver.py
    :source-position: above

Marking existing paths
~~~~~~~~~~~~~~~~~~~~~~~~~~

To add arrowheads to an existing ``Segment``, ``Line``, ``MultiLine``, ``Geometry``, ``Bezier``, or ``Arc``
renderer, use :meth:`~bokeh.models.GlyphRenderer.add_path_marking`:

.. code-block:: python

    from bokeh.models import NormalHead

    renderer = plot.segment(x0=0, y0=0, x1=1, y1=1, line_color="navy")
    path_marking = renderer.add_path_marking(
        NormalHead(size=12, fill_color="navy", line_color="navy"),
        at="end",
    )

``figure.arrow()`` is a convenience API for creating a ``Segment`` renderer
and adding its start and end markings. With ``add_path_marking()``, you
choose the glyph yourself and attach markings at ``"start"``, ``"middle"``,
or ``"end"``. The method returns a ``PathPlacement`` model, which you can update
later, for example with ``path_marking.inset = 10``. Path markings can also be added
or removed after display, and replacing ``path_marking.marking`` rebuilds its
head view. These changes work through server document patches as well.

Set a path marking's ``angle`` to rotate it counterclockwise around its anchor.
The default ``angle_reference="auto"`` uses the usual path orientation.
Use ``"left"`` or ``"right"`` to start from the corresponding normal to the
forward screen-space tangent, or ``"screen"`` to measure from straight up.
The angle can be a fixed value or a source field. It defaults to zero radians.
Only unrotated automatic placements trim the shaft.

.. code-block:: python

    from math import pi
    from bokeh.models import NormalHead

    renderer = plot.segment(0, 0, 1, 1)
    renderer.add_path_marking(
        NormalHead(), at="end", angle_reference="screen", angle=-pi/2,
    )

The dot marks the start of the curve in each panel. The left and right
normals point in opposite directions at the same positions. The squares use
a fixed rotation relative to the screen.

.. bokeh-plot:: __REPO__/examples/basic/annotations/path_marking_angles.py
    :source-position: above

Arrow endpoints use data coordinates. Arrowhead size, visuals, and decoration
``inset`` can refer to fields in the
renderer's data source. Size and inset are measured in screen pixels. Head
visuals can be configured separately, or ``inherit_visuals`` can list the
properties that should follow the host glyph. For example,
``NormalHead(inherit_visuals=["line_color", "line_width", "fill_color"])``
inherits the shaft color and width, using the shaft color for the head fill.
Leave a property out of the list to use the marking's own value. Inheritance
is resolved against the active visual-state glyph when painting, so it follows
selection, hover, muting, and live updates. Shared markings can therefore
inherit different values from different hosts. The default ``OpenHead`` created
by ``figure.arrow()`` inherits shaft color, alpha, and width. An end inset moves the
head back along the path, and the visible shaft stops at the rear of the
head. On ``MultiLine`` and :ref:`Geometry lines <ug_basic_areas_geometry_lines>`,
the head follows the path's local tangent.

The following example attaches markings to vectorized segments and
multi-segment paths without calling ``figure.arrow()``:

.. bokeh-plot:: __REPO__/examples/basic/annotations/line_markings.py
    :source-position: above

For named positions, start and end use endpoint tangents, honor
``inset``, and trim the shaft. Middle uses rear-to-tip chord alignment at
half the screen-space path length, without inset or shaft trimming.

The ``Segment``, ``Line``, ``MultiLine``, ``Geometry``, ``Bezier``, and ``Arc`` glyphs
use the ``SupportsPathMarking`` mixin, which defines ``path_markings``.
For a ``Line``, the first data row supplies marking size, inset, and
non-inherited visuals. Start and end refer to the entire finite path, including
across NaN-separated subpaths. A middle marking follows the visual state of
the segment containing the midpoint by path length. ``Bezier`` decorations use
adaptive screen-space subdivision with a 0.25-pixel chord tolerance and a
recursion limit of 12. Undecorated Beziers retain native cubic rendering.

The following example shares one arrowhead between a Line and a Bezier. Heads
inherit each shaft's color and alpha while retaining a thin, explicit outline
width, so increasing the shaft width keeps the filled heads crisp. The Bezier
also uses tee markings to show the quarter and three-quarter positions.

.. bokeh-plot:: __REPO__/examples/basic/annotations/path_marking_insets.py
    :source-position: above

.. _ug_basic_annotations_path_markings:
.. _arrowhead-placement:

Path marking placement
~~~~~~~~~~~~~~~~~~~~~~

Use :meth:`~bokeh.models.GlyphRenderer.add_path_marking` to attach a marking to
an existing path. The :class:`~bokeh.models.Marking` you pass in defines what
to draw, such as a :class:`~bokeh.models.NormalHead` or a
:class:`~bokeh.models.ScatterMarking`. The returned :class:`~bokeh.models.PathPlacement`
holds that marking and controls where it goes and how it rotates through
``positions``, ``angle``, and ``angle_reference``.

Pass ``"start"``, ``"middle"``, or ``"end"`` to place it at a named position.

.. code-block:: python

    renderer.add_path_marking(NormalHead(size=12), at="end")

To place markings along the path, pass a fraction, a sequence, or a
one-dimensional NumPy array. Fractions run from 0 to 1 and measure the
path's length on screen. A fixed list applies to every path. Update
``positions`` to move the markings or switch between named and fractional
placement.

.. code-block:: python

    markings = renderer.add_path_marking(NormalHead(size=12), at=[0.2, 0.5, 0.8])
    markings.positions = "end"  # Switch to endpoint placement.

For an arrowhead at the end of a path, call
:meth:`~bokeh.models.GlyphRenderer.add_arrowheads`. The default ``OpenHead``
inherits the shaft's line color, alpha, and width.

.. code-block:: python

    renderer.add_arrowheads()

Use :class:`~bokeh.models.ScatterMarking` to draw a scatter marker centered at
each position. In this example, ``"end"`` and ``1.0`` place the same marker at
the tip and leave the line intact.

.. bokeh-plot:: __REPO__/examples/basic/annotations/marker_markings.py
    :source-position: above

Pass a source field to set positions for each path separately. Store a list
of fractions in each row, or an empty list to skip that path. In this example,
the empty list leaves the second path from the top without arrowheads.

.. bokeh-plot:: __REPO__/examples/basic/annotations/field_arrowheads.py
    :source-position: above

Updating the column moves the markings. The :ref:`animated arrows example <example_animated_arrows_basic/annotations>`
updates the positions while leaving one path unmarked.

Bokeh checks each list when it draws the path. Markings on the same path share
the size and visuals from that row. A ``Line`` takes its positions and visuals
from the first row. On an ``Arc``, fractions follow the arc's sweep, including
wrapped angles and full turns.

Named endpoints follow the path's tangent and trim the shaft by the length of
the marking behind its anchor. Fractional placements leave the shaft intact.
They follow the chord from a point that far back on the same finite subpath
to the anchor. If the chord has zero length, the marking uses the forward
tangent. An arrowhead at ``"start"`` points out of the path, while one at
``0.0`` points forward.

Both arrowheads below have their tip at ``(280, 0)``. With ``"end"``, the
shaft stops at the back of the head. With ``1.0``, it runs to the tip.
The default ``OpenHead`` leaves the shaft intact and follows the tangent
at either placement because it has zero rear extent.

.. bokeh-plot:: __REPO__/examples/basic/annotations/arrowhead_placement.py
    :source-position: above

Pass ``inset`` with ``at="start"`` or ``at="end"`` to move the marking inward.
Use ``selection_marking``, ``nonselection_marking``, ``hover_marking``, and
``muted_marking`` to override the marking on configured state glyphs.

This example compares fractions on several glyphs and animates arrowheads
by updating their position lists.

.. bokeh-plot:: __REPO__/examples/basic/annotations/path_markings.py
    :source-position: above


.. _ug_basic_annotations_bands:

Bands
-----

A |Band| annotation is a colored stripe that is dimensionally linked to the data
in a plot. One common use for the band annotation is to indicate uncertainty
related to a series of measurements.

To define a band, use either |screen units| or |data units|.

.. bokeh-plot:: __REPO__/examples/basic/annotations/band.py
    :source-position: above

.. _ug_basic_annotations_box_annotations:

Box annotations
---------------

A ``BoxAnnotation`` is a rectangular box that you can use to highlight specific
plot regions. Use either |screen units| or |data units| to position a box
annotation.

To define the bounds of these boxes, use the ``left``/``right`` or ``top``/
``bottom`` properties. If you provide only one bound (for example, a ``left``
value but no ``right`` value), the box will extend to the edge of the available
plot area for the dimension you did not specify.

.. bokeh-plot:: __REPO__/examples/basic/annotations/box_annotation.py
    :source-position: above

.. _ug_basic_annotations_polygon_annotations:

Polygon annotations
-------------------

A |PolyAnnotation| is a polygon with vertices in either |screen units| or
|data units|.

To define the polygon's vertices, supply a series of coordinates to the
``xs`` and ``ys`` properties. Bokeh automatically connects the last vertex
to the first to create a closed shape.

.. bokeh-plot:: __REPO__/examples/basic/annotations/polygon_annotation.py
    :source-position: above

.. _ug_basic_annotations_labels:

Labels
------

Labels are rectangular boxes with additional information about glyphs or plot
regions.

To create a single text label, use the |Label| annotation. Those are the most
important properties for this annotation:

* A ``text`` property containing the text to display inside the label.
* ``x`` and ``y`` properties to set the position (in |screen units| or
  |data units|).
* ``x_offset`` and ``y_offset`` properties to specify where to place the label
  in relation to its ``x`` and ``y`` coordinates.
* The standard |text properties| as well as other styling parameters such as
* ``border_line`` and ``background_fill`` properties.

.. code-block:: python

    Label(x=100, y=5, x_units='screen', text='Some Stuff',
          border_line_color='black', border_line_alpha=1.0,
          background_fill_color='white', background_fill_alpha=1.0)

The ``text`` may value contain newline characters which will result in a
multi-line label.

.. code-block:: python

    Label(x=100, y=5, text='A very long label\nwith multiple lines')

To create several labels at once, use the |LabelSet| annotation. To configure
the labels of a label set, use a data source that contains columns with data for
the labels' properties such as ``text``, ``x`` and ``y``. If you assign a
value to a property such as ``x_offset`` and ``y_offset`` directly instead of a
column name, this value is used for all labels of the label set.

.. code-block:: python

    LabelSet(x='x', y='y', text='names',
             x_offset=5, y_offset=5, source=source)

The following example illustrates the use of |Label| and |LabelSet|:

.. bokeh-plot:: __REPO__/examples/basic/annotations/label.py
    :source-position: above

The ``text`` values for ``LabelSet`` may value contain newline characters which
will result in multi-line labels.

.. _ug_basic_annotations_slope:

Slopes
------

|Slope| annotations are lines that can go from one edge of the plot to
another at a specific angle.

These are the most commonly used properties for this annotation:

* ``gradient``: The gradient of the line, in |data units|.
* ``y_intercept``: The y intercept of the line, in |data units|.
* The standard |line properties|.

.. bokeh-plot:: __REPO__/examples/basic/annotations/slope.py
    :source-position: above

.. _ug_basic_annotations_spans:

Spans
-----

|Span| annotations are lines that are orthogonal to the x or y axis of a plot.
They have a single dimension (width or height) and go from one edge of the plot
area to the opposite edge.

These are the most commonly used properties for this annotation:

* ``dimension``: The direction of the span line. The direction can be one of
  these two values: Either * ``"height"`` for a line that is parallel to the
  plot's x axis. Or ``"width"`` for a line that is parallel to the plot's y
  axis.
* ``location``: The location of the span along the axis specified with
  ``dimension``.
* ``location_units``: The |unit| type for the ``location`` property. The default
  is to use |data units|.
* The standard |line properties|.

.. bokeh-plot:: __REPO__/examples/basic/annotations/span.py
    :source-position: above

.. _ug_basic_annotations_whiskers:

Whiskers
--------

Use :meth:`~bokeh.plotting.figure.whisker` to draw quantile ranges or error
bars. By default, ``base`` is the x-coordinate and ``lower`` and ``upper`` are
the y-coordinates. Use ``dimension="width"`` to draw the interval horizontally
at y-coordinate ``base``.

The endpoints are in data coordinates. Set ``cap_size`` in screen pixels.
The caps inherit the line color, alpha, and width. Like ``figure.segment()``,
``figure.whisker()`` accepts a source, a view, and line styling options and
returns a glyph renderer.

.. bokeh-plot:: __REPO__/examples/basic/annotations/whisker.py
    :source-position: above

.. |ColorMapper| replace:: :class:`~bokeh.models.mappers.ColorMapper`

.. |ArrowHead|     replace:: :class:`~bokeh.models.annotations.ArrowHead`
.. |Band|          replace:: :class:`~bokeh.models.annotations.Band`
.. |PolyAnnotation| replace:: :class:`~bokeh.models.annotations.PolyAnnotation`
.. |ColorBar|      replace:: :class:`~bokeh.models.annotations.ColorBar`
.. |SizeBar|       replace:: :class:`~bokeh.models.annotations.SizeBar`
.. |ScaleBar|      replace:: :class:`~bokeh.models.annotations.ScaleBar`
.. |Label|         replace:: :class:`~bokeh.models.annotations.Label`
.. |LabelSet|      replace:: :class:`~bokeh.models.annotations.LabelSet`
.. |Range|         replace:: :class:`~bokeh.models.ranges.Range`
.. |Slope|         replace:: :class:`~bokeh.models.annotations.Slope`
.. |Span|          replace:: :class:`~bokeh.models.annotations.Span`
.. |Title|         replace:: :class:`~bokeh.models.annotations.Title`

.. |Circle|        replace:: :class:`~bokeh.models.glyphs.Circle`
.. |Ngon|          replace:: :class:`~bokeh.models.glyphs.Ngon`
