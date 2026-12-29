Store application data with Model.user_data
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Remove assignments of application-defined attributes to BokehJS models.
They now raise ``TypeError``. Store that state in a ``DataModel`` attached
to ``user_data`` instead.

For example, replace a callback counter stored as ``cb_obj._count``:

.. code-block:: javascript

    cb_obj._count = (cb_obj._count ?? 0) + 1

Define the state in Python before installing the callback:

.. code-block:: python

    from bokeh.core.properties import Int
    from bokeh.model import DataModel

    class Counter(DataModel):
        count = Int(default=0)

    widget.user_data = Counter()

Then update the declared property in the callback:

.. code-block:: javascript

    cb_obj.user_data.count += 1

If the error instead comes from a misspelled property, correct the name,
for example ``div.text`` rather than ``div.txt``.

In BokehJS tests, install spies and stubs on the model's prototype rather
than on a model instance, and restore them after the test.
