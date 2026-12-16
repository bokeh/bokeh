.. _ug_basic_areas:

Area glyphs
===========

.. TODO: some comments

.. _ug_basic_areas_rects:

Rectangles
----------

Bars
~~~~

To create a basic bar chart, use the |hbar| (horizontal bars) or |vbar|
(vertical bars) glyph methods. Please visit the detailed documentation page
:ref:`ug_basic_bars`, because this type is so common.

.. bokeh-plot:: __REPO__/examples/basic/bars/vbar.py
    :source-position: above

Quads
~~~~~

To draw *axis aligned* rectangles by specifying the ``left``, ``right``,
``top``, and ``bottom`` positions, use the |quad| glyph function:

.. bokeh-plot:: __REPO__/examples/basic/areas/quad.py
    :source-position: above

Blocks
~~~~~~

To draw *axis aligned* rectangles by specifying the ``x`` and ``y``
coordinates for the origin, and a ``width`` and ``height``, use the |block|
glyph function:

.. bokeh-plot:: __REPO__/examples/basic/areas/block.py
    :source-position: above

Rotatable
~~~~~~~~~

To draw arbitrary rectangles by specifying center coordinates, ``width``,
``height``, and ``angle``, use the |rect| glyph function:

.. bokeh-plot:: __REPO__/examples/basic/areas/rect.py
    :source-position: above

.. _ug_basic_areas_directed:

Directed areas
--------------

Directed areas are filled regions between two series that share a common index.
For instance, a vertical directed area has one ``x`` coordinate array and two
``y`` coordinate arrays, ``y1`` and ``y2``, defining the space for Bokeh to
fill.

Single areas
~~~~~~~~~~~~

To fill an area in vertical direction, use the |varea| method. You can do the
same in horizontal direction with |harea|.

.. bokeh-plot:: __REPO__/examples/basic/areas/varea.py
    :source-position: above

Stacked areas
~~~~~~~~~~~~~

To stack directed areas, use the |varea_stack| and |harea_stack| convenience
methods.

.. bokeh-plot:: __REPO__/examples/basic/areas/varea_stack.py
    :source-position: above

.. _ug_basic_areas_patches:

Patches
-------

Single patches
~~~~~~~~~~~~~~

The following example generates a single polygonal patch from one-dimensional
sequences of ``x`` and ``y`` points using the |patch| glyph method:

.. bokeh-plot:: __REPO__/examples/basic/areas/patch_single.py
    :source-position: above

Multiple patches
~~~~~~~~~~~~~~~~

To plot several polygonal patches, use the |patches| glyph method:

.. bokeh-plot:: __REPO__/examples/basic/areas/patch_multiple.py
    :source-position: above

.. note::
    Unlike many other glyph methods, |patches| accepts a list of lists of ``x``
    and ``y`` positions for each line. The |patches| method also expects a
    scalar value or a list of scalars for each patch for parameters such as
    color, alpha, and line width. You can similarly use a ``ColumnDataSource``
    consisting of a list of lists of point coordinates and a list of scalar
    values of matching length.

Missing points
~~~~~~~~~~~~~~

Just as with the |line| and |multi_line| methods, you can pass ``NaN`` values
to |patch| and |patches| glyphs. This produces disjointed patches with gaps
for ``NaN`` values.

.. bokeh-plot:: __REPO__/examples/basic/areas/patch_missing_points.py
    :source-position: above

For |patches|, a non-finite coordinate on either axis separates subpaths.
Point selection and hover use the same subpaths as rendering. Box and lasso
selection consider the finite vertices in each source row.

.. _ug_basic_areas_multipolygons:

Multi-polygons
--------------

The |multi_polygons| method accepts separate nested ``xs`` and ``ys``
coordinates. Each source row contains a list of polygon parts. Each part
contains an exterior ring followed by any holes. The following example draws
two disconnected parts as one feature, with two holes in the first part.

.. bokeh-plot:: __REPO__/examples/basic/areas/multi_polygons.py
    :source-position: above

