Replace value_throttled callbacks
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

For sliders and spinners, listen to ``value`` with a committed delivery
policy in place of listening to ``value_throttled``.

.. code-block:: python

    from bokeh.model import Committed

    widget.on_change("value", callback, policy=Committed())

Use the same ``policy=Committed()`` argument with ``js_on_change()``
for JavaScript callbacks.
