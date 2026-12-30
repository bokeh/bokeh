.. _ug_styling_accessibility:

Accessible plots
================

This page collects best practices for creating Bokeh plots that more people
can read and use, including people with low vision, color vision
deficiencies, motor impairments, and people who use screen readers or
keyboard navigation.

None of these practices require special tooling. Most of them come down to
choosing appropriate values for properties that Bokeh already exposes, such
as colors, sizes, hatch patterns, tools, and ranges. Apply the ones that are
relevant to your audience and the context in which you publish your plots.

.. _ug_styling_accessibility_color:

Color palettes
--------------

Around one in twelve men and one in two hundred women have some form of color
vision deficiency. Choose palettes that remain distinguishable for them:

* Use one of the :ref:`accessible palettes <bokeh.palettes>` included in
  Bokeh. For categorical data, ``Colorblind`` (Okabe-Ito) and Paul Tol's
  ``Bright``, ``Vibrant``, ``Muted``, and ``HighContrast`` palettes are
  designed to be distinguishable under the common forms of color vision
  deficiency.
* For sequential data, prefer perceptually uniform palettes such as
  ``Cividis``, ``Viridis``, or ``Inferno``. ``Cividis`` in particular is
  optimized for viewers with color vision deficiencies.
* Avoid palettes that rely on telling red and green apart, such as
  ``RdYlGn``, and rainbow palettes such as ``Turbo``, which have uneven
  lightness and can create false boundaries in the data.
* Use as few colors as you need. Categorical palettes become hard to tell
  apart beyond six to eight colors. If you have more categories, consider
  grouping them, using small multiples, or encoding them with
  :ref:`texture <ug_styling_accessibility_texture>` or markers as well.
* Make sure colors have enough contrast with the background, and with adjacent colors. The
  `Web Content Accessibility Guidelines`_ (WCAG) recommend a contrast ratio of
  at least 3:1 for graphical elements and 4.5:1 for text.
* Never rely on color alone to convey meaning. Combine color with labels,
  legends, marker shapes, line dashes, or hatch patterns.

See :ref:`ug_styling_visual_palettes` for more information on using palettes.

.. _ug_styling_accessibility_descriptions:

Text descriptions
-----------------

Bokeh renders plots on an HTML canvas, which screen readers can't interpret.
Provide a text alternative that conveys the purpose of the plot and its key
takeaways, especially for plots that carry important information:

* Give every plot a descriptive title (see :ref:`ug_basic_annotations_titles`)
  and label every axis with the quantity and its units (see
  :ref:`ug_basic_annotations_axis_labels`).
* Add a short description next to the plot that summarizes what it shows,
  for example "Monthly sales rose steadily from January to June, then dropped
  by 30% in July". Describe the trend or the conclusion rather than every
  data point.
* For complex plots, such as maps, networks, or plots with many series,
  provide a longer description, and consider offering the data as a table as
  well (see :ref:`ug_styling_accessibility_tables`).

You can place a description next to a plot with a
:class:`~bokeh.models.Div` or :class:`~bokeh.models.Paragraph` widgets.

When you embed a plot in your own HTML page (see :ref:`ug_output_embed`), you
can also write the description directly in the surrounding HTML. When you
save a plot to a standalone HTML file, pass a meaningful ``title`` to
:func:`~bokeh.io.save` or :func:`~bokeh.io.output_file`, so that the page
title describes its content.

.. _ug_styling_accessibility_sizing:

Sizing and spacing
------------------

Small or crowded elements are hard to read for people with low vision and
hard to target for people with limited fine motor control.

Text
~~~~

Bokeh's default font sizes are compact: axis tick labels default to
``11px``, and axis labels and titles to ``13px``. These are accessible sizes for
 many users, but for better readability:

* Use at least ``14px`` for axis tick labels, axis labels, and legend labels,
  and larger sizes for titles.
* Avoid rotating tick labels if you can. Use horizontal bars or abbreviations
  for long category names instead.
* Leave enough space between labels so that they don't overlap, for example
  by reducing the number of ticks.

.. code-block:: python

    p.title.text_font_size = "18px"
    p.axis.axis_label_text_font_size = "16px"
    p.axis.major_label_text_font_size = "14px"
    p.legend.label_text_font_size = "14px"

