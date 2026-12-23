#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Common enumerations to be used together with |Enum| property.

This module provides many pre-defined enumerations, as well as functions
for creating new enumerations.

New enumerations can be created using the |enumeration| function:

.. code-block:: python

    #: Specify a nautically named side, port or starboard
    MyEnum = enumeration("port", "starboard")

Typically, enumerations are used to define |Enum| properties:

.. code-block:: python

    from bokeh.model import Model
    from bokeh.core.properties import Enum

    class MyModel(Model):

        location = Enum(MyEnum, help="""
        Whether the thing should be a port or starboard.
        """)

Enumerations have a defined order and support iteration:

.. code-block:: python

    >>> for loc in MyEnum:
    ...     print(loc)
    ...
    port
    starboard

as well as containment tests:

.. code-block:: python

    >>> "port" in MyEnum
    True

----

.. autofunction:: bokeh.core.enums.enumeration

----

.. |Enum| replace:: :class:`~bokeh.core.properties.Enum`
.. |enumeration| replace:: :func:`~bokeh.core.enums.enumeration`

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import (
    TYPE_CHECKING,
    Any,
    Iterator,
    Literal,
    Sequence,
    TypeAliasType,
    cast,
    get_args,
)

from .. import colors, palettes

if TYPE_CHECKING:
    from typing_extensions import TypeForm

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'Align',
    'AlternationPolicy',
    'Anchor',
    'AngleReference',
    'AngleUnits',
    'Auto',
    'AutosizeMode',
    'AxisLabelStandoffMode',
    'AxisType',
    'BuiltinFormatter',
    'ButtonType',
    'CalendarPosition',
    'CardinalDirection',
    'ColorScheme',
    'ContextWhich',
    'CoordinateUnits',
    'CorrectionPolicy',
    'DashPattern',
    'DateFormat',
    'DatetimeUnits',
    'DayOfWeek',
    'Dimension',
    'Dimensions',
    'Direction',
    'FlowMode',
    'FontStyle',
    'GeometryFamily',
    'HAlign',
    'HatchPattern',
    'HatchPatternAbbreviation',
    'HexTileOrientation',
    'HoldPolicy',
    'HorizontalLocation',
    'ImageOrigin',
    'ImplicitTarget',
    'JitterRandomDistribution',
    'KeyModifier',
    'LabelOrientation',
    'LatLon',
    'LegendClickPolicy',
    'LegendLocation',
    'LightDarkControl',
    'LineCap',
    'LineDash',
    'LineJoin',
    'Location',
    'MapType',
    'MarkerType',
    'Month',
    'Movable',
    'NamedColor',
    'NumeralLanguage',
    'Orientation',
    'OutlineShapeName',
    'OutputBackend',
    'PaddingUnits',
    'Palette',
    'PanDirection',
    'Place',
    'RadiusDimension',
    'RegionSelectionMode',
    'RenderLevel',
    'ResetPolicy',
    'Resizable',
    'ResolutionType',
    'RoundingFunction',
    'SIPrefix',
    'ScrollbarPolicy',
    'SearchButton',
    'SearchStrategy',
    'SelectionMode',
    'SizingMode',
    'SizingPolicy',
    'SliderAppearance',
    'SortDirection',
    'SpatialUnits',
    'StartEnd',
    'StepMode',
    'TeXDisplay',
    'TextAlign',
    'TextBaseline',
    'TextOrientation',
    'TextureRepetition',
    'TimedeltaResolutionType',
    'ToolIcon',
    'ToolName',
    'TooltipAttachment',
    'TooltipFieldFormatter',
    'TrackPolicy',
    'VAlign',
    'VerticalAlign',
    'VerticalLocation',
    'WindowAxis',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

class Enumeration[T: str | int]:
    ''' Represent an enumerated collection of values.

    .. note::
        Instances of ``Enumeration`` typically should not be constructed
        directly. Instead, use the |enumeration| function.

    '''
    __slots__ = ()

    _values: list[T]
    _default: T
    _case_sensitive: bool
    _quote: bool

    def __iter__(self) -> Iterator[T]:
        return iter(self._values)

    def __contains__(self, value: T) -> bool:
        if not self._case_sensitive and isinstance(value, str):
            value = cast(T, value.lower())
        return value in self._values

    def __str__(self) -> str:
        fn = repr if self._quote else str
        return f"Enumeration({', '.join(fn(x) for x in self._values)})"

    def __len__(self) -> int:
        return len(self._values)

    __repr__ = __str__

