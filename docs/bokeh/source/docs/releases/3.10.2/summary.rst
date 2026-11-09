Bokeh version ``3.10.2`` is a patch release that fixes bugs and regressions.

* Correct layout of deeply nested rows, columns, grids, and tabs
  (:bokeh-pull:`15498`) and avoid errors when CSS grid child views lag model
  updates (:bokeh-pull:`15536`).
* Correct bitset counts (:bokeh-pull:`15501`) and improve spatial indexing
  performance with radix sorting (:bokeh-pull:`15518`).
* Improve pan and zoom performance after selections (:bokeh-pull:`15541`),
  avoid redundant legend layout (:bokeh-pull:`15549`), and avoid unnecessary
  glyph updates when clamping coordinates to the viewport (:bokeh-pull:`15534`).
* Improve local testing on Windows (:bokeh-pull:`15509`, :bokeh-pull:`15574`)
  and avoid Node.js subprocess deprecation warnings (:bokeh-pull:`15557`).
* Improve documentation homepage metadata and release canonical URLs
  (:bokeh-pull:`15582`, :bokeh-pull:`15584`).
* Support pandas 3.1 without deprecated in-place DataFrame operations in
  ``ColumnDataSource`` and the Gapminder and Weather examples
  (:bokeh-pull:`15596`).
* Prevent plot readiness from hanging when paint requests arrive on a busy
  event loop (:bokeh-pull:`15596`).
