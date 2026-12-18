Update gridplot toolbar options
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Remove unsupported keys from ``gridplot(toolbar_options=...)``.
Unknown keys now raise ``ValueError`` instead of being ignored. Supported
keys are ``logo``, ``autohide``, ``active_*``, ``group``, and ``group_types``.

For static type checking, pass a dictionary literal rather than a
``dict()`` call:

Before:

.. code-block:: python

    layout = gridplot(children, toolbar_options=dict(logo="grey"))

After:

.. code-block:: python

    layout = gridplot(children, toolbar_options={"logo": "grey"})

Check explicitly supplied values if you relied on toolbar settings inherited
from child plots. Explicit ``toolbar_options`` take precedence.
