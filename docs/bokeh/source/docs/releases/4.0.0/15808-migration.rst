Use XYPlot for Cartesian plots
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Replace direct construction of the now-abstract ``Plot`` with ``XYPlot``.
Code that creates plots with ``figure()`` needs no constructor change.

Before:

.. code-block:: python

    from bokeh.models import Plot

    plot = Plot(x_range=x_range, y_range=y_range)

After:

.. code-block:: python

    from bokeh.models import XYPlot

    plot = XYPlot(x_range=x_range, y_range=y_range)

Update custom Cartesian model subclasses to inherit from ``XYPlot`` in
both Python and BokehJS. Update their views to extend ``XYPlotView`` rather
than ``PlotView``. Access Cartesian ranges, scales, extra ranges, and data
aspect settings through ``XYPlot`` rather than the shared ``Plot`` base.

If supplying a custom ``coordinate_system``, pass a ``CartesianMapping``
at construction. Keep ranges and scales on the plot, not on the mapper.
Continue using renderer ``coordinates`` with ``CoordinateMapping`` for
embedded Cartesian subplots.

If code replaces range objects, account for interaction undo/redo history
being reset. Update the bounds of existing ranges to preserve that history.