``MultiPolygons`` remains available for nested coordinate arrays and field
bindings on a ``ColumnDataSource``. For Polygon and MultiPolygon geometry
mappings, use the :ref:`Geometry <ug_basic_areas_polygons>` API below.

.. _ug_basic_areas_polygons:

Geometry
--------

Use the |geometry| glyph method to draw points, lines, polygons and mixed
collections. Multipart features retain one source row. For polygons, the
geometry describes exterior rings, holes, and separate parts. Each feature occupies
one source row with its own visual properties and selection index.

Simple polygon
~~~~~~~~~~~~~~

Convert literal ``x`` and ``y`` coordinates with ``GeometryDataSource.from_xy()``.

.. bokeh-plot:: __REPO__/examples/basic/areas/geometry_from_xy.py
    :source-position: above

Polygon with holes
~~~~~~~~~~~~~~~~~~

A ``Polygon`` geometry holds a list of rings. Each ring contains paired
coordinates. The first ring is the exterior, and subsequent rings are holes.

.. bokeh-plot:: __REPO__/examples/basic/areas/geometry_with_holes.py
    :source-position: above

Multi-polygon with separate parts
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

A ``MultiPolygon`` geometry holds a list of polygon parts. Each part
contains its own exterior ring and any holes.

.. bokeh-plot:: __REPO__/examples/basic/areas/geometry_with_separate_parts.py
    :source-position: above

Feature attributes and selection
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Each ``Polygon`` or ``MultiPolygon`` occupies one row in a
``GeometryDataSource``. Attribute columns supply per-feature colors and hover
values. Selecting either disconnected part of a feature selects the same row.

Hover over the habitat areas to inspect their attributes. Use tap, box, or
lasso selection to select features. Interior holes remain unfilled and do not
respond to hover or tap.

.. bokeh-plot:: __REPO__/examples/basic/areas/geometry_polygons.py
    :source-position: above

Geometry fields
~~~~~~~~~~~~~~~

Literal geometry supplied to ``figure.geometry()`` creates a
:class:`~bokeh.models.GeometryDataSource` with one feature per row. You can
also bind ``geometry`` to a field on an existing source.

Use a ``Polygon`` or ``MultiPolygon`` mapping for each feature.
``GeometryDataSource`` also accepts Shapely geometries and GeoPandas objects
through their ``__geo_interface__``. You can pass the results of Shapely
operations such as ``buffer()`` and ``difference()`` directly, preserving
holes and disconnected parts. See the
:ref:`Shapely service areas example <example_shapely_service_areas_topics/geo>`.

With an explicit source, use field bindings or scalar visual values.
``figure.geometry()`` leaves that source unchanged. Literal geometry and
visual arrays supplied without a source are collected before constructing
the new source.

To convert literal coordinate sequences, call
:meth:`~bokeh.models.GeometryDataSource.from_xy`. Use |patches| to bind
separate coordinate fields or expressions.

Low-level ``Geometry`` models take an explicit field binding, for example
``p.add_glyph(source, Geometry(geometry="geometry"))``. The
``figure.geometry()`` method supplies that binding when given a source
and no geometry argument. On a ``GeometryDataSource``, the field name is
``"geometry"``, while ``source.geometries`` stores the full sequence.
With no arguments, ``p.geometry()`` creates a ``ColumnDataSource`` with an
empty ``geometry`` column that you can populate later.

Mixed geometry features
~~~~~~~~~~~~~~~~~~~~~~~

Use the typed helpers in :mod:`bokeh.geometry` to construct these mappings
without writing their ``type`` or ``coordinates`` keys. For example::

    from bokeh.geometry import multi_line_string

    routes = multi_line_string([[[3, 1], [4, 2]], [[5, 3], [6, 4]]])
    p.geometry([routes])

The helpers return ordinary GeoJSON dictionaries. ``TypedDict`` schemas also
provide editor completion and static checking for manually written mappings.
They do not perform topology validation or close rings.