def enumeration[T: str | int](*values: T | TypeAliasType, case_sensitive: bool = True, quote: bool = False) -> Enumeration[T]:
    ''' Create an |Enumeration| object from a sequence of values.

    Call ``enumeration`` with a sequence of (unique) strings to create an
    Enumeration object:

    .. code-block:: python

        #: Specify the horizontal alignment for rendering text
        TextAlign = enumeration("left", "right", "center")

        #: Specify either ascending or descending item order
        AscDesc = enumeration(1, -1)

    Args:
        values (str | int) : string or integer enumeration values, passed as
            positional arguments

            The order of arguments is the order of the enumeration, and the
            first element will be considered the default value when used
            to create |Enum| properties.

        case_sensitive (bool, optional) :
            Whether validation should consider case or not (default: True)

        quote (bool, optional) :
            Whether values should be quoted in the string representations
            (default: False)

    Raises:
        ValueError: if ``values`` is empty or if any value is not a string or not unique

    Returns:
        Enumeration

    '''
    def descend(items: Sequence[str | int | TypeAliasType]) -> Sequence[str | int]:
        collected: list[str | int] = []
        for item in items:
            if isinstance(item, TypeAliasType):
                collected.extend(descend(get_args(item.__value__)))
            else:
                collected.append(item)
        return collected

    resolved_values = tuple(descend(values))

    if not (resolved_values and
            (all(isinstance(value, str) and value for value in resolved_values) or
             all(isinstance(value, int) for value in resolved_values))):
        from ..util.strings import nice_join
        raise ValueError(f"expected a non-empty heterogenous sequence of strings or integers, got {nice_join(resolved_values)}")

    if len(resolved_values) != len(set(resolved_values)):
        from ..util.strings import nice_join
        raise ValueError(f"enumeration items must be unique, got {nice_join(resolved_values)}")

    attrs: dict[str, Any] = {value: value for value in resolved_values if isinstance(value, str)}
    attrs.update({
        "_values": list(resolved_values),
        "_default": resolved_values[0],
        "_case_sensitive": case_sensitive,
        "_quote": quote,
    })

    return cast(Enumeration[T], type("Enumeration", (Enumeration,), attrs)())

def _string_enumeration[T: str](alias: TypeForm[T], *, case_sensitive: bool = True, quote: bool = False) -> Enumeration[T]:
    return enumeration(cast(TypeAliasType, alias), case_sensitive=case_sensitive, quote=quote)

type AlignType = Literal["start", "center", "end"]
#: Alignment (vertical or horizontal) of a child item.
Align = _string_enumeration(AlignType)

type HAlignType = Literal["left", "center", "right"]
#: Horizontal alignment of a child item.
HAlign = _string_enumeration(HAlignType)

type VAlignType = Literal["top", "center", "bottom"]
#: Vertical alignment of a child item.
VAlign = _string_enumeration(VAlignType)

type AlternationPolicyType = Literal["none", "even", "odd", "every"]
#: Specify to which items apply styling in a container (e.g. in a legend).
AlternationPolicy = _string_enumeration(AlternationPolicyType)

type AnchorType = Literal[
    "top_left",    "top_center",    "top_right",
    "center_left", "center_center", "center_right",
    "bottom_left", "bottom_center", "bottom_right",
    "top", "left", "center", "right", "bottom",
]
#: Specify an anchor position on a box/frame.
Anchor = _string_enumeration(AnchorType)

type AngleReferenceType = Literal["auto", "left", "right", "screen"]
#: Specify the reference direction for a path marking angle.
AngleReference = _string_enumeration(AngleReferenceType)

type AngleUnitsType = Literal["deg", "rad", "grad", "turn"]
#: Specify the units for an angle value.
AngleUnits = _string_enumeration(AngleUnitsType)

type AutoType = Literal["auto"]
#: Context dependent keyword that specifies the automated, default, computed, etc. behavior.
Auto = _string_enumeration(AutoType)

