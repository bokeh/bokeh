Choose singular or plural plot accessors
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Use plural plot accessors for broadcasting and collection operations.
Singular accessors now return only the first match.

Before:

.. code-block:: python

    plot.axis.visible = False
    axis = plot.xaxis[0]

After:

.. code-block:: python

    plot.axes.visible = False
    axis = plot.xaxis

Apply the same change to ``xaxes``, ``yaxes``, ``grids``, ``xgrids``,
``ygrids``, ``legends``, and ``hovers`` in Python and BokehJS.
Use ``list(plot.xaxes)`` in Python or ``[...figure.xaxes]`` in BokehJS when
an ordinary list or array is required.

If a match is optional, use ``plot.xaxes.first`` and handle its absent value.
Accessing ``plot.xaxis`` without a match raises ``LookupError`` in Python
or throws an ``Error`` in BokehJS.
