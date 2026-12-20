Replace non-finite values in finite model settings
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Check model settings for ``NaN``, positive infinity, and negative infinity.
Settings that now use ``Num`` reject these values in Python and BokehJS.
Supply a finite real value, or use the property's documented unset or
unbounded value if it supports one. Do not replace legitimate missing-data
values in source columns.

When defining custom properties, use ``Num`` for settings that must be
finite and retain ``Float`` where non-finite values are intentional:

.. code-block:: python

    from bokeh.core.properties import Num
    from bokeh.model import DataModel

    class Settings(DataModel):
        threshold = Num(default=0)

``Float`` still accepts ``NaN`` and infinities for data specs, coordinate and
range sentinels, and unbounded limits. Narrow the validation change to the
settings whose property type changed.
