Dependencies
~~~~~~~~~~~~

Bokeh now requires Python 3.7 or higher.

Bokeh no longer requires the package ``python-dateutil``.

Bokeh can optionally use the package ``xyzservices`` for managing tile
source metadata.

Deprecations
~~~~~~~~~~~~

- ``ScreenDistanceSpec`` and ``DataDistanceSpec`` are deprecated, and now return
  a ``SizeSpec``. Custom extensions using these should use ``SizeSpec`` instead.

- ``PropertyUnitsSpec`` is deprecated. Use ``UnitsSpec`` instead (this is unlikely
  to impact any typical usage).

- ``Document.delete_modules`` was deprecated and will be removed in the future.
  Use ``Document.models.destroy`` instead.

- Raw string paths in ``Image`` property

  Use ``pathlib.Path`` instead.

- ``gridplot(plot_width, plot_height)`` were deprecated

  Use ``width`` or ``height`` respectively instead.

- ``static init_ModelName(): void {}`` was deprecated

  Use new TypeScript 4.4 static blocks ``static {}`` instead. Support for static
  ``init_`` methods will be removed in bokeh 3.0. This change only affects model
  providing extensions.

Removals
~~~~~~~~

- Wikimedia Tile Provider

  Wikimedia has restricted their tile service to only function with Wikimedia
  domains, and no longer be publicly usable. Accordingly, the WIKIMEDIA tile
  provider has been removed. Use any of the other tile providers instead.

Python changes
~~~~~~~~~~~~~~

- ``curstate().file`` is now a dataclass

  Previously it was a ``dict``-based ad-hoc data structure. Replace key indexing
  with attribute access.

- Units Properties

  Units properties must now be configured with an ``units_enum`` that is an
  ``enumeration`` instead of a ``units_type`` that is an ``Enum`` property:

  .. code:: python

     units_enum=SpatialUnits # use this
     units_type=Enum(SpatialUnits) # NOT this

  This is only of potential interest to custom extensions.

- ``bokeh.core.query`` functions no longer accept callables and/or context in
  queries. This feature added unnecessary complication and was not used inside
  the Bokeh codebase (or ever demonstrated in docs or examples).
