.. _ug_basic_scatters:

Scatter plots
=============

.. _ug_basic_scatters_markers:

Scatter markers
---------------

Bokeh includes a large variety of markers for creating scatter plots. For
example, to render circle scatter markers on a plot, use the |scatter|
method of |figure| with the default marker "circle".

.. bokeh-plot:: __REPO__/examples/basic/scatters/scatter_circle.py
    :source-position: above

Similarly, use the |scatter| method of |figure| with the marker "square"
to scatter square markers on a plot.

.. bokeh-plot:: __REPO__/examples/basic/scatters/scatter_square.py
    :source-position: above

Bokeh's built-in scatter markers consist of a set of base markers, most of which
can be combined with different kinds of additional visual features. This is an
overview of all available scatter markers:

.. bokeh-plot:: __REPO__/examples/basic/scatters/markertypes.py
    :source-position: none

Bokeh also offers the opportunity to define custom markers. See
:attr:`bokeh.models.Scatter.defs` for an introduction.

.. bokeh-plot:: __REPO__/examples/basic/scatters/custom_markers.py
    :source-position: none

All the markers have the same set of properties: ``x``, ``y``, ``size`` (in
|screen units|), and ``angle`` (in radians by default). The |circle| marker is
an exception: this method accepts an additional ``radius`` property that you can
use with |data units|. This exception is not available when using "circle" as a
marker in a |scatter| call.

.. _ug_basic_scatters_urls:

Image URLs
----------

It is also possible to make scatter plots using arbitrary images for markers
using the |image_url| glyph method. The example below demonstrates using a
single image, but it is possible to pass a column of different URLs for every
point.

.. note::
    The URLs must be accessible by HTTP or HTTPS. For security reasons,
    browsers will not allow loading local (``file://``) images into HTML
    canvas elements. For similar reasons, if the page is HTTPS, then the
    URLs for the images must also be HTTPS.

.. bokeh-plot:: __REPO__/examples/basic/scatters/image_url.py
    :source-position: none

.. _ug_basic_scatters_grouped:

Grouped scatter markers
-----------------------

Use :func:`~bokeh.plotting.figure.multi_scatter` when each row of a
:class:`~bokeh.models.sources.ColumnDataSource` represents several markers.
The ``xs`` and ``ys`` columns contain nested coordinate sequences, with one
sequence per row. Marker shape, size, angle and visual properties apply to
all members of that row. Selection and hover operate on whole groups.
Hover tooltips use the group's metadata and row index.
If a row has different numbers of x- and y-coordinates, extra coordinates
in the longer sequence are ignored.

A shared source can link flat site coordinates rendered by ``scatter()`` to
nested measurements rendered by ``multi_scatter()`` without extra sources or
selection callbacks. Use :class:`~bokeh.models.glyphs.Geometry` for structured
Point or MultiPoint geometries, including data from a ``GeometryDataSource``.

Box and lasso selection require all members to be enclosed by default.
Set the selection tool's ``greedy`` property to ``True`` to select a whole
group when any member is enclosed. Tapping a member selects its whole group.
Only built-in marker shapes are supported by ``MultiScatter``. Custom
marker definitions are available on ``Scatter`` and ``Geometry``.
MultiScatter supports both the Canvas and WebGL backends.
Drawing and editing tools are not supported.

.. bokeh-plot:: __REPO__/examples/interaction/tools/multi_scatter.py
    :source-position: below

Overlay ``multi_scatter()`` on ``multi_line()`` to draw lines with markers.
Both renderers share the same nested coordinate columns and selection,
so selecting a marker highlights its entire line and marker group.

.. bokeh-plot:: __REPO__/examples/basic/lines/multi_line_scatter.py
    :source-position: below

.. |circle|    replace:: :func:`~bokeh.plotting.figure.circle`
.. |image_url| replace:: :func:`~bokeh.plotting.figure.image_url`
.. |scatter|   replace:: :func:`~bokeh.plotting.figure.scatter`
