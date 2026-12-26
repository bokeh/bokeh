.. _ug_server_cli:

Command line options
====================

Use ``bokeh serve`` to run one or more apps on the same server. For example,
to serve ``sales.py`` and ``inventory.py`` on port 5100 instead of the default
port 5006, run the following command.

.. code-block:: sh

    bokeh serve --port 5100 sales.py inventory.py

The server uses the script names as paths, so the apps are available at
``/sales`` and ``/inventory``. Add ``--show`` to open both apps in your browser
when the server starts.

Reload an app during development
--------------------------------

Use ``--dev`` to restart the server when you edit your script. This option
works with a single app. Put the script name before ``--dev`` because Bokeh
treats the names that follow it as additional files to watch. The following
command watches both the script and its data file.

.. code-block:: sh

    python -m bokeh serve sales.py --dev sales.csv

On Windows, use ``python -m bokeh`` as shown above so that the server can
restart.

Pass arguments to an app
------------------------

Put ``--args`` after all server options and app names. Bokeh passes everything
after ``--args`` to the app, even if it looks like a server option.

.. code-block:: sh

    bokeh serve --port 5100 sales.py --args sales.csv --region west

Here the server listens on port 5100 and ``sys.argv[1:]`` in ``sales.py``
is ``['sales.csv', '--region', 'west']``.

Run ``bokeh serve --help`` to list all options for your installed version, or
see the :ref:`bokeh serve reference <bokeh.command.subcommands.serve>` for
more examples.
