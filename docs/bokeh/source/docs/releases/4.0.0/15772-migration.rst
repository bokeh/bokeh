Derive BokehJS kind types with Infer
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Replace access to a kind's removed ``__type__`` field with ``Infer``:

Before:

.. code-block:: typescript

    type Position = typeof Position["__type__"]

After:

.. code-block:: typescript

    import type {Infer} from "core/kinds"

    type Position = Infer<typeof Position>
