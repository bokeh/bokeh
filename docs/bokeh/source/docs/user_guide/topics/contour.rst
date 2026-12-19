.. _ug_topics_contour:

Contour plots
=============

Contour plots are used to calculate and render lines of constant value in
two-dimensional quadrilateral grids. Both the lines and the filled regions
between lines can be rendered with a single function call.

.. _ug_topics_contour_simple:

Simple example
--------------

Here is a simple example rendering both contour lines and filled polygon
regions.

.. bokeh-plot:: __REPO__/examples/topics/contour/contour_simple.py
    :source-position: above

By convention, ``z`` is the 2D array to contour and is defined on an ``x``,
``y`` grid. Here the grid is a regularly-spaced Cartesian grid.  ``levels``
contains the sequence of levels to contour.

Both ``line_color`` and ``fill_color`` are optional keyword arguments to
:func:`~bokeh.plotting.figure.contour`. ``line_color`` must be specified to
draw contour lines and ``fill_color`` to draw filled contour polygons. They
can be scalar or vector visual properties.

.. note::

   The length of vector visual properties for contour lines is ``len(levels)``
   and for filled contour polygons it is ``len(levels)-1``.

In this example ``line_color`` is a scalar so every contour line is rendered
as a solid black line. The ``fill_color`` is a vector so that the filled
regions between contour levels are rendered with different colors.

There is a colorbar on the right of the plot which is obtained using
:meth:`~bokeh.models.ContourRenderer.construct_color_bar`. It automatically
displays the same fill and line visual properties as the contour plot.

The line renderer stores one ``MultiLineString`` per contour level. Each
disconnected path has its own coordinate array. A level with no lines has
an empty list of paths. To select a whole level by tapping any of its paths,
target the line renderer explicitly::

    from bokeh.models import TapTool

    contours = p.contour(x, y, z, levels, line_color="black")
    p.add_tools(TapTool(renderers=[contours.line_renderer]))

For explicit placements, use the same renderer helpers as for other
:ref:`Geometry lines <ug_basic_areas_geometry_lines>`. This example marks the
quarter point, labels the midpoint and shows the endpoint of each level.

.. code-block:: python

    from bokeh.models import ScatterMarking

    lines = contours.line_renderer
    lines.add_path_marking(ScatterMarking(size=10), at=0.25)
    lines.add_labels("levels", at=0.5, y_offset=12)
    lines.add_arrowheads(at="end")
    lines.add_axis_labels(at="end", side="right")

Each position is measured across the paths of a single level. Empty
levels are skipped.

Contour labels
--------------

Call :meth:`~bokeh.models.ContourRenderer.add_labels` on the object returned by
``figure.contour()`` to label the lines. Bokeh formats each contour level and
places an upright label along its path. Labels follow the lines as you pan,
zoom, or update the contour data with ``set_data()``.

.. code-block:: python

    from bokeh.models import PrintfTickFormatter

    contours = p.contour(x, y, z, levels, line_color="black")
    contours.add_labels(formatter=PrintfTickFormatter(format="%.2g"), text_font_size="10pt")

In BokehJS, pass the text as the first argument and the options as the second.
Pass ``null`` for the text to format the contour levels. The default formatter
is :class:`~bokeh.models.PrintfTickFormatter` with ``format="%.3g"``, which
uses three significant digits.

By default the label has a white background. Use ``inline_gap=True`` to leave a
gap in the contour stroke under each label on canvas and WebGL plots.
SVG plots and SVG exports draw labels over continuous strokes.
Set ``background_fill_color`` and ``background_fill_alpha`` to customize the
background. The method returns a :class:`~bokeh.models.ContourLabels` model
that you can update after creating the labels.

Automatic placement draws at most one label per level. Use
``label_all_paths=True`` to try to label each visible contour path, even when
several paths share a level. Automatic placement skips labels that would overlap.

Use ``positions=[0.25, 0.75]`` to place two labels at fixed fractions of each
level's screen-space path length. Fractions run from the first stored vertex
(zero) to the last (one) in contour traversal order, using the full mapped path
even when zooming hides part of it. Lengths of disconnected pieces are added
together, excluding the gaps between them. For a closed contour, the starting
point depends on the stored vertex order.

