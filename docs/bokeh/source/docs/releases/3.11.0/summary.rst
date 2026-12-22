Bokeh 3.11.0 includes plotting improvements and maintenance backports.

* Attach structured metadata to any model with ``user_data``. It accepts a
  ``DataModel`` instance and can be used alongside ``tags`` (:bokeh-pull:`15891`,
  :bokeh-pull:`15911`).
* Place color bar titles on any side, rotate and align the text, and set
  padding for each side. Four padding values specify left, right, top and
  bottom, in that order (:bokeh-pull:`14152`).
* Set ``axis_label_correction_policy="auto"`` to keep diagonal tick labels
  aligned with their ticks near the edge of the canvas. The default
  ``"always"`` preserves the existing placement (:bokeh-pull:`14333`).
* Use ``tools=None`` in ``figure()`` or ``gmap()`` to omit tools and hide
  the toolbar. An explicit toolbar location takes precedence. In BokehJS
  use ``tools: null`` (:bokeh-pull:`15748`).
* Python type checkers accept categorical glyph coordinates, including
  multi-level factors and NumPy string arrays (:bokeh-pull:`15810`).
* In BokehJS, pass property names to ``on_change()`` and
  ``remove_on_change()``. Property objects still work (:bokeh-pull:`15529`).

* Release completed next-tick and timeout callbacks without waiting
  for cyclic garbage collection (:bokeh-pull:`15927`).
* BokehASGI adds version identifiers to BokehJS URLs and handles
  conditional GET and HEAD requests so browsers can reuse cached files
  (:bokeh-pull:`16054`).
* Serve extension assets from symlinked installations (:bokeh-pull:`15614`).
* Send pending document changes before closing a synchronous client session
  (:bokeh-pull:`16026`). Release event subscriptions when models are
  collected (:bokeh-pull:`16056`).

* ``ColumnDataSource.patch()`` accepts NumPy integer indices and checks
  index bounds and replacement counts before modifying columns. Supply one
  value per selected element (:bokeh-pull:`15786`, :bokeh-pull:`15813`,
  :bokeh-pull:`15818`, :bokeh-pull:`15857`).
* Streaming respects rollover for oversized typed arrays (:bokeh-pull:`16044`).
  Nested categorical factors supplied as lists are stored as tuples
  (:bokeh-pull:`15836`).
* Color mappers handle shrinking sources and selections in filtered data
  (:bokeh-pull:`15837`, :bokeh-pull:`16000`).
* Data ranges update after removing renderers, annotations or linked plots
  (:bokeh-pull:`15832`, :bokeh-pull:`15826`). Replacing axis label overrides
  clears stale labels (:bokeh-pull:`15825`).
* RangeTool edges follow the pointer outside plot bounds (:bokeh-pull:`15710`).
  Clicking a checkbox label toggles the checkbox (:bokeh-pull:`16005`).
* Selection handles NaN-separated patches and URL images
  (:bokeh-pull:`15656`, :bokeh-pull:`15852`). Arc bounds include radii in
  data units (:bokeh-pull:`15647`).
* Equal-angle wedges and zero-area WebGL rectangles draw nothing
  (:bokeh-pull:`15713`, :bokeh-pull:`15999`).
* Hexbin handles empty data and ignores non-finite points
  (:bokeh-pull:`16009`, :bokeh-pull:`16028`).
* Grid dimensions must be positive integers (:bokeh-pull:`15601`).
  The settings guide corrects the ``load_config()`` example
  (:bokeh-pull:`15993`).
