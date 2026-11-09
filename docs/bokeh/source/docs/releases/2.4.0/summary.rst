Bokeh Version ``2.4.0`` (September 2021) is a new minor-release level that
brings many updates.

First support for LaTeX- and MathML-based Mathtext (axis labels, tick labels,
and Divs) over the course of several PRs (:bokeh-pull:`11466`,
:bokeh-pull:`11525`, :bokeh-pull:`11584`,  :bokeh-pull:`11585`). Look for
upcoming releases to extend support to titles, legends, and labels.

Other work in this cycle includes:

* Docs fixes and improvements
    - Contributor's guide refreshed (:bokeh-pull:`11513`)
    - ``pre-commit`` hooks added (:bokeh-pull:`11442`)
    - Reference guide improvements  (:bokeh-pull:`11163`, :bokeh-pull:`11445`, :bokeh-pull:`11563`)
    - Sampledata and gallery example data added (:bokeh-pull:`11130`, :bokeh-pull:`11540`)

* WebGL fixes and improvements
    - WebGL backend rewritten using ReGL (:bokeh-pull:`10861`)
    - Dashed line styles fixed (:bokeh-pull:`10861`)
    - Hatch patterns supported (:bokeh-pull:`11159`)
    - Markers and rects reuse buffers efficiently (:bokeh-pull:`11343`)
    - Implemented all marker types (:bokeh-pull:`11098`)

* SVG fixes and improvements
    - Fix line dash offset and hatch patterns (:bokeh-pull:`11059`)
    - Missing ellipse glyph added (:bokeh-issue:`11404`)
    - Clipping area problem fixed (:bokeh-pull:`11552`)

* Misc fixes and improvements
    - Labels can now be multi-line (:bokeh-pull:`11578`)
    - Individual legend items and table columns can be hidden (:bokeh-pull:`11412`, :bokeh-pull:`11501`)
    - Tab panels can be set to disabled (:bokeh-pull:`11530`)
    - Toolbar buttons respect tab ordering (:bokeh-pull:`11528`)
    - Radio button groups support vertical orientation (:bokeh-pull:`11390`)
    - New consolidated RangesUpdate event (:bokeh-pull:`11125`)
    - Output from json_items includes Bokeh version (:bokeh-pull:`11340`)