You can also set these values once for all your plots with a
:ref:`theme <ug_styling_themes>`, or with inline stylesheets applied to a
parent layout (see :ref:`ug_styling_dom`).

See :ref:`ug_styling_text_properties` and :ref:`ug_styling_plots_axes_labels`
for more information on styling text.

Glyphs
~~~~~~

The `WCAG target size criterion`_ recommends that interactive targets are at
least 24 by 24 pixels. Use this as a guide for any glyph that people need to
see clearly or interact with, for example through hover tooltips or
selection:

* Use markers with a ``size`` of at least ``24`` when they are interactive,
  and leave enough space between them so that they can be told apart.
* Avoid relying on very thin lines, small markers, or low ``alpha`` values to
  carry information.
* Follow the specific guidelines for
  :ref:`line charts <ug_styling_accessibility_lines>`,
  :ref:`bar charts <ug_styling_accessibility_bars>`, and
  :ref:`annotations <ug_styling_accessibility_annotations>` below.

.. _ug_styling_accessibility_texture:

Texture in addition to color
----------------------------

Hatch patterns let you distinguish filled areas, such as bars, areas, and
patches, without relying on color. They also help when plots are printed in
grayscale.

Set ``hatch_pattern`` to one of Bokeh's built-in patterns, such as ``"/"``,
``"x"``, ``"."``, or ``"o"``, together with a fill color:

.. code-block:: python

    from bokeh.palettes import Colorblind
    from bokeh.plotting import figure

    fruits = ["Apples", "Pears", "Nectarines", "Plums"]
    counts = [5, 3, 4, 2]

    p = figure(x_range=fruits, title="Fruit counts")
    p.vbar(
        x=fruits, top=counts, width=0.8,
        fill_color=Colorblind[4], line_color="black",
        hatch_pattern=["/", "x", ".", "o"], hatch_color="white",
        hatch_scale=12,
    )

For the full list of patterns and related properties, see
:ref:`ug_styling_hatch_properties`.

For lines and markers, you can achieve the same effect with different line
dash patterns (``line_dash``) and marker types (``marker``). See
:ref:`ug_styling_line_properties` and :ref:`ug_basic_scatters_markers`.

.. _ug_styling_accessibility_tables:

Data tables
-----------

A table of the underlying data is often the most accessible alternative to a
plot. It can be read by screen readers, navigated with a keyboard, and lets
people look up exact values. Consider providing a table in addition to the
plot when the exact values matter, or when the plot is too complex to
summarize in a short description.

You can show the same |ColumnDataSource| in a plot and a :class:`~bokeh.models.DataTable`:

.. code-block:: python

    from bokeh.layouts import column
    from bokeh.models import ColumnDataSource, DataTable, TableColumn
    from bokeh.plotting import figure, show

    source = ColumnDataSource(data=dict(
        fruits=["Apples", "Pears", "Nectarines", "Plums"],
        counts=[5, 3, 4, 2],
    ))

    p = figure(x_range=source.data["fruits"], title="Fruit counts")
    p.vbar(x="fruits", top="counts", width=0.8, source=source)

    table = DataTable(
        source=source,
        columns=[
            TableColumn(field="fruits", title="Fruit"),
            TableColumn(field="counts", title="Count"),
        ],
    )

    show(column(p, table))

Because the plot and the table share a data source, selections in one are
reflected in the other. See :ref:`ug_interaction_widgets_examples_datatable`
for more information. Alternatively, you can provide the data as a regular
HTML table or a downloadable file next to the plot.

.. _ug_styling_accessibility_tools:

Tools and interactions
----------------------

Interactive tools are useful for exploring data, but they can also get in the
way. For example, a plot that captures mouse wheel or touch gestures can make
it hard to scroll the page, and unexpected pan or zoom actions can be
disorienting.

Disable unnecessary tools
~~~~~~~~~~~~~~~~~~~~~~~~~

Only include the tools that are useful for your plot. If a plot is meant to
be read rather than explored, create it without tools:

.. code-block:: python

    p = figure(tools=None)

