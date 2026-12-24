.. _ug_styling_themes:

Themes
======

.. _ug_styling_using_themes:

Using themes
------------

Bokeh's themes are a set of pre-defined design parameters that you can apply to
your plots. Themes can include settings for parameters such as colors, fonts,
or line styles.

.. _ug_styling_using_themes_built_in:

Applying Bokeh's built-in themes
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Bokeh comes with built-in themes to quickly change the appearance of one or
more plots: ``default``, ``minimal``, ``caliber``, ``carbon``, and
``plum``. Each family provides standard and higher-contrast light and dark
appearances. The document selects the scheme and contrast. With the default
``auto`` settings, Bokeh follows the environment. Set
``curdoc().config.color_scheme`` and ``curdoc().config.contrast`` to choose
an appearance explicitly. The older scheme-specific names, including
``night_sky``, remain available as pinned compatibility aliases.

.. container:: theme-examples

    .. image:: /_images/themes_caliber.png
        :scale: 50%
        :alt: Screenshot of the caliber theme for Bokeh

    .. image:: /_images/themes_dark_minimal.png
        :scale: 50%
        :alt: Screenshot of the dark_minimal theme for Bokeh

    .. image:: /_images/themes_light_minimal.png
        :scale: 50%
        :alt: Screenshot of the light_minimal theme for Bokeh

    .. image:: /_images/themes_night_sky.png
        :scale: 50%
        :alt: Screenshot of the Plum family in dark mode

    .. image:: /_images/themes_contrast.png
        :scale: 50%
        :alt: Screenshot of the contrast theme for Bokeh

To use one of the built-in themes, assign the name of the theme you want to use
to the ``theme`` property of your document.

For example:

.. bokeh-plot::
    :source-position: above

    from bokeh.io import curdoc
    from bokeh.plotting import figure, show

    x = [1, 2, 3, 4, 5]
    y = [6, 7, 6, 4, 5]

    curdoc().theme = 'minimal'
    curdoc().config.color_scheme = 'dark'

    p = figure(title='minimal, dark', width=300, height=300)
    p.line(x, y)

    show(p, filename="minimal_dark.html")

For more examples and detailed information, see :class:`bokeh.themes`.

.. _ug_styling_using_themes_custom:

Creating custom themes
~~~~~~~~~~~~~~~~~~~~~~

Themes in Bokeh are defined in YAML or JSON files. To create your own theme
files, follow the format defined in :class:`bokeh.themes.Theme`.
Existing files that use only ``attrs`` and the glyph default sections remain
valid and keep their paint in either scheme. The ``variants`` and ``roles``
sections are optional additions. Appearance layers can change
paint such as colors, alpha and palettes. Fonts and geometry belong in shared
defaults.

Using YAML, for example:

.. code-block:: yaml

    attrs:
        Plot:
            background_fill_color: '#2F2F2F'
            border_fill_color: '#2F2F2F'
            outline_line_color: '#444444'
        Axis:
            axis_line_color: !!null
        Grid:
            grid_line_dash: [6, 4]
            grid_line_alpha: .3
        Title:
            text_color: "white"

To use your custom theme in a Bokeh plot, load your YAML or JSON file into a
:class:`bokeh.themes.Theme` object:

.. code-block:: python

    from bokeh.themes import Theme
    curdoc().theme = Theme(filename="./theme.yml")

Light and dark variants
~~~~~~~~~~~~~~~~~~~~~~~

Put settings that apply in every appearance, such as tick lengths and fonts,
in the top-level ``attrs``. Use ``variants.light`` and ``variants.dark`` for
scheme-specific paint, and ``variants.light-high`` and ``variants.dark-high``
for higher contrast. Set ``extends`` to inherit an existing ``light`` or
``dark`` variant. A higher-contrast variant without ``extends`` starts from
the shared defaults. If the higher-contrast variant is absent, Bokeh uses
the ordinary scheme. Explicitly set model properties take precedence.

