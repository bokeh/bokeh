Changes
~~~~~~~

References: `#13041 <https://github.com/bokeh/bokeh/pull/13041>`__,
`#13044 <https://github.com/bokeh/bokeh/pull/13044>`__

- Removed support for ``BaseResources``, ``JSResources`` and ``CSSResources`` from resources, embedding and bundling APIs. Bokeh did not include separate CSS resources since version 2.0. If you still rely on embedding with separate JS and CSS resources, consider including CSS via custom extensions' ``__css__`` property or custom templates.

- ``TickLabelOrientation`` enum was renamed to ``LabelOrientation``.

Supply code when creating CustomJS callbacks
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#12812 <https://github.com/bokeh/bokeh/pull/12812>`__

``CustomJS.code`` is now required. If code previously created an empty callback
and attached it to a document, supply its JavaScript before serialization.
Use ``CustomJS(code="")`` if an intentionally empty callback is needed.

Await CustomJS execution in custom BokehJS code
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#12812 <https://github.com/bokeh/bokeh/pull/12812>`__

``CustomJS.execute()`` now returns a promise. Custom BokehJS extensions that call
it directly must await it before using its result or performing work that depends
on the callback having completed. Make the calling function asynchronous as
needed. Callbacks registered through ``js_on_change()`` or ``js_on_event()`` do
not need to be rewritten just because execution is now asynchronous.

Before:

.. code-block:: typescript

    const result = callback.execute(model)
    consume(result)

After:

.. code-block:: typescript

    const result = await callback.execute(model)
    consume(result)

The compiled callback is also cached. To change its code or arguments, assign
the ``code`` or ``args`` property so Bokeh invalidates that cache. Replace the
``args`` mapping rather than mutating it in place when changing its entries.
