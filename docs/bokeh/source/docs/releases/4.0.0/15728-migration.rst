Replace Whisker annotations
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Replace ``plot.add_layout(Whisker(base=..., lower=..., upper=..., source=...))``
with ``plot.whisker(base=..., lower=..., upper=..., source=...)``.
The helper returns a ``Segment`` glyph renderer with selection, inspection,
and legend support. Its endpoints use data coordinates and participate in
automatic ranging. Set ``cap_size`` to control the tee width in screen pixels.
Use ``plot.arrow()`` for custom endpoint heads.

See the `whisker examples </en/latest/docs/user_guide/basic/annotations.html#whiskers>`__.
