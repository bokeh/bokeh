.. _ug_styling_themes:

Themes
======

.. _ug_styling_using_themes:

Using themes, CSS variables and custom stylesheets
--------------------------------------------------

Bokeh's themes are a set of pre-defined design parameters that you can apply to
your plots. Themes can include settings for parameters such as colors, fonts,
or line styles.

Besides those, Bokeh defines a set of CSS variables that you can use to customize
widgets and in general DOM based components.

.. _ug_styling_using_themes_built_in:

Applying Bokeh's built-in themes
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Bokeh comes with five :ref:`built-in themes <bokeh.themes>` to quickly change
the appearance of one or more plots: ``caliber``, ``dark_minimal``,
``light_minimal``, ``night_sky``, and ``contrast``.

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
        :alt: Screenshot of the night_sky theme for Bokeh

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

    curdoc().theme = 'dark_minimal'

    p = figure(title='dark_minimal', width=300, height=300)
    p.line(x, y)

    show(p, filename="dark_minimal.html")

For more examples and detailed information, see :class:`bokeh.themes`.

.. _ug_styling_using_themes_custom:

Creating custom themes
~~~~~~~~~~~~~~~~~~~~~~

Themes in Bokeh are defined in YAML or JSON files. To create your own theme
files, follow the format defined in :class:`bokeh.themes.Theme`.

Using YAML, for example:

.. code-block:: yaml

    attrs:
        figure:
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

.. _ug_styling_using_css_variables_built_in:

Available Bokeh's built-in CSS variables
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Bokeh has a set of CSS variables related with theme/color scheme which include a series
of reusable color definitions as well as base style properties which the DOM based
components follow. There are variables available for properties like font, line height,
border/outline, padding, as well as specific widget related variables for tools, tooltip,
buttons and menus and definition of a set of colors to handle components different states
(active, disabled, on hover, focused, etc).

For font related customization Bokeh has:

.. list-table:: Font Variables
   :widths: 30 25 45
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-base-font``
     - ``Helvetica, Arial, sans-serif``
     - Sets a custom font.
   * - ``--bokeh-font-size``
     - ``12px``
     - Sets a custom font size value.
   * - ``--bokeh-font-weight``
     - ``normal``
     - Sets a custom font weight value.
   * - ``--bokeh-mono-font``
     - ``monospace``
     - Sets a custom monospace font.
   * - ``--bokeh-line-height``
     - ``calc(20 / 14)``
     - Sets a custom line height value.


For general colors related customization, which can be defined using the ``light-dark`` CSS function
to follow the document configuration ``color_scheme``, Bokeh has:

