Bokeh version ``3.4.0`` (March 2024) is a minor milestone of Bokeh project.

* Added support for ``padding``, ``border_radius``, etc. to ``Label`` and ``Title`` (:bokeh-pull:`12825`)
* Added support for interactivity (rotation) to ``Label`` when ``editable=True`` (:bokeh-pull:`12825`)
* Added support for xor selection mode and selection inversion (only for point selections) to select tools (:bokeh-pull:`13545`)
* Changed the default selection mode of ``TapTool`` to ``"xor"`` to allow deselect with tap gesture (:bokeh-pull:`13545`)
* Many bug fixes to WebGL backend (:bokeh-pull:`13482`, :bokeh-pull:`13649`, :bokeh-pull:`13651`, :bokeh-pull:`13684`)
* Many bug fixes to SVG backend (:bokeh-pull:`13363`, :bokeh-pull:`13640`)
