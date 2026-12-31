.. _first_steps_7:

First steps 7: Displaying and exporting
=======================================

In the :ref:`previous first steps guides <first_steps_6>`, you created,
customized, and combined visualizations.

In this section, you will use various methods to display and export your
visualizations.

.. _first_steps_7_html_file:

Creating a standalone HTML file
-------------------------------

Outside a notebook, |show| writes an HTML file and opens it in your web
browser. By default, a script called ``plot.py`` creates ``plot.html``
beside the script. If Bokeh cannot determine the script name or write to
that directory, it uses a temporary file.

Pass ``filename`` and ``title`` to choose the file name and browser tab
title for one call:

.. code-block:: python

    show(p, filename="readings.html", title="Daily readings")

To write the file without opening a browser, use |save|. Here,
``resources="inline"`` includes BokehJS in the file so the plot works
offline.

.. literalinclude:: examples/first_steps_7_export_html.py
   :language: python
   :emphasize-lines: 1,14

By default, HTML pages load BokehJS from Bokeh's servers. Use |output_file|
to set defaults for subsequent calls to |show| and |save|. Options passed
directly to either function apply only to that call.

.. seealso::
    For more information on embedding Bokeh visualizations online, see
    :ref:`ug_output_embed` in the user guide.

.. _first_steps_7_jupyter_notebook:

Displaying in a Jupyter notebook
--------------------------------

If you use Jupyter notebooks, call Bokeh's |output_notebook| function in your
code. Then, use the |show| function to display your visualization right inside
your notebook:

.. image:: /_images/notebook_inline.png
    :scale: 50 %
    :align: center
    :alt: Screenshot of a Bokeh plot in a Jupyter notebook

.. seealso::
    For more information on using Jupyter notebooks, see
    :ref:`ug_output_jupyter` in the user guide.

    If you don't want to start from scratch check out our `tutorial notebooks repository <https://github.com/bokeh/tutorial>`_
    hosted on GitHub.

.. _first_steps_7_export_png_svg:

Exporting PNG files
-------------------

To export PNG or SVG files, you need to install a headless browser backend.
Bokeh supports two options: **Playwright** and **Selenium**.
Bokeh uses one of these backends to run in a browser without a graphical user
interface and render the PNG or SVG files.

To get started with
`Playwright <https://github.com/microsoft/playwright-python>`_:

.. code-block:: sh

    pip install playwright
    playwright install chromium

Alternatively, you can use `Selenium <https://github.com/SeleniumHQ/selenium>`_. Selenium
needs to be able to access either a Firefox browser (through the geckodriver
package) or a Chrome/Chromium browser (through the chromedriver package), thus
you need to install the appropriate packages for your choice of browser:

.. code-block:: sh

    conda install selenium geckodriver firefox -c conda-forge

See :ref:`ug_output_export_dependencies` for more options to install the
required packages, and :ref:`ug_output_export_backend` for details on choosing
a backend.

Once the requirements are installed, you can use the
:func:`~bokeh.io.export_png` function to export your plot into a PNG file:

.. literalinclude:: examples/first_steps_7_export_png.py
   :language: python
   :emphasize-lines: 1,15

.. seealso::
    For information on how to export PNG and SVG files, see
    :ref:`ug_output_export` in the user guide.