.. list-table:: General Colors Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-accent-text-color``
     - ``light-dark(#943C87, #CD82C2)``
     - Sets a custom color for accent text.
   * - ``--bokeh-active-bg``
     - ``#C3DBEB``
     - Sets a custom background color for active components (e.g., switches, progress bars, sliders).
   * - ``--bokeh-active-fg``
     - ``#267BB6``
     - Sets a custom color for component elements showing the current/selected value (e.g., progress bars, switches).
   * - ``--bokeh-background-color``
     - ``light-dark(#fff, #18191D)``
     - Sets a custom background color.
   * - ``--bokeh-color``
     - ``light-dark(#18191D, #fff)``
     - Sets a custom text color.
   * - ``--bokeh-border-color``
     - ``#BBBBBD``
     - Sets a custom color for component borders.
   * - ``--bokeh-disabled-background-color``
     - ``light-dark(#EBEBEB, #45474B)``
     - Sets a custom background color for disabled tabs, inputs, and sliders.
   * - ``--bokeh-disabled-color``
     - ``#747679``
     - Sets a custom color for disabled component elements.
   * - ``--bokeh-divider-color``
     - ``#D7D7D8``
     - Sets a custom color for divider elements in menus, dropdowns, dialogs, and the hover tool.
   * - ``--bokeh-error``
     - ``#D14250``
     - Sets a custom color for the tabs close icon when hovered.
   * - ``--bokeh-error-text-color``
     - ``light-dark(#B91A31, #DF8086)``
     - Sets a custom color for error text.
   * - ``--bokeh-highlight-color``
     - ``#65A2CB``
     - Sets a custom outline color for active/focused elements (e.g., tabs, menu entries, tool buttons, slider handles).
   * - ``--bokeh-hover-color``
     - ``light-dark(#EBEBEB, #5D5E62)``
     - Color or background color used in most component elements on hover.
   * - ``--bokeh-icon-color``
     - ``light-dark(#747679, #D7D7D8)``
     - Sets a custom icon color.
   * - ``--bokeh-icon-color-disabled``
     - ``light-dark(#D7D7D8, #747679)``
     - Sets a custom disabled icon color.
   * - ``--bokeh-inactive-bg``
     - ``light-dark(#EBEBEB, #45474B)``
     - Sets a custom background color for disabled switch and progress bar elements (bars and knobs).
   * - ``--bokeh-input-focus-border-color``
     - ``#65A2CB``
     - Sets the border color for focused input elements.
   * - ``--bokeh-input-focus-halo-color``
     - ``rgba(101, 162, 203, 0.6)``
     - Sets the focus halo color for focused input elements.
   * - ``--bokeh-inverted-color``
     - ``#fff``
     - Color used when the background is dark regardless of the selected color scheme.
   * - ``--bokeh-primary-text-color``
     - ``light-dark(#1A6395, #65A2CB)``
     - Sets a custom color for primary text.
   * - ``--bokeh-placeholder-color``
     - ``#9A9B9D``
     - Sets a custom color for placeholder elements in input-like components.
   * - ``--bokeh-shortcut-color``
     - ``#747679``
     - Sets a custom color for shortcut information in components such as dialogs and menus.
   * - ``--bokeh-success-text-color``
     - ``light-dark(#266C0D, #6FAA5B)``
     - Sets a custom color for success text.
   * - ``--bokeh-surface-background-color``
     - ``light-dark(#EBEBEB, #45474B)``
     - Background color used for input-like components, sliders, and dropdowns.
   * - ``--bokeh-warning-text-color``
     - ``light-dark(#8E4E00, #DF8613)``
     - Sets a custom color warning text.


For Markdown code blocks related customization Bokeh has:

.. list-table:: Markdown Code Block Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-code-background-color``
     - ``light-dark(#F9F9F9, #2C2E33)``
     - Background color for rendered code blocks.
   * - ``--bokeh-code-comment-color``
     - ``light-dark(#5D5E62, #9A9B9D)``
     - Color for comments in rendered code blocks.
   * - ``--bokeh-code-number-color``
     - ``light-dark(#8E4E00, #DF8613)``
     - Color for numbers in rendered code blocks. Uses ``--bokeh-warning-text-color``
       (via ``--warning-text-color``) as default value.
   * - ``--bokeh-code-color``
     - ``light-dark(#18191D, #fff)``
     - Base text color for rendered code blocks. Uses ``--bokeh-color``
       (via ``--color``) as default value.
   * - ``--bokeh-code-keyword-color``
     - ``light-dark(#943C87, #CD82C2)``
     - Color for keywords in rendered code blocks. Uses ``--bokeh-accent-text-color``
       (via ``--accent-text-color``) as default value.
   * - ``--bokeh-code-string-color``
     - ``light-dark(#266C0D, #6FAA5B)``
     - Color for strings in rendered code blocks. Uses ``--bokeh-success-text-color``
       (via ``--success-text-color``) as default value.
   * - ``--bokeh-code-title-color``
     - ``light-dark(#1A6395, #65A2CB)``
     - Color for titles in rendered code blocks. Uses ``--bokeh-primary-text-color``
       (via ``--primary-text-color``) as default value.


For ``border`` related customization Bokeh has:

.. list-table:: Border Customization Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-border``
     - ``#BBBBBD solid 1px``
     - Sets a custom border value. Uses ``--bokeh-border-color``, ``--bokeh-border-style``, and ``--bokeh-border-width``
       (via ``--border-color``, ``--border-style``, and ``--border-width``) as default values.
   * - ``--bokeh-border-radius``
     - ``4px``
     - Sets a custom border radius.
   * - ``--bokeh-border-style``
     - ``solid``
     - Sets a custom border style.
   * - ``--bokeh-border-width``
     - ``1px``
     - Sets a custom border width.


For the ``box-shadow`` property customization (mainly used for button and menu like widgets and panes), Bokeh has:

.. list-table:: Box-Shadow Customization Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-box-shadow``
     - ``2px 4px 8px light-dark(rgba(0, 0, 0, 0.175), rgba(255, 255, 255, 0.175))``
     - Sets a custom box shadow definition. Uses ``--bokeh-box-shadow-color`` (via ``--box-shadow-color``)
       as default color value.
   * - ``--bokeh-box-shadow-color``
     - ``light-dark(rgba(0, 0, 0, 0.175), rgba(255, 255, 255, 0.175))``
     - Sets a custom box-shadow color, mainly used by menus and drawers.
   * - ``--bokeh-box-shadow-inset``
     - ``inset 0 3px 5px light-dark(rgba(0, 0, 0, 0.175), rgba(255, 255, 255, 0.175))``
       (``inset 0 -3px 5px light-dark(rgba(0, 0, 0, 0.175), rgba(255, 255, 255, 0.175))`` in dark mode)
     - Sets a custom inset box shadow definition. Uses ``--bokeh-box-shadow-color`` (via ``--box-shadow-color``)
       as default color value.
   * - ``--bokeh-box-shadow-x-symmetric``
     - ``0 6px 12px light-dark(rgba(0, 0, 0, 0.175), rgba(255, 255, 255, 0.175))``
     - Sets a custom x-axis symmetric box shadow definition. Uses ``--bokeh-box-shadow-color``
       (via ``--box-shadow-color``) as default color value.


For outline property customization Bokeh has:

.. list-table:: Outline Customization Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-outline``
     - ``#BBBBBD dotted 1px``
     - Sets a custom outline. Uses ``--bokeh-outline-color``, ``--bokeh-outline-style``, and ``--bokeh-outline-width``
       (via ``--outline-*`` variables) as default values.
   * - ``--bokeh-outline-color``
     - ``#BBBBBD``
     - Sets a custom outline color.
   * - ``--bokeh-outline-offset``
     - ``-5px``
     - Sets a custom outline offset.
   * - ``--bokeh-outline-style``
     - ``dotted``
     - Sets a custom outline style.
   * - ``--bokeh-outline-width``
     - ``1px``
     - Sets a custom outline width.


For Tools (tool buttons and toolbar) Bokeh has:

.. list-table:: Tools and Toolbar Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-active-tool-background``
     - ``light-dark(#EBEBEB, #45474B)``
     - Background color for active tool buttons.
   * - ``--bokeh-active-tool-border-color``
     - ``light-dark(#1A6395, #65A2CB)``
     - Border color for active tool buttons.
   * - ``--bokeh-disabled-tool-color``
     - ``light-dark(#F9F9F9, #2C2E33)``
     - Color for disabled tool buttons.
   * - ``--bokeh-tool-button-height``
     - ``30px``
     - Height of tool buttons.
   * - ``--bokeh-tool-button-width``
     - ``30px``
     - Width of tool buttons.
   * - ``--bokeh-toolbar-divider-color``
     - ``lightgray``
     - Color for toolbar dividers.


For buttons colors (following the different buttons types, their properties and states) Bokeh has:

.. list-table:: Button Color Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-danger-color``
     - ``#D14250``
     - Base color for danger buttons.
   * - ``--bokeh-danger-disabled-color``
     - ``#DF8086``
     - Color for disabled danger buttons.
   * - ``--bokeh-danger-hover-color``
     - ``#B91A31``
     - Hover color for danger buttons.
   * - ``--bokeh-default-active-color``
     - ``light-dark(#F9F9F9, #18191D)``
     - Active state color for default buttons.
   * - ``--bokeh-default-border-color``
     - ``#D7D7D8``
     - Border color for default buttons.
   * - ``--bokeh-default-color``
     - ``light-dark(#fff, #45474B)``
     - Base color for default buttons.
   * - ``--bokeh-default-disabled-border-color``
     - ``#D7D7D8``
     - Border color for disabled default buttons.
   * - ``--bokeh-default-disabled-color``
     - ``light-dark(#EBEBEB, #45474B)``
     - Color for disabled default buttons.
   * - ``--bokeh-default-hover-color``
     - ``light-dark(#EBEBEB, #5D5E62)``
     - Hover color for default buttons.
   * - ``--bokeh-primary-color``
     - ``#267BB6``
     - Base color for primary buttons.
   * - ``--bokeh-primary-disabled-color``
     - ``#65A2CB``
     - Color for disabled primary buttons.
   * - ``--bokeh-primary-hover-color``
     - ``#1A6395``
     - Hover color for primary buttons.
   * - ``--bokeh-success-color``
     - ``#348717``
     - Base color for success buttons.
   * - ``--bokeh-success-disabled-color``
     - ``#6FAA5B``
     - Color for disabled success buttons.
   * - ``--bokeh-success-hover-color``
     - ``#266C0D``
     - Hover color for success buttons.
   * - ``--bokeh-warning-color``
     - ``#B56000``
     - Base color for warning buttons.
   * - ``--bokeh-warning-disabled-color``
     - ``#DF8613``
     - Color for disabled warning buttons.
   * - ``--bokeh-warning-hover-color``
     - ``#8E4E00``
     - Hover color for warning buttons.


For Tooltip, Menus and other variables Bokeh has:

.. list-table:: Tooltip, Menus and Other Variables
   :widths: 30 30 40
   :header-rows: 1

   * - Variable
     - Default Value
     - Description
   * - ``--bokeh-tooltip-border-color``
     - ``#9A9B9D``
     - Border color for tooltips.
   * - ``--bokeh-menu-item-hover-text-decoration``
     - ``none``
     - Text decoration applied to menu items on hover.
   * - ``--bokeh-divider``
     - ``1px #D7D7D8 solid``
     - Sets a custom style for borders used as dividers. Uses ``--bokeh-divider-color``
       (via ``--bokeh-divider-color``) as default color value.
   * - ``--bokeh-divider-width``
     - ``1px``
     - Sets a custom width for dividers.
   * - ``--bokeh-padding-horizontal``
     - ``12px``
     - Sets custom horizontal padding.
   * - ``--bokeh-padding-vertical``
     - ``6px``
     - Sets custom vertical padding.
   * - ``--bokeh-top-level``
     - ``10000``
     - Base value for the ``z-index`` property of top-level components (e.g., menus, dropdowns, tooltips, panes).

Via the definition of a custom stylesheet a component then can define these variables to
customize its appearance. Examples of this type of customization are available under
:bokeh-tree:`examples/styling/accessible-style`, :bokeh-tree:`examples/styling/office-style` and
:bokeh-tree:`examples/styling/xkcd-style`

Also, for each of these there are variables defined without the ``bokeh`` prefix which should be
the ones you use with ``var`` to access the underlying value. As an example, for the variable
``--bokeh-border-color`` there is a ``--border-color`` variable which even if ``--bokeh-border-color``
is not defined will allow you to access a default value for the ``border-color`` property.

Ancestor (i.e layout element) custom stylesheet:

.. code-block:: css

    :host {
      --bokeh-border-color: black;
    }

Element using CSS variable available for ``border-color`` property in their custom stylesheet:

.. code-block:: css

    .custom-class {
      /*
        The value here is `black` due to the definition above but if
        `--bokeh-border-color` was not defined, then ``--border-color`` would
        fall back to a predefined color (i.e. `#BBBBBD`)
      */
      border-color: var(--border-color);
    }

.. note::

    Always set ``--bokeh-*`` variables on an ancestor ``:host``, and override the plain variable when targeting
    an element inside a component.
