Update BokehJS sorting utilities
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Import ``sort_by`` from ``core/util/array`` instead of
``core/util/arrayable``:

Before:

.. code-block:: typescript

    import {sort_by} from "core/util/arrayable"

After:

.. code-block:: typescript

    import {sort_by} from "core/util/array"

If a caller expects a typed array, convert the result explicitly.
``sort_by()`` now always returns an ordinary array.

For numeric sorting without a comparator, replace JavaScript's default
lexicographic sort with BokehJS's numeric sort:

Before:

.. code-block:: typescript

    values.sort()  // Orders numbers as strings

After:

.. code-block:: typescript

    import {sort} from "core/util/array"

    sort(values)

``sort()`` mutates the array and returns nothing. Use ``sorted(values)``
when the caller needs a sorted copy instead.
