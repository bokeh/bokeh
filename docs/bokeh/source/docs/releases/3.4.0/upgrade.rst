Use scatter for circles sized in screen units
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#13283 <https://github.com/bokeh/bokeh/pull/13283>`__

Replace ``figure.circle(size=...)`` with ``figure.scatter(marker="circle", size=...)``.
The ``size`` argument measures marker diameter in screen units. Continue using
``figure.circle(radius=...)`` for circles specified by radius.

Before:

.. code-block:: python

    p.circle(x, y, size=10, color="navy")

After:

.. code-block:: python

    p.scatter(x, y, marker="circle", size=10, color="navy")

Replace InspectTool.toggleable with visible
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#13593 <https://github.com/bokeh/bokeh/pull/13593>`__

Replace ``toggleable`` with ``visible`` when configuring inspector tools such as
``HoverTool``. This controls whether the tool's button appears in the toolbar.
It does not disable the tool itself. The old property is a deprecated alias.

Before:

.. code-block:: python

    hover = HoverTool(toggleable=False)

After:

.. code-block:: python

    hover = HoverTool(visible=False)

Rename ColorMap to PaletteSelect
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#13537 <https://github.com/bokeh/bokeh/pull/13537>`__

Update imports and construction of the palette selector widget from ``ColorMap``
to ``PaletteSelect``. Update corresponding BokehJS model references in custom code.

Before:

.. code-block:: python

    from bokeh.models import ColorMap

    selector = ColorMap(value="Viridis", items=[("Viridis", ["#440154", "#fde725"])])

After:

.. code-block:: python

    from bokeh.models import PaletteSelect

    selector = PaletteSelect(value="Viridis", items=[("Viridis", ["#440154", "#fde725"])])