A single |geometry| renderer accepts ``Point``, ``MultiPoint``, ``LineString``,
``MultiLineString``, ``Polygon``, ``MultiPolygon`` and ``GeometryCollection``
values. Points use ``marker``, ``size`` and ``angle``. Lines use line visual
properties. Polygons and markers also use fill and hatch properties. Visual
columns, hover attributes and selection indices belong to feature rows.

A ``GeometryCollection`` in a source row shares that row across every member,
even when it mixes geometry types. Literal collections passed to
``figure.geometry()`` and positional ``GeometryDataSource`` input expand to one
selectable row per member, including collections inside GeoJSON Features.
The survey below uses explicit ``geometries=`` storage, which keeps its station
collection in one row. A ``{geometries: ..., data: ...}`` records mapping also
preserves its supplied rows. Tapping any part selects the entire station. Each
group of sensors and each pair of islands also shares a feature row.

.. bokeh-plot:: __REPO__/examples/topics/geo/mixed_geometry.py
    :source-position: above

Filtering geometry families
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Use ``geometry_types`` to enable the ``"point"``, ``"line"`` and ``"polygon"``
families. Each includes its single and multipart forms. The
:class:`~bokeh.core.enums.GeometryFamily` enumeration exposes these names::

    from bokeh.core.enums import GeometryFamily

    renderer = p.geometry(source=source,
                          geometry_types=[GeometryFamily.point, GeometryFamily.polygon])

String values such as ``geometry_types=["point", "polygon"]`` are also accepted.

This hides all lines, including line members of mixed collections. Hidden
members do not contribute to bounds, hover, or selection tests. Other members
retain their original feature row and selection index. An empty list hides
all geometry. Change ``renderer.glyph.geometry_types`` to update the filter.
Use ``IndexedSubset`` to filter feature rows independently.

.. _ug_basic_areas_geometry_lines:

Marking and labeling lines
~~~~~~~~~~~~~~~~~~~~~~~~~~

The renderer returned by ``figure.geometry()`` supports arrowheads, path
markings, text labels and axis labels on lines.

.. code-block:: python

    from bokeh.geometry import multi_line_string

    route = multi_line_string([[[1, 1], [3, 2]], [[5, 2], [7, 3]]])
    routes = p.geometry([route], line_width=3)
    routes.add_arrowheads(at="end")
    routes.add_axis_labels(at="end", side="right")

Each feature gets one set of placements. A ``MultiLineString`` gets one
arrowhead at the end of its last path. Fractions measure the combined
length of the lines on screen, excluding gaps. In a mixed collection,
only line members contribute. Points, polygon rings and features without
line segments receive no markings or labels.

Strips
~~~~~~

To draw multiple horizontal or vertical strips (bars of infinite width or
height respectively), use the |hstrip| or |vstrip| glyph methods. These methods
accept either ``y0`` and ``y1`` or ``x0`` and ``x1`` coordinate components
respectively. Note that these glyphs can only compute bounds in one axis, thus
may require explicit range specification in the orthogonal axis, e.g. if used
alone.

.. bokeh-plot:: __REPO__/examples/basic/areas/strips.py
    :source-position: above

Ellipses
--------

The |ellipse| glyph method accepts the same properties as |rect|, but renders
ellipse shapes.

.. bokeh-plot:: __REPO__/examples/basic/areas/ellipses.py
    :source-position: above

.. |block|             replace:: :func:`~bokeh.plotting.figure.block`
.. |ellipse|           replace:: :func:`~bokeh.plotting.figure.ellipse`
.. |harea|             replace:: :func:`~bokeh.plotting.figure.harea`
.. |harea_stack|       replace:: :func:`~bokeh.plotting.figure.harea_stack`
.. |hbar|              replace:: :func:`~bokeh.plotting.figure.hbar`
.. |hstrip|            replace:: :func:`~bokeh.plotting.figure.hstrip`
.. |line|              replace:: :func:`~bokeh.plotting.figure.line`
.. |multi_line|        replace:: :func:`~bokeh.plotting.figure.multi_line`
.. |multi_polygons|    replace:: :func:`~bokeh.plotting.figure.multi_polygons`
.. |patch|             replace:: :func:`~bokeh.plotting.figure.patch`
.. |patches|           replace:: :func:`~bokeh.plotting.figure.patches`
.. |geometry|          replace:: :func:`~bokeh.plotting.figure.geometry`
.. |quad|              replace:: :func:`~bokeh.plotting.figure.quad`
.. |rect|              replace:: :func:`~bokeh.plotting.figure.rect`
.. |varea|             replace:: :func:`~bokeh.plotting.figure.varea`
.. |varea_stack|       replace:: :func:`~bokeh.plotting.figure.varea_stack`
.. |vbar|              replace:: :func:`~bokeh.plotting.figure.vbar`
.. |vstrip|            replace:: :func:`~bokeh.plotting.figure.vstrip`

