#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Guide renderers for various kinds of axes that can be added to
Bokeh plots

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportArgumentType=false, reportAttributeAccessIssue=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from ..core.enums import (
    Align,
    AxisLabelStandoffMode,
    CorrectionPolicy,
    LabelOrientation,
)
from ..core.has_props import abstract
from ..core.property.auto import Auto
from ..core.property.container import Dict, Seq, Tuple
from ..core.property.datetime import Datetime
from ..core.property.either import Either
from ..core.property.enum import Enum
from ..core.property.factors import Factor
from ..core.property.include import Include
from ..core.property.instance import Instance, InstanceDefault
from ..core.property.nullable import Nullable
from ..core.property.override import Override
from ..core.property.primitive import (
    Bool,
    Float,
    Int,
    Null,
    Number,
    String,
)
from ..core.property.text_like import TextLike
from ..core.property_aliases import BorderRadius, Padding
from ..core.property_mixins import (
    ScalarFillProps,
    ScalarHatchProps,
    ScalarLineProps,
    ScalarTextProps,
)
from .formatters import (
    CONTEXTUAL_DATETIME_FORMATTER,
    CONTEXTUAL_TIMEDELTA_FORMATTER,
    BasicTickFormatter,
    CategoricalTickFormatter,
    LogTickFormatter,
    MercatorTickFormatter,
    TickFormatter,
)
from .labeling import AllLabels, LabelingPolicy
from .renderers import GuideRenderer
from .tickers import (
    BasicTicker,
    CategoricalTicker,
    DatetimeTicker,
    FixedTicker,
    LogTicker,
    MercatorTicker,
    Ticker,
    TimedeltaTicker,
)

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'AngularAxis',
    'Axis',
    'CategoricalAxis',
    'ContinuousAxis',
    'DatetimeAxis',
    'LinearAxis',
    'LogAxis',
    'MercatorAxis',
    'PolarAxis',
    'RadialAxis',
    'TimedeltaAxis',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class Axis(GuideRenderer):
    ''' A base class that defines common properties for all axis types.

    '''

    dimension = Either(Auto, Enum(0, 1), default="auto", help="""
    This allows to override the inferred dimensions in contexts that
    support this. This property has no effect when an axes is used
    as a frame axis.

    .. note::
        This property is experimental and may change at any point.
    """)

    face = Either(Auto, Enum("front", "back"))(default="auto", help="""
    The direction toward which the axis will face.

    .. note::
        This property is experimental and may change at any point.
    """)

    bounds = Either(Auto, Tuple(Float, Float), Tuple(Datetime, Datetime), help="""
    Bounds for the rendered axis. If unset, the axis will span the
    entire plot in the given dimension.
    """)

    ticker = Instance(Ticker, help="""
    A Ticker to use for computing locations of axis components.

    The property may also be passed a sequence of floating point numbers as
    a shorthand for creating and configuring a ``FixedTicker``, e.g. the
    following code

    .. code-block:: python

        from bokeh.plotting import figure

        p = figure()
        p.xaxis.ticker = [10, 20, 37.4]

    is equivalent to:

    .. code-block:: python

        from bokeh.plotting import figure
        from bokeh.models import FixedTicker

        p = figure()
        p.xaxis.ticker = FixedTicker(ticks=[10, 20, 37.4])

    """).accepts(Seq(Number), lambda ticks: FixedTicker(ticks=ticks))

    formatter = Instance(TickFormatter, help="""
    A ``TickFormatter`` to use for formatting the visual appearance
    of ticks.
    """)

    axis_label = Nullable(TextLike, help="""
    A text or LaTeX notation label for the axis, displayed parallel to the axis rule.
    """)

    axis_label_standoff = Int(default=5, help="""
    The distance in pixels that the axis labels should be offset
    from the tick labels or axis.
    """)

    axis_label_standoff_mode = Enum(AxisLabelStandoffMode, default="tick_labels", help="""
    The reference point for the distance of the ``axis_label_standoff``.
    """)

    axis_label_orientation = Either(Enum(LabelOrientation), Number)(default="parallel", help="""
    What direction the axis label text should be oriented. If a number
    is supplied, the angle of the text is measured from horizontal.
    """)

    axis_label_align = Enum(Align, default="center", help="""
    The alignment of axis label along the axis.
    """)

    axis_label_props = Include(ScalarTextProps, prefix="axis_label", help="""
    The {prop} of the axis label.
    """)

    _axis_label_text_font_size = Override(default="13px")

    _axis_label_text_font_style = Override(default="italic")

    axis_label_correction_policy = Enum(CorrectionPolicy, default="auto", help="""
    Operation on labels to keep them in the visible area if
    the label is too long and parts would be cut off.

    If ``"auto"`` is selected and ``major_label_orientation`` is ``"horizontal"``,
    ``"vertical"`` or a multiple of pi/2, the labels are corrected and kept in
    the visual area. For other angles the correction is not applied by default.
    Use ``"always"`` to keep all labels in the visual area and avoid cut offs.
    To deactivate the correction use ``"never"`` instead.

    .. note::

        The default behavior for rotated tick labels has changed in bokeh 4.0.0.
        To restore old behavior set the policy to "always".
    """)

    axis_label_padding = Padding(default=0, help="""
    Extra space between the text of the axis label and its box (border).

    .. note::
        This property is experimental and may change at any point.
    """)

    axis_label_border_radius = BorderRadius(default=0, help="""
    Allows the axis label's box to have rounded corners. For the best results,
    it should be used in combination with ``axis_label_padding``.

    .. note::
        This property is experimental and may change at any point.
    """)

    axis_label_background_fill_props = Include(ScalarFillProps, prefix="axis_label_background", help="""
    The {prop} of the axis label's box.
    """)

    _axis_label_background_fill_color = Override(default=None)

    axis_label_background_hatch_props = Include(ScalarHatchProps, prefix="axis_label_background", help="""
    The {prop} of the axis label's box.
    """)

    axis_label_border_props = Include(ScalarLineProps, prefix="axis_label_border", help="""
    The {prop} of the axis label's box.
    """)

    _axis_label_border_line_color = Override(default=None)

    major_label_standoff = Int(default=5, help="""
    The distance in pixels that the major tick labels should be
    offset from the associated ticks.
    """)

    major_label_orientation = Either(Enum(LabelOrientation), Number)(default="horizontal", help="""
    What direction the major label text should be oriented. If a number
    is supplied, the angle of the text is measured from horizontal.
    """)

    major_label_overrides = Dict(Either(Float, String), TextLike, default={}, help="""
    Provide explicit tick label values for specific tick locations that
    override normal formatting.
    """)

    major_label_policy = Instance(LabelingPolicy, default=InstanceDefault(AllLabels), help="""
    Allows to filter out labels, e.g. declutter labels to avoid overlap.
    """)

    major_label_props = Include(ScalarTextProps, prefix="major_label", help="""
    The {prop} of the major tick labels.
    """)

    _major_label_text_align = Override(default="center")

    _major_label_text_baseline = Override(default="alphabetic")

    _major_label_text_font_size = Override(default="11px")

    major_label_padding = Padding(default=0, help="""
    Extra space between the text of major tick labels and their boxes (border).

    .. note::
        This property is experimental and may change at any point.
    """)

    major_label_border_radius = BorderRadius(default=0, help="""
    Allows major tick labels' boxes to have rounded corners. For the best
    results, it should be used in combination with ``major_label_padding``.

    .. note::
        This property is experimental and may change at any point.
    """)

    major_label_background_fill_props = Include(ScalarFillProps, prefix="major_label_background", help="""
    The {prop} of the major tick labels' boxes.
    """)

    _major_label_background_fill_color = Override(default=None)

    major_label_background_hatch_props = Include(ScalarHatchProps, prefix="major_label_background", help="""
    The {prop} of the major tick labels' boxes.
    """)

    major_label_border_props = Include(ScalarLineProps, prefix="major_label_border", help="""
    The {prop} of the major tick labels' boxes.
    """)

    _major_label_border_line_color = Override(default=None)

    axis_props = Include(ScalarLineProps, prefix="axis", help="""
    The {prop} of the axis line.
    """)

    major_tick_props = Include(ScalarLineProps,prefix="major_tick", help="""
    The {prop} of the major ticks.
    """)

    major_tick_in = Int(default=2, help="""
    The distance in pixels that major ticks should extend into the
    main plot area.
    """)

    major_tick_out = Int(default=6, help="""
    The distance in pixels that major ticks should extend out of the
    main plot area.
    """)

    minor_tick_props = Include(ScalarLineProps, prefix="minor_tick", help="""
    The {prop} of the minor ticks.
    """)

    minor_tick_in = Int(default=0, help="""
    The distance in pixels that minor ticks should extend into the
    main plot area.
    """)

    minor_tick_out = Int(default=4, help="""
    The distance in pixels that major ticks should extend out of the
    main plot area.
    """)

    fixed_location = Either(Null, Float, Factor, help="""
    Set to specify a fixed coordinate location to draw the axis. The direction
    of ticks and major labels is determined by the side panel that the axis
    belongs to.

    .. note::
        Axes labels are suppressed when axes are positioned at fixed locations
        inside the central plot area.
    """)

    background_fill_props = Include(ScalarFillProps, prefix="background", help="""
    The {prop} of the axis background.
    """)

    background_hatch_props = Include(ScalarHatchProps, prefix="background", help="""
    The {prop} of the axis background.
    """)

    _background_fill_color = Override(default=None)

    # Hover visuals replace their regular counterparts when enabled. Lines are
    # hovered over when the pointer is within a few pixels of them, and labels
    # and the background when the pointer is in their boxes. Major ticks and
    # their labels are hovered over together, and together with corresponding
    # grid lines and ticks of other axes along the same dimension and using
    # the same ranges.

    hover_axis_props = Include(ScalarLineProps, prefix="hover_axis", help="""
    The {prop} of the axis line when hovered over.
    """)

    _hover_axis_line_color = Override(default=None)

    hover_major_tick_props = Include(ScalarLineProps, prefix="hover_major_tick", help="""
    The {prop} of the major ticks when hovered over.
    """)

    _hover_major_tick_line_color = Override(default=None)

    hover_minor_tick_props = Include(ScalarLineProps, prefix="hover_minor_tick", help="""
    The {prop} of the minor ticks when hovered over.
    """)

    _hover_minor_tick_line_color = Override(default=None)

    hover_major_label_props = Include(ScalarTextProps, prefix="hover_major_label", help="""
    The {prop} of the major tick labels when hovered over.
    """)

    _hover_major_label_text_color = Override(default=None)

    _hover_major_label_text_align = Override(default="center")

    _hover_major_label_text_baseline = Override(default="alphabetic")

    _hover_major_label_text_font_size = Override(default="11px")

    hover_major_label_background_fill_props = Include(ScalarFillProps, prefix="hover_major_label_background", help="""
    The {prop} of the major tick labels' boxes when hovered over.
    """)

    _hover_major_label_background_fill_color = Override(default=None)

    hover_major_label_background_hatch_props = Include(ScalarHatchProps, prefix="hover_major_label_background", help="""
    The {prop} of the major tick labels' boxes when hovered over.
    """)

    hover_major_label_border_props = Include(ScalarLineProps, prefix="hover_major_label_border", help="""
    The {prop} of the major tick labels' boxes when hovered over.
    """)

    _hover_major_label_border_line_color = Override(default=None)

    hover_axis_label_props = Include(ScalarTextProps, prefix="hover_axis_label", help="""
    The {prop} of the axis label when hovered over.
    """)

    _hover_axis_label_text_color = Override(default=None)

    _hover_axis_label_text_font_size = Override(default="13px")

    _hover_axis_label_text_font_style = Override(default="italic")

    hover_axis_label_background_fill_props = Include(ScalarFillProps, prefix="hover_axis_label_background", help="""
    The {prop} of the axis label's box when hovered over.
    """)

    _hover_axis_label_background_fill_color = Override(default=None)

    hover_axis_label_background_hatch_props = Include(ScalarHatchProps, prefix="hover_axis_label_background", help="""
    The {prop} of the axis label's box when hovered over.
    """)

    hover_axis_label_border_props = Include(ScalarLineProps, prefix="hover_axis_label_border", help="""
    The {prop} of the axis label's box when hovered over.
    """)

    _hover_axis_label_border_line_color = Override(default=None)

    hover_background_fill_props = Include(ScalarFillProps, prefix="hover_background", help="""
    The {prop} of the axis background when hovered over.
    """)

    _hover_background_fill_color = Override(default=None)

    hover_background_hatch_props = Include(ScalarHatchProps, prefix="hover_background", help="""
    The {prop} of the axis background when hovered over.
    """)

