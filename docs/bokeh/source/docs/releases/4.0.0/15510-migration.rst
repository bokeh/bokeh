Replace Arrow annotations and update path decorations
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Replace ``plot.add_layout(Arrow(x_start=..., y_start=..., x_end=..., y_end=...))``
with ``renderer = plot.arrow(x_start=..., y_start=..., x_end=..., y_end=...)``.
Set shaft properties on ``renderer.glyph`` and head properties on the
renderer's decorations. ``OpenHead``, ``NormalHead``, ``VeeHead``,
and ``TeeHead`` remain available. Endpoints use data coordinates, and
head sizes and decoration insets use screen pixels.

Replace ``renderer.add_decoration(...)`` with
``renderer.add_path_marking(head, at="end")``. In BokehJS, pass
``{at: "end"}`` as the second argument. Use a fraction, a list of
fractions, or a source column of fraction lists for fractional positions.
Only the named start and end positions accept an ``inset``.

Use ``renderer.add_arrowheads()`` for arrowheads and ``PathPlacement`` when
configuring a marking model directly.

See the `arrow examples </en/latest/docs/user_guide/basic/annotations.html#arrows>`__.