type AutosizeModeType = Literal["fit_columns", "fit_viewport", "force_fit", "ignore_viewport", "none"]
#: Specify autosize mode for DataTable.
AutosizeMode = _string_enumeration(AutosizeModeType)

type AxisLabelStandoffModeType = Literal["tick_labels", "axis"]
#: Specify the reference point of the ``axis_label_standoff``.
AxisLabelStandoffMode = _string_enumeration(AxisLabelStandoffModeType)

type AxisTypeType = Literal["linear", "log", "datetime", "timedelta", "mercator"]
#: Specify the type of the axis.
AxisType = _string_enumeration(AxisTypeType)

type BuiltinFormatterType = Literal["raw", "basic", "numeral", "printf", "datetime"]
#: Names of built-in value formatters.
BuiltinFormatter = _string_enumeration(BuiltinFormatterType)

type ButtonTypeType = Literal["default", "primary", "success", "warning", "danger", "light"]
#: Specify a style for button widgets.
ButtonType = _string_enumeration(ButtonTypeType)

type CalendarPositionType = Literal["auto", "above", "below"]
#: Specify a position for the DatePicker calendar to display.
CalendarPosition = _string_enumeration(CalendarPositionType)

type CardinalDirectionType = Literal["east", "north", "west", "south"]
#: Specify one of the four cardinal directions.
CardinalDirection = _string_enumeration(CardinalDirectionType)

type ColorSchemeType = Literal["system", "light", "dark"]
#: Specify a color scheme for the document.
ColorScheme = _string_enumeration(ColorSchemeType)

type ContextWhichType = Literal["start", "center", "end", "all"]
#: Specify which tick to add additional context to.
ContextWhich = _string_enumeration(ContextWhichType)

type CoordinateUnitsType = Literal["canvas", "screen", "data"]
#: Specify units for mapping coordinates.
CoordinateUnits = _string_enumeration(CoordinateUnitsType)

type CorrectionPolicyType = Literal["auto", "always", "never"]
#: Specify the rule for a correction.
CorrectionPolicy = _string_enumeration(CorrectionPolicyType)

type DashPatternType = Literal["solid", "dashed", "dotted", "dotdash", "dashdot"]
#: Specify a named dashing pattern for stroking lines.
DashPattern = _string_enumeration(DashPatternType)

type DateFormatType = Literal[
    "ATOM", "W3C", "RFC-3339", "ISO-8601", "COOKIE", "RFC-822",
    "RFC-850", "RFC-1036", "RFC-1123", "RFC-2822", "RSS", "TIMESTAMP",
]
#: Specify a format for printing dates.
DateFormat = _string_enumeration(DateFormatType)

type DatetimeUnitsType = Literal[
    "microseconds", "milliseconds", "seconds", "minsec",
    "minutes", "hourmin", "hours", "days", "months", "years",
]
#: Specify a date/time scale.
DatetimeUnits = _string_enumeration(DatetimeUnitsType)

type DayOfWeekType = Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
#: Specify a day of the week.
DayOfWeek = _string_enumeration(DayOfWeekType)

type DimensionType = Literal["width", "height"]
#: Specify a vertical/horizontal dimension.
Dimension = _string_enumeration(DimensionType)

type DimensionsType = Literal["width", "height", "both"]
#: Specify a vertical/horizontal dimensions.
Dimensions = _string_enumeration(DimensionsType)

type DirectionType = Literal["clock", "anticlock"]
#: Specify a stroke direction for circles, wedges, etc.
Direction = _string_enumeration(DirectionType)

type FlowModeType = Literal["block", "inline"]
#: Specify the flow behavior in CSS layouts.
FlowMode = _string_enumeration(FlowModeType)

type FontStyleType = Literal["normal", "italic", "bold", "bold italic"]
#: Specify the font style for rendering text.
FontStyle = _string_enumeration(FontStyleType)

type GeometryFamilyType = Literal["point", "line", "polygon"]
#: Geometry families, each including its single and multipart forms.
GeometryFamily = _string_enumeration(GeometryFamilyType)

