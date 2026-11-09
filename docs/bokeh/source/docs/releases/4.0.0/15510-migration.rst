Replace Arrow annotations and update path decorations
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Replace ``plot.add_layout(Arrow(x_start=..., y_start=..., x_end=..., y_end=...))``
with ``renderer = plot.arrow(x_start=..., y_start=..., x_end=..., y_end=...)``.
Set shaft properties on ``renderer.glyph`` and head properties on the
renderer's decorations. ``OpenHead``, ``NormalHead``, ``VeeHead``,
and ``TeeHead`` remain available. Endpoints use data coordinates, and
head sizes and decoration insets use screen pixels.

Replace ``renderer.add_decoration(...)`` with
``renderer.add_path_decoration(head, node="end")``. Pass the marking
first and the node by keyword. In BokehJS, use
``renderer.add_path_decoration(head, {node: "end"})``.

Use the concrete ``PathDecoration`` and ``PathMarkings`` models in
place of direct uses of the now-abstract ``Decoration``. For repeated
markings, ``renderer.add_path_markings()`` accepts a shared list of
fractional positions or a field containing one list per path.

See the `arrow examples </en/latest/docs/user_guide/basic/annotations.html#arrows>`__.