For different positions at each level, add a column to the contour line data
source and pass its name. For a contour with three levels:

.. code-block:: python

    contours.line_renderer.data_source.data["label_positions"] = [[0.25, 0.75], [0.5], []]
    contours.add_labels(positions="label_positions")

Empty rows draw no labels, and fractions outside the interval from zero to
one are skipped. Pass a text field name or
``value("...")`` to replace the formatted levels with custom text.

.. _ug_topics_contour_polar:

Polar grid example
------------------

Here is a more complicated example showing other features available for
contour plots.

.. bokeh-plot:: __REPO__/examples/topics/contour/contour_polar.py
    :source-position: above

The grid is polar, wrapping around on itself, and there are many more visual
properties including ``line``, ``fill`` and ``hatch`` properties. Many of
these are vector properties so that it is possible to emphasize, for example,
positive and negative contour levels differently.

All visual properties can be scalar or vector of the correct length. Color
visual properties ``line_color``, ``fill_color`` and ``hatch_color`` support a
few extra options for how they can be specified:

* A sequence of colors that is longer or shorter than required will be
  resampled using :func:`~bokeh.palettes.interp_palette`. The length 256
  palettes such as ``Cividis256`` are useful here.

* A palette collection such as ``Cividis`` may be used, which is a dictionary
  that maps from palette length (number of colors) to palette. If the
  collection contains a palette of the correct length then that is used.
  If the required length is outside of those available in the collection then
  the palette with the nearest length is used, linearly interpolated.

:func:`~bokeh.models.ContourRenderer.construct_color_bar` accepts other
keyword arguments that are passed to the
:class:`~bokeh.models.ContourColorBar` constructor to set properties such as
the ``title`` shown here.

.. _ug_topics_contour_animated:

Animated contours
-----------------

Bokeh can generate animated contour plots using ``bokeh serve`` as the contour
calculations occur in Python. Here is an example taken from
``examples/app/contour_animated.py``:

.. bokeh-plot:: __REPO__/examples/server/app/contour_animated.py
    :source-position: above

To run this on a Bokeh server use

.. code-block:: sh

    bokeh serve --show contour_animated.py

The key sequence of actions to perform the animation are:

#. Call :func:`~bokeh.plotting.figure.contour` as usual, and store the
   returned :class:`~bokeh.models.ContourRenderer`.

#. Determine the updated ``z`` array, which might be read from file or
   calculated, for example.

#. Pass the updated ``z`` and unchanged ``x``, ``y`` and ``levels`` to
   :func:`~bokeh.plotting.contour.contour_data` to generate a contour data
   object.

#. Call :meth:`~bokeh.models.ContourRenderer.set_data` with the new contour
   data object.

#. Repeat from stage 2.

The animation example here assumes the grid, contour levels and visual
properties are not changed. It is possible to do so, but care is needed to
correctly deal with changing plot bounds and assignment of visual properties
to contour levels, so it is usually easier to remove the old unwanted contour
plot and replace it with a new one in these circumstances.

Advanced details
----------------

The only compulsory keyword arguments to :func:`~bokeh.plotting.figure.contour`
are ``z``, ``levels`` and at least one of ``fill_color`` and ``line_color``.
``x`` and ``y`` are optional and if not specified a Cartesian grid will be
used with a grid spacing of 1 in both directions.

To exclude grid points from the contour calculation then either use a NumPy
masked array for ``z`` with the excluded grid points masked out, or set the
``z`` values of those grid points to ``np.nan``.

Contour lines and filled contour polygons are both implemented using the
:class:`~bokeh.models.glyphs.Geometry` glyph. The filled polygons have their
``line_width`` set to zero so their boundaries are drawn only by the contour lines.

The calculation of contours is performed by ``ContourPy``. For information
about this see the `ContourPy documentation <https://contourpy.readthedocs.io>`_.

.. note::

   Contouring was added to Bokeh version 3.0 and improvements are planned for
   future releases.
