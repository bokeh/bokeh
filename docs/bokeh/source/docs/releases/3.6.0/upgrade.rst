Replace TypedGlyphRenderer with GlyphRenderer
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#13977 <https://github.com/bokeh/bokeh/pull/13977>`__

Custom BokehJS extensions must replace the removed ``TypedGlyphRenderer`` type
from ``api/glyph_api`` with the generic ``GlyphRenderer`` model type from
``models/renderers/glyph_renderer``.

Before:

.. code-block:: typescript

    import type {TypedGlyphRenderer} from "@bokehjs/api/glyph_api"

    type Renderer = TypedGlyphRenderer<MyGlyph>

After:

.. code-block:: typescript

    import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"

    type Renderer = GlyphRenderer<MyGlyph>

When extending the renderer's property definitions, supply a glyph type to
``GlyphRenderer.Props<MyGlyph>`` and ``GlyphRenderer.Attrs<MyGlyph>`` as well.
Additional type parameters describe hover, nonselection, selection, and muted
glyphs when those differ from the main glyph type.

Narrow GroupFilter.group before using it as a string
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

References: `#14034 <https://github.com/bokeh/bokeh/pull/14034>`__

``GroupFilter.group`` now accepts arbitrary values. In custom TypeScript code,
its type is ``unknown`` rather than ``string``. Check the value with BokehJS's
``isString()`` predicate from ``core/util/types`` before calling string methods,
or use an appropriate check for the value type your extension supports.
Existing filters with string groups continue to work.
