Update contour sources and custom contour renderers
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

If code accesses contour source columns directly, replace ``xs`` and ``ys``
with the ``geometry`` column. Contour lines and fills now use paired-coordinate
geometries rather than separate x and y arrays.

Before:

.. code-block:: python

    xs = contours.line_renderer.data_source.data["xs"]
    ys = contours.line_renderer.data_source.data["ys"]

After:

.. code-block:: python

    geometries = contours.line_renderer.data_source.data["geometry"]

Adapt code that consumes those values to the geometry representation.
Prefer ``ContourRenderer.set_data()`` when updating computed contour data.
Custom contour renderers passed to ``set_data()`` or used for contour labels
must use ``Geometry`` glyphs bound to the ``geometry`` field. Line glyphs use
``Geometry(geometry_types=["line"])``. Use ``ContourRenderer.add_labels()``
for automatic contour labels and inline gaps.

When adopting ``figure.geometry()``, pass a geometry field on an indexed
source or literal paired-coordinate geometries. Keep existing ``Patch``,
``Patches``, or ``MultiPolygons`` calls when their data format and selection
behavior are required. Geometry box and lasso selection checks all finite
vertices, including interior rings and disconnected parts. Greedy selection
requires any vertex inside the region, while non-greedy selection requires
every vertex inside. ``MultiPolygons`` selection checks exterior rings.