.. code-block:: yaml

    attrs:
        Axis:
            major_tick_in: 0
            major_tick_out: 5
    variants:
        light:
            attrs:
                Plot:
                    background_fill_color: "#ffffff"
                    border_fill_color: "#ffffff"
        dark:
            attrs:
                Plot:
                    background_fill_color: "#20262b"
                    border_fill_color: "#15191c"
        dark-high:
            extends: dark
            attrs:
                Plot:
                    background_fill_color: "#000000"
                    border_fill_color: "#000000"

The default document theme has light and dark variants. Its light variant uses
model defaults, and its dark variant supplies a matching plot palette. The
default document color scheme is ``system``. In the browser, ``system`` uses the
browser's light or dark preference for both Bokeh controls and the plot theme.
Set ``curdoc().config.color_scheme`` to ``"light"`` or ``"dark"`` to select a
scheme explicitly. Set ``curdoc().config.contrast`` to ``"high"`` to select
the higher-contrast layer for that scheme. With contrast set to ``auto``,
Bokeh follows the frontend preference or the browser's contrast preference. The five built-in families provide
both contrast levels for each scheme. The ``default_light`` and
``default_dark`` compatibility names select fixed schemes.

Python reads use standard contrast and the theme's canonical appearance. An
adaptive theme uses its light variant. A preset with a native scheme uses
that variant. Browser and viewer preferences do not change Python reads.
The browser may display the dark variant without changing the value returned
by Python. The theme definition travels with standalone, embedded, and server
documents so BokehJS can resolve the displayed variant.

Notebook output uses the same document theme and appearance settings. Set
them before displaying a plot, including when the plot is displayed as the
last expression in a cell:

.. code-block:: python

    from bokeh.io import curdoc, show
    from bokeh.plotting import figure

    curdoc().theme = "caliber"
    curdoc().config.color_scheme = "system"
    curdoc().config.contrast = "high"

    plot = figure()
    plot.line([0, 1], [1, 0])
    show(plot)

With the Bokeh Jupyter extension, ``system`` follows the notebook frontend's
active theme when it provides a Jupyter theme manager. Changing the theme in
JupyterLab updates existing static and connected outputs without rerunning
their cells. Without a theme manager, ``system`` uses the browser's
``prefers-color-scheme`` media query. Set Bokeh's scheme to ``light`` or
``dark`` to pin it. Contrast is selected separately.

A connected ``show()`` output receives later Python changes to the document
theme, color scheme, and contrast. A static output from evaluating ``plot``
in a cell captures those Python settings when it is displayed. An export
from an open JupyterLab notebook preserves the resolved scheme and contrast.
An export from a saved notebook without a live frontend uses its saved policy.

Styling Bokeh's controls
~~~~~~~~~~~~~~~~~~~~~~~~

Use ``tokens`` for the colors of Bokeh's widgets and controls. Supported
tokens include ``surface``, ``text``, ``border``, ``grid``, ``accent``,
``accent-text``, ``focus``, ``active-surface``, and ``active-text``.
Use ``success``, ``warning``, ``error``, and ``info`` with their matching
``-text`` tokens for status backgrounds and their foreground text. These
pairs are used by Markdown callouts and the corresponding button variants.
In widgets such as ``Select`` and ``TextInput``,
``surface`` colors the input box. The label has a transparent background.
Checkboxes, radio buttons, and switches also show the surrounding surface
behind their labels.
Top-level tokens are shared defaults. Tokens in ``variants.light`` or
``variants.dark`` override them for that scheme.

.. code-block:: yaml

    variants:
        light:
            tokens: {surface: "#fff7fc", text: "#40213a"}
        dark:
            tokens: {surface: "#2c001e", text: "#f1d9e9"}

In higher contrast, Bokeh supplies higher-contrast defaults for the controls.
Add ``tokens`` under ``variants.light-high`` or ``variants.dark-high`` to
override those defaults. An embedding host can supply its own colors through
``host_theme``.

Theme roles
~~~~~~~~~~~

A ``roles`` section optionally supplies defaults for models with a matching
``theme_role``. Several models can share a role. The role is separate from
``name``, which is used for document queries.

