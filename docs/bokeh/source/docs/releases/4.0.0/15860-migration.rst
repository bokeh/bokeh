Update document and model change observers
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Remove ``setter=`` from calls to public document, model, source, and
protocol patch methods. Use registered callbacks to observe changes rather
than overriding mutation methods.

For example, replace a ``Model.trigger()`` override used to watch a property
with a callback:

.. code-block:: python

    def value_changed(attr, old, new):
        update_application(new)

    model.on_change("value", value_changed)

Incoming patches no longer call overrides of ``Document.apply_json_patch()``,
``add_root()``, ``remove_root()``, ``set_title()``, ``HasProps.set_from_json()``,
or source ``stream()``, ``patch()``, and ``replace()`` methods. Move observers
out of those overrides as well.

For integrations that apply protocol patches and suppress echoes, pass a
``Setter()`` instance to ``Document._apply_json_patch()`` and compare each
resulting event's ``setter`` with that same instance. This is an internal
integration API, not a replacement argument for public mutation methods.
