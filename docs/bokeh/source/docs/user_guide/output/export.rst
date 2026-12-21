.. _ug_output_export:

PNG and SVG export
==================

.. _ug_output_export_dependencies:

Additional dependencies
-----------------------

Bokeh uses `Playwright`_ to render PNG and SVG exports in a headless browser.

Install the optional export dependencies and Chromium:

.. code-block:: sh

    pip install "bokeh[export]"
    playwright install --only-shell chromium

The browser installation command installs Chromium's headless shell.

.. _ug_output_export_png:

Exporting PNG images
--------------------

Bokeh can generate RGBA-format Portable Network Graphics (PNG) images from
layouts using the |export_png| function. This functionality renders the
layout in memory and then captures a screenshot. The output image will
have the same dimensions as the source layout.

To create a PNG with a transparent background set the
``Plot.background_fill_color`` and ``Plot.border_fill_color`` properties to
``None``.

.. code-block:: python

    plot.background_fill_color = None
    plot.border_fill_color = None

Sizing variability
~~~~~~~~~~~~~~~~~~

Responsive sizing modes may generate layouts of unexpected size and aspect
ratio. For reliable results, use the default ``fixed`` sizing mode.

Example usage
~~~~~~~~~~~~~

Usage is similar to the |save| and |show| functions.

.. code-block:: python

    from bokeh.io import export_png

    export_png(plot, filename="plot.png")

.. image:: /_images/unemployment.png
    :alt: A categorical heatmap of monthly US unemployment data from 1948 to 2016 exported as a PNG. The x-axis is years and the y-axis is month of the year.

Image objects
~~~~~~~~~~~~~

To access an image object through code without saving to a file, use the
lower-level function :func:`~bokeh.io.export.get_screenshot_as_png`.

.. code-block:: python

    from bokeh.io.export import get_screenshot_as_png

    image = get_screenshot_as_png(obj, height=height, width=width, browser=browser)

.. _ug_output_export_svg:

Exporting SVG images
--------------------

An SVG file can be opened in a vector editor or converted to PDF. To export a
plot or a layout as a single SVG file, use |export_svg|. You do not need to
change the plots' rendering backends first.

.. code-block:: python

    from bokeh.io import export_svg
    from bokeh.layouts import row
    from bokeh.plotting import figure

    left = figure(width=250, height=250)
    left.line([1, 2, 3], [1, 4, 2])
    right = figure(width=250, height=250)
    right.line([1, 2, 3], [3, 1, 4])

    export_svg(row(left, right), filename="layout.svg")

The SVG may contain embedded PNGs for WebGL glyphs or for hatch patterns
rendered by the Canvas backend. Use the SVG backend on the individual plots if
you need these elements to stay vector graphics. The SVG backend can be slower
than Canvas for plots with many glyphs or frequent interactions such as panning.

To export each plot in a layout to a separate file, use |export_svgs| and set
``output_backend="svg"`` on each plot you want to include. Plots using other
backends are skipped.

.. code-block:: python

    from bokeh.io import export_svgs

    left.output_backend = "svg"
    right.output_backend = "svg"
    export_svgs(row(left, right), filename="plots.svg")

For a transparent background, set ``Plot.background_fill_color`` and
``Plot.border_fill_color`` to ``None``, as with PNG export.

From the browser, set ``output_backend="svg"`` on the plot and use one of the
following options:

* Use the `SVG-Crowbar`_ bookmarklet that adds a prompt to
  download each plot as an SVG file. This tool is fully
  compatible with Chrome and should work with Firefox in
  most cases.
* Use the ``SaveTool`` from the toolbar but note that the
  exported files will have a blank area where the toolbar
  was.

.. image:: /_images/unemployment.svg
    :alt: A categorical heatmap of monthly US unemployment data from 1948 to 2016 exported as an SVG. The x-axis is years and the y-axis is month of the year.

.. |export|          replace:: :func:`~bokeh.io.export`
.. |export_png|      replace:: :func:`~bokeh.io.export_png`
.. |export_svg|      replace:: :func:`~bokeh.io.export_svg`
.. |export_svgs|     replace:: :func:`~bokeh.io.export_svgs`

.. _Playwright: https://playwright.dev/python/
.. _SVG-Crowbar: http://nytimes.github.io/svg-crowbar/