type HatchPatternType = Literal[
    "blank",
    "dot",
    "ring",
    "horizontal_line",
    "vertical_line",
    "cross",
    "horizontal_dash",
    "vertical_dash",
    "spiral",
    "right_diagonal_line",
    "left_diagonal_line",
    "diagonal_cross",
    "right_diagonal_dash",
    "left_diagonal_dash",
    "horizontal_wave",
    "vertical_wave",
    "criss_cross",
]
#: Specify one of the built-in patterns for hatching fills.
HatchPattern = _string_enumeration(HatchPatternType)

type HatchPatternAbbreviationType = Literal[" ", ".", "o", "-", "|", "+", '"', ":", "@", "/", "\\", "x", ",", "`", "v", ">", "*"]
#: Specify one of the built-in patterns for hatching fills with a one-letter abbreviation.
#:
#: The abbreviations are mapped as follows:
#:
#: .. code-block:: none
#:
#:     " "  :  blank
#:     "."  :  dot
#:     "o"  :  ring
#:     "-"  :  horizontal_line
#:     "|"  :  vertical_line
#:     "+"  :  cross
#:     '"'  :  horizontal_dash
#:     ":"  :  vertical_dash
#:     "@"  :  spiral
#:     "/"  :  right_diagonal_line
#:     "\\" :  left_diagonal_line
#:     "x"  :  diagonal_cross
#:     ","  :  right_diagonal_dash
#:     "`"  :  left_diagonal_dash
#:     "v"  :  horizontal_wave
#:     ">"  :  vertical_wave
#:     "*"  :  criss_cross
HatchPatternAbbreviation = _string_enumeration(HatchPatternAbbreviationType, quote=True)

type HexTileOrientationType = Literal["pointytop", "flattop"]
#: The orientation of the hex tiles.
HexTileOrientation = _string_enumeration(HexTileOrientationType)

type HoldPolicyType = Literal["combine", "collect"]
#: Specify whether events should be combined or collected as-is when a Document hold is in effect.
HoldPolicy = _string_enumeration(HoldPolicyType)

type HorizontalLocationType = Literal["left", "right"]
#: Specify a horizontal location in plot layouts.
HorizontalLocation = _string_enumeration(HorizontalLocationType)

type ImageOriginType = Literal["bottom_left", "top_left", "bottom_right", "top_right"]
#: Defines the coordinate space within an image.
ImageOrigin = _string_enumeration(ImageOriginType)

type ImplicitTargetType = Literal["viewport", "canvas", "plot", "frame", "parent"]
#: Implicitly defined target of a node.
ImplicitTarget = _string_enumeration(ImplicitTargetType)

type JitterRandomDistributionType = Literal["uniform", "normal"]
#: Specify a distribution to use for the Jitter class.
JitterRandomDistribution = _string_enumeration(JitterRandomDistributionType)

type KeyModifierType = Literal["shift", "ctrl", "alt"]
#: Keyboard modifier key used to configure tools or report in UI events.
KeyModifier = _string_enumeration(KeyModifierType)

type LabelOrientationType = Literal["horizontal", "vertical", "parallel", "normal"]
#: Specify how labels are oriented with respect to an axis.
LabelOrientation = _string_enumeration(LabelOrientationType)

type LatLonType = Literal["lat", "lon"]
#: Specify whether a dimension or coordinate is latitude or longitude.
LatLon = _string_enumeration(LatLonType)

type LegendClickPolicyType = Literal["none", "hide", "mute"]
#: Specify how a legend should respond to click events.
LegendClickPolicy = _string_enumeration(LegendClickPolicyType)

LegendLocationType = AnchorType
#: Specify a fixed location for a legend.
LegendLocation = Anchor

type LightDarkControlType = Literal["switch", "toggle", "button_group", "dropdown"]
#: Specify how a color scheme selector is rendered.
LightDarkControl = _string_enumeration(LightDarkControlType)

type LineCapType = Literal["butt", "round", "square"]
#: Specify how stroked lines should be terminated.
LineCap = _string_enumeration(LineCapType)

type LineDashType = Literal["solid", "dashed", "dotted", "dotdash", "dashdot"]
#: Specify a named dash pattern for stroking lines.
LineDash = _string_enumeration(LineDashType)

