- Properties are non-nullable by default

  Previously, all properties accepted None (null in BokehJS) as a value. As of this release, None is only accepted by properties explicitly marked as nullable, e.g.\ ``Nullable(Int)`` accepts integers and None. All current models and their properties were adjusted as needed, so there will be no difference from users’ perspective. However, custom extensions may require updates if they relied on the old behavior.

- Primitive and derived properties have default values

  Some properties did not have sensible intrinsic default values (Int defaulted to None, for example). Now all properties have default values, such as 0 for Int, or "" for String. You can remove a default value by marking a property as non-nullable, e.g. NonNullable(Int). In this case, a user is required to set a property value. An attempt to retrieve the value of a non-nullable property before it is set will raise an UnsetValueException.

- Use Readonly() to indicate readonly properties

  The old syntax, e.g. ``Int(readonly=True)``, is still accepted, but will be removed in the future. Use ``Readonly(Int)`` instead.

- ArrowHead is not an annotation anymore

  ArrowHead no longer inherits from the Annotation base class. This will pave the way for vectorizable arrowheads.

- Four of Bokeh’s base models are renamed

  Certain base models were renamed to unify naming convention with BokehJS:

  ========= =============
  Old name  New name
  ========= =============
  WebSource WebDataSource
  Action    ActionTool
  Gesture   GestureTool
  Inspect   InspectTool
  ========= =============

  Old names are retained for compatibility but are deprecated and will be removed in Bokeh 3.0.

- names properties were deprecated

  DataRange.names, SelectTool.names, and HoverTool.names are deprecated and will be removed in Bokeh 3.0. Use the renderers properties instead, possibly in combination with plot.select(name="renderer name").

- BokehJS visuals have different semantics

  Previously Line, Fill, Text, and Hatch visuals were used across primitive, scalar, and vector properties. Those are now split into more specific versions, e.g. Line, LineScalar, and LineVector. This should only affect custom extensions that use visuals.

- Marker models are deprecated

  Marker models like Asterisk, CircleX, X, etc. are deprecated. Use the Scatter glyph with a marker type instead, e.g. replace Asterisk() with Scatter(marker="asterisk"). Marker methods on figure will default to use Scatter glyph. Marker models were removed from BokehJS.

- Tooltip deprecations

  EditTool.custom_tooltip, HelpTool.help_tooltip and CustomAction.action_tooltip were deprecated Use Tool.description, which can also be used with all other types tools, instead.

- New "auto" defaults for color bar properties

  ColorBar properties orientation, ticker, and formatter now default to "auto". Previously, these properties had concrete defaults ("vertical", BasicTicker() and BasicTickFormatter() respectively). In most cases, this will not affect user code. However, if you relied on setting e.g. color_bar.ticker.base = 60, then the code will need to be replaced with color_bar.ticker = BasicTicker(base=60).

- CartesianFrame is not a layout anymore

  This only affects extension creators. CartesianFrame is now responsible only for maintaining the coordinate system of a plot. Use the layout.center_panel of a plot to access any layout-related capability. Note you can still use CartesianFrame.bbox, so most code doesn’t have to change.

- figure sizing fixed in BokehJS

  Previously, setting plot.frame_width while using sizing_mode:'fixed' did not resize the canvas as expected; the figure would only resize after changing plot.width or plot.plot_width. This behavior has been fixed and now setting plot.width to trigger the resize is no longer needed.
