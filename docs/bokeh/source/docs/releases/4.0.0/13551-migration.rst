Update slider styles and custom controls
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

To style a slider's track, replace ``bar_color`` with a stylesheet. The
slider no longer exposes ``direction`` and no longer uses noUiSlider.
Replace selectors for
``.noUi-*`` with selectors for the relevant Bokeh elements, such as
``.bk-track``, ``.bk-span``, ``.bk-handle``, and ``.bk-tooltip``.

.. code-block:: python

    from bokeh.models import InlineStyleSheet, Slider

    slider = Slider(
        start=0, end=10, value=5,
        stylesheets=[InlineStyleSheet(css=".bk-span { background-color: red; }")],
    )

Set an explicit width if your layout relied on the old ``width=300``
default, or adjust ``--default-size`` in CSS.

In BokehJS, ``OrientedControl`` now extends ``Widget``. In custom
extensions, use ``Widget`` in place of the removed ``Control``. If you call ``BBox.relativize()``, pass an ``{x, y}`` object
and read the returned coordinates from its ``x`` and ``y`` properties.