@abstract
class ContinuousAxis(Axis):
    ''' A base class for all numeric, non-categorical axes types.

    '''

class LinearAxis(ContinuousAxis):
    ''' An axis that picks nice numbers for tick locations on a
    linear scale. Configured with a ``BasicTickFormatter`` by default.

    '''

    _ticker = Override(Axis.ticker, default=InstanceDefault(BasicTicker))

    _formatter = Override(Axis.formatter, default=InstanceDefault(BasicTickFormatter))

class LogAxis(ContinuousAxis):
    ''' An axis that picks nice numbers for tick locations on a
    log scale. Configured with a ``LogTickFormatter`` by default.

    '''

    _ticker = Override(Axis.ticker, default=InstanceDefault(LogTicker))

    _formatter = Override(Axis.formatter, default=InstanceDefault(LogTickFormatter))

class CategoricalAxis(Axis):
    ''' An axis that displays ticks and labels for categorical ranges.

    The ``CategoricalAxis`` can handle factor ranges with up to two levels of
    nesting, including drawing a separator line between top-level groups of
    factors.

    '''

    _ticker = Override(Axis.ticker, default=InstanceDefault(CategoricalTicker))

    _formatter = Override(Axis.formatter, default=InstanceDefault(CategoricalTickFormatter))

    separator_props = Include(ScalarLineProps, prefix="separator", help="""
    The {prop} of the separator line between top-level categorical groups.

    This property always applies to factors in the outermost level of nesting.
    """)

    _separator_line_color = Override(default="lightgrey")
    _separator_line_width = Override(default=2)

    group_props = Include(ScalarTextProps, prefix="group", help="""
    The {prop} of the group categorical labels.

    This property always applies to factors in the outermost level of nesting.
    If the list of categorical factors is flat (i.e. no nesting) then this
    property has no effect.
    """)

    group_label_orientation = Either(Enum(LabelOrientation), Number, default="parallel", help="""
    What direction the group label text should be oriented.

    If a number is supplied, the angle of the text is measured from horizontal.

    This property always applies to factors in the outermost level of nesting.
    If the list of categorical factors is flat (i.e. no nesting) then this
    property has no effect.
    """)

    _group_text_font_size = Override(default="11px")
    _group_text_font_style = Override(default="bold")
    _group_text_color = Override(default="grey")

    subgroup_props = Include(ScalarTextProps, prefix="subgroup", help="""
    The {prop} of the subgroup categorical labels.

    This property always applies to factors in the middle level of nesting.
    If the list of categorical factors is has only zero or one levels of nesting,
    then this property has no effect.
    """)

    subgroup_label_orientation = Either(Enum(LabelOrientation), Number, default="parallel", help="""
    What direction the subgroup label text should be oriented.

    If a number is supplied, the angle of the text is measured from horizontal.

    This property always applies to factors in the middle level of nesting.
    If the list of categorical factors is has only zero or one levels of nesting,
    then this property has no effect.
    """)

    _subgroup_text_font_size = Override(default="11px")
    _subgroup_text_font_style = Override(default="bold")

