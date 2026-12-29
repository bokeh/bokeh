Choose tick-label correction behavior
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

If rotated tick labels shift after upgrading, set
``axis_label_correction_policy="always"`` on the affected axes to retain
Bokeh 3's correction behavior:

.. code-block:: python

    plot.xaxis.axis_label_correction_policy = "always"

Leave the default ``"auto"`` to apply correction only to horizontal or
vertical labels, including numeric orientations that are multiples of pi/2.
