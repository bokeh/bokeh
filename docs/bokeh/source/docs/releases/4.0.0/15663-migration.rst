Update custom color mappers and palette access
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

``palette`` and ``nan_color`` moved from ``ColorMapper`` to
``PaletteMixin``. ``CategoricalColorMapper``,
``ContinuousColorMapper``, and ``WeightedStackColorMapper`` already
include the mixin.

If you subclass ``ColorMapper`` directly, include ``PaletteMixin`` in
Python or define the properties yourself. In BokehJS, implement
``_palette()`` and ``_colors()`` and provide a ``display_mapper``
getter, usually returning ``this``.

If BokehJS code accesses the palette through a plain ``ColorMapper``,
use ``display_mapper.palette``. For example, replace
``color_bar.color_mapper.palette`` with
``color_bar.color_mapper.display_mapper.palette``.