class DatetimeAxis(LinearAxis):
    ''' A ``LinearAxis`` that picks nice numbers for tick locations on
    a datetime scale. Configured with a ``DatetimeTickFormatter`` by
    default.

    '''

    _ticker = Override(Axis.ticker, default=InstanceDefault(DatetimeTicker))

    _formatter = Override(Axis.formatter, default=CONTEXTUAL_DATETIME_FORMATTER)

class TimedeltaAxis(LinearAxis):
    ''' A ``LinearAxis`` that picks nice numbers for tick locations on
    a timedelta scale. Configured with a ``TimedeltaTickFormatter`` by
    default.

    '''

    _ticker = Override(Axis.ticker, default=InstanceDefault(TimedeltaTicker))

    _formatter = Override(Axis.formatter, default=CONTEXTUAL_TIMEDELTA_FORMATTER)

class MercatorAxis(LinearAxis):
    ''' An axis that picks nice numbers for tick locations on a
    Mercator scale. Configured with a ``MercatorTickFormatter`` by default.

    Args:
        dimension ('lat' or 'lon', optional) :
            Whether this axis will display latitude or longitude values.
            (default: 'lat')

    '''
    def __init__(self, dimension='lat', *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)

        # Just being careful. It would be defeat the purpose for anyone to actually
        # configure this axis with different kinds of tickers or formatters.
        if isinstance(self.ticker, MercatorTicker):
            self.ticker.dimension = dimension
        if isinstance(self.formatter, MercatorTickFormatter):
            self.formatter.dimension = dimension

    _ticker = Override(Axis.ticker, default=InstanceDefault(MercatorTicker))

    _formatter = Override(Axis.formatter, default=InstanceDefault(MercatorTickFormatter))

