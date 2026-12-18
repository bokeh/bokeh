Use all_palettes for 256-color variants
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Replace 256-color lookups in ``small_palettes`` with ``all_palettes``.
This affects palette groups such as ``Blues``, ``Greens``, ``Oranges``,
``Purples``, and ``Reds``.

Before:

.. code-block:: python

    from bokeh.palettes import small_palettes

    palette = small_palettes["Blues"][256]

After:

.. code-block:: python

    from bokeh.palettes import all_palettes

    palette = all_palettes["Blues"][256]

Keep ``small_palettes`` when intentionally listing only smaller palettes.
