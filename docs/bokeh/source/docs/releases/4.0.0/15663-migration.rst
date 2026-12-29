Update custom color mappers and palette access
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

If your custom Python mapper inherits directly from ``ColorMapper`` and
uses ``palette`` or ``nan_color``, add ``PaletteMixin`` to its bases or
define those properties yourself. Existing subclasses of
``CategoricalColorMapper``, ``ContinuousColorMapper``, and
``WeightedStackColorMapper`` already inherit them.

Before:

.. code-block:: python

    class CustomMapper(ColorMapper):
        ...

After:

.. code-block:: python

    from bokeh.models.mappers import ColorMapper, PaletteMixin

    class CustomMapper(ColorMapper, PaletteMixin):
        ...

Update custom BokehJS mappers to implement ``_palette()`` and ``_colors()``
and provide a ``display_mapper`` getter, usually returning ``this``.

When accessing a palette through a general ``ColorMapper`` reference,
go through its display mapper:

Before:

.. code-block:: typescript

    const palette = color_bar.color_mapper.palette

After:

.. code-block:: typescript

    const palette = color_bar.color_mapper.display_mapper.palette
