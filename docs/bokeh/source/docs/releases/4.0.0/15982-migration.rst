Update point-hit dilation settings
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Treat ``hit_dilation`` on markers and circles as a screen-pixel radius added
around the glyph. Remove values chosen as radius multipliers. For example,
for a marker with a 5-pixel radius, a previous multiplier of 2 corresponds
to 5 extra pixels:

Before:

.. code-block:: python

    renderer = plot.scatter(x, y, size=10, hit_dilation=2)

After:

.. code-block:: python

    renderer = plot.scatter(x, y, size=10, hit_dilation=5)

For vectorized or changing marker sizes, choose a fixed pixel tolerance
appropriate to your interaction instead of assuming a constant multiplier.
The default for markers and circles is now zero.

Check hover and tap targets on stroked glyphs. Supported strokes now extend
point hits by three screen pixels by default, replacing the previous minimum
radius of two pixels for thin strokes. Set ``hit_dilation=0`` to limit point
hits to the stroke. Rendering, box selection, and lasso selection are unchanged.