type LineJoinType = Literal["miter", "round", "bevel"]
#: Specify how stroked lines should be joined together.
LineJoin = _string_enumeration(LineJoinType)

type LocationType = Literal["above", "below", "left", "right"]
#: Specify a location in plot layouts.
Location = _string_enumeration(LocationType)

type MapTypeType = Literal["satellite", "roadmap", "terrain", "hybrid"]
#: Specify a style for a Google map.
MapType = _string_enumeration(MapTypeType)

type MarkerTypeType = Literal[
    "asterisk", "circle", "circle_cross", "circle_dot", "circle_x",
    "circle_y", "cross", "dash", "diamond", "diamond_cross", "diamond_dot",
    "dot", "hex", "hex_dot", "inverted_triangle", "plus", "square",
    "square_cross", "square_dot", "square_pin", "square_x", "star", "star_dot",
    "triangle", "triangle_dot", "triangle_pin", "x", "y",
]
#: Specify one of the built-in marker types.
MarkerType = _string_enumeration(MarkerTypeType)

type MonthType = Literal[
    "january", "february", "march", "april",
    "may", "june", "july", "august", "september", "october", "november", "december",
]
#: Specify a month.
Month = _string_enumeration(MonthType)

type MovableType = Literal["none", "x", "y", "both"]
#: Indicates in which dimensions an object (a renderer or an UI element) can be moved.
Movable = _string_enumeration(MovableType)

type NamedColorType = str # TODO Literal[...]
#: Specify one of the |named CSS colors|.
NamedColor = enumeration(*colors.named.__all__, case_sensitive=False)

type NumeralLanguageType = Literal["be-nl", "chs", "cs", "da-dk", "de-ch", "de", "en",
                              "en-gb", "es-ES", "es", "et", "fi", "fr-CA", "fr-ch",
                              "fr", "hu", "it", "ja", "nl-nl", "pl", "pt-br",
                              "pt-pt", "ru", "ru-UA", "sk", "th", "tr", "uk-UA"]
#: Specify a locale for printing numeric values.
NumeralLanguage = _string_enumeration(NumeralLanguageType)

type OrientationType = Literal["horizontal", "vertical"]
#: Specify a vertical/horizontal orientation for something.
Orientation = _string_enumeration(OrientationType)

type OutlineShapeNameType = Literal["none", "box", "rectangle", "square", "circle", "ellipse", "trapezoid", "parallelogram", "diamond", "triangle"]
#: Names of pre-defined outline shapes (used in ``Text.outline_shape``).
OutlineShapeName = _string_enumeration(OutlineShapeNameType)

type OutputBackendType = Literal["canvas", "svg", "webgl"]
#: Specify an output backend to render a plot area onto.
OutputBackend = _string_enumeration(OutputBackendType)

type PaddingUnitsType = Literal["percent", "absolute"]
#: Whether range padding should be interpreted a percentage or and absolute quantity.
PaddingUnits = _string_enumeration(PaddingUnitsType)

type PanDirectionType = Literal["left", "right", "up", "down", "west", "east", "north", "south"]
#: Which direction click pan tool acts on.
PanDirection = _string_enumeration(PanDirectionType)

type PaletteType = str # TODO Literal[...]
#: Specify the name of a palette from :ref:`bokeh.palettes`.
Palette = enumeration(*palettes.__palettes__)

type PlaceType = Literal["above", "below", "left", "right", "center"]
#: Placement of a layout element, in particular in border-style layouts.
Place = _string_enumeration(PlaceType)

type RadiusDimensionType = Literal["x", "y", "max", "min"]
#: Specify which dimension or dimensions to use when measuring circle radius.
RadiusDimension = _string_enumeration(RadiusDimensionType)

type RenderLevelType = Literal["image", "underlay", "glyph", "guide", "annotation", "overlay"]
#: Specify a position in the render order for a renderer.
RenderLevel = _string_enumeration(RenderLevelType)

type ResetPolicyType = Literal["standard", "event_only"]
#: What reset actions should occur on a Plot reset.
ResetPolicy = _string_enumeration(ResetPolicyType)

