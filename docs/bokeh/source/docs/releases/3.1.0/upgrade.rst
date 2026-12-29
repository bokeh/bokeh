Deprecations
~~~~~~~~~~~~

- ``select_every_mousemove`` was deprecated and renamed to ``continuous``

Changes
~~~~~~~

- Unset properties cannot by serialized anymore. Previously attempting to get a value of an unset property resulted in an exception, however serializing models with such properties didn't fail until at runtime in bokehjs. It's now required to fill-in all property values before serialization. Many APIs still allow to work with unset properties, so you can e.g. clone an incomplete model.
- ``RangeTool`` is not a multi ``GestureTool`` anymore, thus it can't be activated with ``Toolbar.active_multi``. The tool is now active by default.
- ``RangesUpdate`` event now triggers on all linked plots instead of on the one that user interaction resulted in changed ranges.
- Internal compilation target was upgraded to ES2022. This may affect third party extensions and custom builds of bokehjs. If you're using ``noImplicitOverride: true`` in your ``tsconfig.json``, then at minimum you will have to replace ``override`` modifiers with ``declare`` in ``*.ts`` files in type-only contexts.