@abstract
class PolarAxis(GuideRenderer):
    """ A radial spoke or angular circumference with ticks and labels.

    Polar axes are drawn inside the frame. ``PolarMapping.padding`` reserves
    space for their labels. Ticks share the axis line style and have a fixed
    length of 5 pixels. Radial and angular label standoffs are 14 and 20 pixels.
    """

    ticker = Instance(Ticker, default=InstanceDefault(BasicTicker), help="""
    Ticker used to locate major ticks. A sequence of numbers is converted to
    a FixedTicker with those tick locations, for either coordinate dimension.
    """).accepts(Seq(Float), lambda ticks: FixedTicker(ticks=ticks))

    formatter = Instance(TickFormatter, default=InstanceDefault(BasicTickFormatter), help="""
    Formatter used for major tick labels.
    """)

    major_label_overrides = Dict(Either(Float, String), TextLike, default={}, help="""
    Explicit labels that override the formatter at specific tick values.
    """)

    axis_props = Include(ScalarLineProps, prefix="axis", help="""
    Appearance of the axis and its ticks.
    """)

    major_label_props = Include(ScalarTextProps, prefix="major_label", help="""
    Appearance of tick labels.
    """)

    _major_label_text_font_size = Override(default="10px")
    _major_label_text_align = Override(default="center")
    _major_label_text_baseline = Override(default="middle")

class RadialAxis(PolarAxis):
    """ A radial spoke with ticks and labels. """

class AngularAxis(PolarAxis):
    """ An angular circumference with ticks and labels.

    Label overrides use wrapped angles when ``wrap_labels`` is True.
    """

    wrap_labels = Bool(True, help="""
    Whether angular tick labels wrap into a single revolution starting at zero.
    Tick positions still use the unwrapped angular range.
    """)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