type ResizableType = Literal["none", "left", "right", "top", "bottom", "x", "y", "all"]
#: Indicates in which dimensions an object (a renderer or an UI element) can be resized.
Resizable = _string_enumeration(ResizableType)

type ResolutionTypeType = Literal["microseconds", "milliseconds", "seconds", "minsec", "minutes", "hourmin", "hours", "days", "months", "years"]
#: Specify which resolutions should be used for stripping of leading zeros.
ResolutionType = _string_enumeration(ResolutionTypeType)

type RoundingFunctionType = Literal["round", "nearest", "floor", "rounddown", "ceil", "roundup"]
#: Specify a policy for  how numbers should be rounded.
RoundingFunction = _string_enumeration(RoundingFunctionType)

type SIPrefixType = Literal["Q", "R", "Y", "Z", "E", "P", "T", "G", "M", "k", "m", "µ", "n", "p", "f", "a", "z", "y", "r", "q"]
#: Specify an engineering SI prefix.
SIPrefix = _string_enumeration(SIPrefixType)

type ScrollbarPolicyType = Literal["auto", "visible", "hidden"]
#: Scrollbar policies.
ScrollbarPolicy = _string_enumeration(ScrollbarPolicyType)

type SearchButtonType = Literal["case_sensitive", "ignore_diacritics", "search_strategy"]
#: Specify buttons switching search options of completion inputs.
SearchButton = _string_enumeration(SearchButtonType)

type SearchStrategyType = Literal["includes", "starts_with", "ends_with", "regex", "fuzzy"]
#: Specify how completions are matched against the typed text.
SearchStrategy = _string_enumeration(SearchStrategyType)

type RegionSelectionModeType = Literal["replace", "append", "intersect", "subtract", "xor"]
#: Region selection modes.
RegionSelectionMode = _string_enumeration(RegionSelectionModeType)

type SelectionModeType = Literal[RegionSelectionModeType, "toggle"]
#: Selection modes.
SelectionMode = _string_enumeration(SelectionModeType)

type SizingModeType = Literal["stretch_width", "stretch_height", "stretch_both", "scale_width", "scale_height", "scale_both", "fixed", "inherit"]
#: Sizing mode policies.
SizingMode = _string_enumeration(SizingModeType)

type SizingPolicyType = Literal["fixed", "fit", "min", "max"]
#: Individual sizing mode policies.
SizingPolicy = _string_enumeration(SizingPolicyType)

type SliderAppearanceType = Literal["normal", "stealth"]
#: Specify appearance of sliders, where stealth sliders show handles only on hover or focus.
SliderAppearance = _string_enumeration(SliderAppearanceType)

type SortDirectionType = Literal["ascending", "descending"]
#: Specify sorting directions.
SortDirection = _string_enumeration(SortDirectionType)

type SpatialUnitsType = Literal["screen", "data"]
#: Specify units for mapping values.
SpatialUnits = _string_enumeration(SpatialUnitsType)

type StartEndType = Literal["start", "end"]
#: Specify a start/end value.
StartEnd = _string_enumeration(StartEndType)

type StepModeType = Literal["before", "after", "center"]
#: Specify a mode for stepwise interpolation.
StepMode = enumeration(*["before", "after", "center"])

type TeXDisplayType = Literal["inline", "block", "auto"]
#: Display mode in TeX.
TeXDisplay = _string_enumeration(TeXDisplayType)

type TextAlignType = Literal["left", "right", "center"]
#: Specify the horizontal alignment for rendering text.
TextAlign = _string_enumeration(TextAlignType)

type TextOrientationType = Literal["screen", "path"]
#: Orient text horizontally on screen or along a path.
TextOrientation = _string_enumeration(TextOrientationType)

type TextBaselineType = Literal["top", "middle", "bottom", "alphabetic", "hanging", "ideographic"]
#: Specify the baseline location for rendering text.
TextBaseline = _string_enumeration(TextBaselineType)

type TextureRepetitionType = Literal["repeat", "repeat_x", "repeat_y", "no_repeat"]
#: Specify how textures used as canvas patterns should repeat.
TextureRepetition = _string_enumeration(TextureRepetitionType)