Color mappers normally receive a sized palette when you create them. Built-in
themes leave that choice to the chart. To share a palette across several
mappers, give the role a concrete palette in your own theme.
For example, this adds a 256-color temperature palette to Plum:

.. code-block:: python

    from bokeh.models import LinearColorMapper
    from bokeh.palettes import Viridis256
    from bokeh.plotting import curdoc
    from bokeh.themes import Theme, built_in_themes

    theme = Theme(json={
        **built_in_themes["plum"].json,
        "roles": {"temperature": {"palette": Viridis256}},
    })
    curdoc().theme = theme
    mapper = LinearColorMapper(theme_role="temperature", low=0, high=100)

In YAML, write the sized palette as a sequence of colors:

.. code-block:: yaml

    roles:
        temperature:
            palette: ["#440154", "#208f8c", "#fde724"]

Top-level roles supply defaults for every appearance. Define the same role in
a variant if an appearance needs a different concrete palette. A palette
explicitly assigned to the mapper takes precedence, and its color bar follows
the same mapper.

Host page values
~~~~~~~~~~~~~~~~

An embedding page can map its existing CSS variables to Bokeh's host tokens
when it mounts the plot. The theme supplies fallback values. The mapping
belongs to the embed and can differ across pages.

.. code-block:: python

    from bokeh.embed import HostTheme, embed

    result = embed(plot, theme="caliber", host_theme=HostTheme(
        surface="--app-panel",
        text="--app-text",
        muted_text="--app-muted",
        series={"observed": "--app-primary"},
    ))

In TypeScript, pass a ``HostThemeOptions`` object to ``mount()``. The same
token names are checked in both ``variables`` and ``contrast_variables``.

.. code-block:: typescript

    import {mount, type HostThemeOptions} from "@bokeh/bokehjs"

    const host_theme = {variables: {
        surface: "--app-panel",
        text: "--app-text",
        "muted-text": "--app-muted",
        "series-observed": "--app-primary",
    }} satisfies HostThemeOptions
    mount(doc, element, {host_theme})

Common tokens include ``surface``, ``raised-surface``, ``text``,
``muted-text``, ``grid``, ``border``, and ``accent``. Use ``focus`` for a
keyboard outline and ``focus-halo`` for the optional input glow. Pair
``active-surface`` with ``active-text`` for selected controls. Host mappings
use the same status token names as theme files.
Font inheritance uses the optional ``font`` token. With ``host_theme=True``
Bokeh reads ``--bokeh-theme-<token>`` directly. A series created with
``theme_role="observed"`` can use the ``series-observed`` token for its generated
colors. An explicit glyph color remains authoritative. Missing tokens fall
back to the Bokeh theme. Set ``contrast_variables=HostTokens(...)`` in Python
or use the ``contrast_variables`` mapping in TypeScript to supply host colors
for higher contrast. Otherwise Bokeh uses its higher-contrast palette. The
raw settings mapping remains available for Python callers with an existing
configuration file.

Material UI
~~~~~~~~~~~

With CSS variables enabled in the Material UI theme provider, use one
BokehJS mount call. The document can use a built-in family such as Caliber.

.. code-block:: javascript

    const doc = new Document({roots: [plot], theme: "caliber"})
    mount(doc, element, {host_theme: "mui"})

The corresponding Python call is
``embed(plot, theme="caliber", host_theme="mui")``. The adapter follows
the CSS color scheme of the mount and reads the standard
``--mui-palette-*`` variables and the mount's inherited font family.
An explicitly configured Bokeh scheme takes precedence. If it differs from
the host scheme, Bokeh uses its own theme colors. For custom prefixes, supply
a ``variables`` mapping.

A browser document has one resolved appearance. Use separate documents
where independent embeds need different schemes.

For plot toolbars, the toolbar background follows ``Plot.border_fill_color``.
An inner toolbar follows ``Plot.background_fill_color``. This keeps custom
plot palettes continuous across the canvas and toolbar.

In BokehJS, ``Document.to_json()`` omits model defaults by default so a
restored document can still switch variants. Pass ``true`` to include all
model defaults in a snapshot.