Otherwise, list only the tools you need, and avoid activating tools that
capture scroll gestures by default:

.. code-block:: python

    p = figure(tools="pan,wheel_zoom,reset,hover", active_scroll=None)

See :ref:`ug_interaction_tools_no_tools`,
:ref:`ug_interaction_tools_specifying_tools`, and
:ref:`ug_interaction_tools_setting_active_tools` for more information.

Limit pan and zoom levels
~~~~~~~~~~~~~~~~~~~~~~~~~

If your plot needs pan and zoom tools, limit how far people can pan and zoom,
so that they can't accidentally lose the data off-screen or zoom in to a level
that has no meaning. Use the ``bounds`` property of a range to restrict
panning, and ``min_interval`` and ``max_interval`` to restrict zooming:

.. code-block:: python

    from bokeh.models import Range1d
    from bokeh.plotting import figure

    p = figure(tools="pan,wheel_zoom,reset")
    p.x_range = Range1d(0, 100, bounds=(0, 100), min_interval=10)
    p.y_range = Range1d(0, 50, bounds=(0, 50), min_interval=5)

For a ``DataRange1d``, you can set ``bounds="auto"`` to limit the range to
the extent of the data. Always include a ``ResetTool`` when people can pan or
zoom, so that they can return to the initial view. See
:ref:`ug_basic_axes_setting_ranges` for more information on ranges.

.. _ug_styling_accessibility_charts:

Guidelines for specific charts
------------------------------

.. _ug_styling_accessibility_lines:

Line charts
~~~~~~~~~~~

Use a minimum line width of 24 pixels, so that lines are easy to see and to
target with hover or tap tools:

.. code-block:: python

    p.line(x, y, line_width=24)

When you show several lines, also vary ``line_dash`` or add markers, so that
lines can be told apart without relying on color. Label lines directly or
add a legend. See :ref:`ug_basic_lines` for more information.

.. _ug_styling_accessibility_bars:

Bar charts
~~~~~~~~~~

Leave gaps between bars, so that each bar is clearly distinguishable. Set the
``width`` of bars on a categorical axis to less than ``1``, for example
``0.8``. When bars are grouped, also leave gaps between groups.

When bars are stacked, give each segment a clear outline in a color that
contrasts with the fills, such as black or white, so that the boundaries
between segments are visible. Combine this with
:ref:`hatch patterns <ug_styling_accessibility_texture>` for an encoding that
does not rely on color:

.. code-block:: python

    from bokeh.palettes import Colorblind
    from bokeh.plotting import figure

    fruits = ["Apples", "Pears", "Nectarines", "Plums"]
    years = ["2024", "2025", "2026"]
    data = {
        "fruits": fruits,
        "2024": [2, 1, 4, 3],
        "2025": [5, 3, 4, 2],
        "2026": [3, 2, 4, 4],
    }

    p = figure(x_range=fruits, title="Fruit counts by year")
    p.vbar_stack(
        years, x="fruits", width=0.8, source=data,
        fill_color=Colorblind[3], line_color="white", line_width=2,
        hatch_pattern=["/", "x", "."], hatch_color="white",
        legend_label=years,
    )

See :ref:`ug_basic_bars` for more information on bar charts.

.. _ug_styling_accessibility_annotations:

Annotations
~~~~~~~~~~~

Make annotations such as arrows, spans, and bands large enough to see and
target. Use a minimum size of 24 by 24 pixels (height and width), for example
for arrow heads, and a matching line width:

.. code-block:: python

    from bokeh.models import VeeHead

    p.arrow(
        x_start=1, y_start=1, x_end=3, y_end=3,
        end=VeeHead(size=24, line_width=4),
        line_width=4,
    )

Give annotations enough contrast with the background and with nearby glyphs,
and pair them with a text label where they carry meaning. See
:ref:`ug_basic_annotations` for more information on annotations.

Example
-------

For an example that uses custom stylesheets to give widgets visible focus,
hover, and disabled states, see the
:doc:`accessible style example </docs/examples/styling/accessible-style/accessible_style>`.

.. _Web Content Accessibility Guidelines: https://www.w3.org/TR/WCAG22/
.. _WCAG target size criterion: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