type TimedeltaResolutionTypeType = Literal["nanoseconds", "microseconds", "milliseconds", "seconds", "minsec", "minutes", "hourmin", "hours", "days"]
#: Specify which resolutions should be used for stripping of leading zeros.
TimedeltaResolutionType = _string_enumeration(TimedeltaResolutionTypeType)

type ToolIconType = Literal[
    "append_mode",
    "arrow_down_to_bar",
    "arrow_up_from_bar",
    "auto_box_zoom",
    "bold",
    "box_edit",
    "box_select",
    "box_zoom",
    "caret_down",
    "caret_left",
    "caret_right",
    "caret_up",
    "check",
    "chevron_down",
    "chevron_left",
    "chevron_right",
    "chevron_up",
    "clear_selection",
    "copy",
    "crosshair",
    "dark_theme",
    "delete",
    "freehand_draw",
    "fullscreen",
    "help",
    "hover",
    "intersect_mode",
    "invert_selection",
    "italic",
    "lasso_select",
    "light_theme",
    "line_edit",
    "loupe",
    "maximize",
    "minimize",
    "pan",
    "pin",
    "point_draw",
    "pointer",
    "poly_draw",
    "poly_edit",
    "polygon_select",
    "range",
    "redo",
    "replace_mode",
    "reset",
    "save",
    "see_off",
    "see_on",
    "settings",
    "square",
    "square_check",
    "subtract_mode",
    "system_theme",
    "tap_select",
    "text_align_center",
    "text_align_left",
    "text_align_right",
    "undo",
    "unknown",
    "unpin",
    "wheel_pan",
    "wheel_zoom",
    "x_box_select",
    "x_box_zoom",
    "x_grip",
    "x_pan",
    "xor_mode",
    "y_box_select",
    "y_box_zoom",
    "y_grip",
    "y_pan",
    "zoom_in",
    "zoom_out",
]
#: Well-known tool icon names.
ToolIcon = _string_enumeration(ToolIconType)

type ToolNameType = Literal[
  "auto_box_zoom",
  "box_select",
  "box_zoom",
  "click",
  "copy",
  "crosshair",
  "doubletap",
  "examine",
  "freehand_draw",
  "fullscreen",
  "help",
  "hover",
  "lasso_select",
  "loupe",
  "pan",
  "pan_down",
  "pan_east",
  "pan_left",
  "pan_north",
  "pan_right",
  "pan_south",
  "pan_up",
  "pan_west",
  "poly_select",
  "redo",
  "reset",
  "save",
  "tap",
  "undo",
  "wheel_zoom",
  "xbox_select",
  "xbox_zoom",
  "xcrosshair",
  "xpan",
  "xwheel_pan",
  "xwheel_zoom",
  "xzoom_in",
  "xzoom_out",
  "ybox_select",
  "ybox_zoom",
  "ycrosshair",
  "ypan",
  "ywheel_pan",
  "ywheel_zoom",
  "yzoom_in",
  "yzoom_out",
  "zoom_in",
  "zoom_out",
]
#: Known tool names/aliases.
ToolName = _string_enumeration(ToolNameType)

type TooltipAttachmentType = Literal["horizontal", "vertical", "left", "right", "above", "below"]
#: Specify an attachment for tooltips.
TooltipAttachment = _string_enumeration(TooltipAttachmentType)

type TooltipFieldFormatterType = Literal["numeral", "datetime", "printf"]
#: Specify how a format string for a tooltip field should be interpreted.
TooltipFieldFormatter = _string_enumeration(TooltipFieldFormatterType)

type TrackPolicyType = Literal["auto", "min", "max", "flex", "fixed"]
#: Grid track (row/column) sizing policies.
TrackPolicy = _string_enumeration(TrackPolicyType)

type VerticalAlignType = Literal["top", "middle", "bottom"]
#: Specify the vertical alignment for rendering text.
VerticalAlign = _string_enumeration(VerticalAlignType)

type VerticalLocationType = Literal["above", "below"]
#: Specify a vertical location in plot layouts.
VerticalLocation = _string_enumeration(VerticalLocationType)

type WindowAxisType = Literal["none", "x", "y"]
#: Specify a which axis to use for windowed auto-ranging.
WindowAxis = _string_enumeration(WindowAxisType)

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
