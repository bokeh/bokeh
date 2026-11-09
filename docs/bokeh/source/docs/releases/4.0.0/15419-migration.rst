Update Jupyter notebook display and applications
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Display models with ``show(model)`` in a supported kernel. Remove calls
to ``output_notebook()`` and ``push_notebook()``. Updates are sent
automatically while the display is connected. The connected handle
returned by ``show(model)`` replaces ``CommsHandle``.

Use ``save()`` for explicit file output in place of the ``browser`` and
``new`` arguments to ``show()``. Drop ``notebook_handle``. To run a
notebook application, replace ``show(application)`` or
``show(modify_document)`` with ``app = serve(application)`` or
``app = serve(modify_document)``. Pass ``notebook_url`` and other proxy
options to ``serve()``. Call ``app.stop()`` when finished.

Custom notebook integrations should migrate off ``bokeh.io.output``,
``load_notebook()``, ``show_app()``, ``destroy_server()``,
``get_comms()``, and notebook hook registration. The legacy templates
``AUTOLOAD_NB_JS``, ``DOC_NB_JS``, ``NOTEBOOK_LOAD``, and ``ROOT_DIV``
and the BokehJS notebook APIs ``embed_items_notebook`` and ``kernels``
were removed. Use the built-in integration for Jupyter. You can uninstall
``jupyter_bokeh`` once any environments that still use it have been upgraded.

See the `Jupyter guide </en/latest/docs/user_guide/output/jupyter.html>`__
for application and proxy examples.