.. _ug_basic_areas_meshes:

Meshes with shared vertices
---------------------------

Use :class:`~bokeh.models.MeshDataSource` when adjacent cells share vertices.
The source stores coordinates once in ``vertices`` and connectivity with
per-cell attributes in ``cells``. Use :meth:`~bokeh.plotting.figure.geometry`
to render the source's virtual ``geometry`` field as cell polygons. Standalone HTML and server documents
serialize the shared coordinates and connectivity without expanding them into
repeated polygon coordinates.

.. bokeh-plot:: __REPO__/examples/topics/mesh/mesh.py
    :source-position: above

The mesh reserves ``geometry``, ``xs``, ``ys`` and ``zs`` for virtual fields.
The virtual ``zs`` field is available when the vertex source has a z column.
Read cell columns with reserved names through ``mesh.cells``.

Supply vertices as pairs or triples of numbers. For array inputs,
``x_field``, ``y_field``, and ``z_field`` name the generated columns and must
be distinct. For mappings and dataframes, they identify existing columns.

Cells can be triangles, quadrilaterals, or a mixture of polygon sizes. For
positional connectivity, use integer indices in Python, including an integer
dtype for NumPy arrays. BokehJS accepts integer-valued numbers.
A flat sequence defines one cell. Mapping inputs retain per-cell
fields for colors, hover, and filters. Selections refer to cell rows and share
the ``cells`` source's selection by default. Render nodes separately with
``p.scatter("x", "y", source=mesh.vertices)``.

To reference stable node IDs instead of row positions, set
``vertex_id_field``. IDs may be strings or JavaScript-safe integers. The raw
connectivity stays unchanged when vertex rows are reordered. Dataframes
supported by ``ColumnDataSource`` can be passed directly to either child.
Use ``connectivity_field`` to name the cell column containing vertex references.
Streaming vertices with ``rollover`` shifts row positions as old rows drop
out. Use stable IDs to keep cells attached to the same surviving vertices.

.. bokeh-plot:: __REPO__/examples/topics/mesh/dataframe_mesh.py
    :source-position: above

Patch, stream, or replace data on the child sources to update a mesh. For
example, ``mesh.vertices.patch({"x": [(4, 1.25)]})`` moves one shared vertex
and repaints every dependent cell on Canvas, WebGL, and SVG. The server sends
child-source changes in separate patches, including held updates. With the
default ``"error"`` policy, invalid intermediate references fail a render pass.
For coordinated ID changes, add new vertices first, update cell references,
then remove old vertices. See ``examples/server/app/mesh_updates.py``.

The ordinary field and expression API also works. For example, use
``gather(mesh.vertices, "temperature", indices="vertices")`` to access nodal
values from cell connectivity. The mesh resolves IDs only when the gather
target is its own vertex source.

For independently arriving updates, set ``invalid_references="omit"`` on the
mesh to leave cells with unresolved IDs or out-of-bounds positional references
empty. If vertex columns temporarily differ in length, only rows present in
all columns are available, even when connectivity uses IDs.
Cell row indices, attributes, selection and raw connectivity remain
intact. Cells render again when their references become valid. The default
``"error"`` policy reports invalid references. Duplicate IDs and malformed
reference types are errors under either policy.

The finite-element example at ``examples/topics/mesh/finite_element_mesh.py``
colors a plate around a cutout using per-cell stress values.
