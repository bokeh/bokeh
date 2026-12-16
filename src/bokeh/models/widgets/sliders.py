#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Various kinds of slider widgets.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportAttributeAccessIssue=false, reportAssignmentType=false, reportGeneralTypeIssues=false, reportOperatorIssue=false, reportReturnType=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

import numbers
from datetime import UTC, date, datetime
from typing import Any

from ...core.enums import Orientation, SliderAppearance
from ...core.has_props import abstract
from ...core.property.container import Seq, Tuple
from ...core.property.datetime import Datetime
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.instance import Instance
from ...core.property.nullable import Nullable
from ...core.property.numeric import Percent, Positive
from ...core.property.override import Override
from ...core.property.primitive import (
    Bool,
    Int,
    Number,
    String,
)
from ...core.property.required import Required
from ...core.property.string import MathString
from ...core.validation import error
from ...core.validation.errors import EQUAL_SLIDER_START_END
from ..formatters import TickFormatter
from .widget import Widget

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'AbstractSlider',
    'CategoricalSlider',
    'DateRangeSlider',
    'DateSlider',
    'DatetimeRangeSlider',
    'MultiValuedSlider',
    'RangeSlider',
    'Slider',
)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

@abstract
class AbstractSlider(Widget):
    """ Base class for all slider widgets.

    """

    _committed_callback_properties = frozenset({"value"})

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    # TODO value = Required(GenericType, help="""
    # Initial or selected range.
    # """)

    orientation = Enum(Orientation, help="""
    Orient the slider either horizontally (default) or vertically.
    """)

    title = Nullable(MathString, default="", help="""
    The slider's label (supports :ref:`math text <ug_styling_mathtext>`).
    """)

    show_value = Bool(default=True, help="""
    Whether or not show slider's value.
    """)

    tooltips = Bool(default=True, help="""
    Display the slider's current value in a tooltip.
    """)

    appearance = Enum(SliderAppearance, default="normal", help="""
    Stealth appearance doesn't include visible handles.
    """)

    step_multiplier = Positive(Int, default=5, help="""
    The number of steps by which ``PageUp`` and ``PageDown`` keys move a handle.

    For sliders without a ``step`` (i.e. continuous sliders), a step is given
    by ``default_step``.
    """)

    default_step = Positive(Percent, default=0.05, help="""
    The fraction of the slider's range by which arrow keys move a handle of
    a slider without a ``step`` (i.e. a continuous slider).

    This doesn't restrict values of such sliders, which remain continuous
    when interacting with a pointer.
    """)

    acceleration_interval = Positive(Int, default=10, help="""
    The number of auto-repeated key presses (when holding a key), after which
    the step, by which arrow, ``PageUp`` and ``PageDown`` keys move a handle,
    doubles (up to ``acceleration_max``).
    """)

    acceleration_max = Positive(Int, default=8, help="""
    The maximum multiplier of the step when holding a key (see
    ``acceleration_interval``). Use ``1`` to disable acceleration.
    """)

    @error(EQUAL_SLIDER_START_END)
    def _check_missing_dimension(self):
        if hasattr(self, 'start') and hasattr(self, 'end'):
            if self.start == self.end:
                return f"{self!s} with title {self.title!s}"

@abstract
class NumericalSlider(AbstractSlider):
    """ Base class for numerical sliders. """

    format = Either(String, Instance(TickFormatter), help="""
    The format of displayed values, i.e. the value next to the title, tooltips
    and the text announced by screen readers.

    This can be either a format string or a tick formatter. Format strings use
    the formats of :class:`~bokeh.models.NumeralTickFormatter` for numerical
    sliders (e.g. ``"0[.]00"``) and ``strftime`` formats of
    :class:`~bokeh.models.DatetimeTickFormatter` for date and datetime sliders
    (e.g. ``"%d %b %Y"``).
    """)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class CategoricalSlider(AbstractSlider):
    """ Discrete slider allowing selection from a collection of values. """

    categories = Required(Seq(String), help="""
    A collection of categories to choose from.
    """)

    value = Required(String, help="""
    Initial or selected value.
    """)

class Slider(NumericalSlider):
    """ Slider-based number selection widget. """

    start = Required(Number, help="""
    The minimum allowable value.
    """)

    end = Required(Number, help="""
    The maximum allowable value.
    """)

    value = Required(Number, help="""
    Initial or selected value.
    """)

    step = Nullable(Positive(Number), default=1, help="""
    The step between consecutive values for discrete sliders. If ``None``,
    then the slider becomes a continuous slider and any value between
    ``start`` and ``end`` can be picked.
    """)

    _format = Override(NumericalSlider.format, default="0[.]00")

class RangeSlider(NumericalSlider):
    """ Range-slider based number range selection widget. """

    value = Required(Tuple(Number, Number), help="""
    Initial or selected range.
    """)

    start = Required(Number, help="""
    The minimum allowable value.
    """)

    end = Required(Number, help="""
    The maximum allowable value.
    """)

    step = Number(default=1, help="""
    The step between consecutive values.
    """)

    _format = Override(NumericalSlider.format, default="0[.]00")

class MultiValuedSlider(NumericalSlider):
    """ Slider that allows selection of multiple values. """

    # TODO value = Override(Required(Seq(Float)), ...)
    value = Required(Seq(Number), help="""
    Initial or selected values.
    """)

    start = Required(Number, help="""
    The minimum allowable value.
    """)

    end = Required(Number, help="""
    The maximum allowable value.
    """)

    step = Number(default=1, help="""
    The step between consecutive values.
    """)

    _format = Override(NumericalSlider.format, default="0[.]00")

class DateSlider(NumericalSlider):
    """ Slider-based date selection widget. """

    @property
    def value_as_datetime(self) -> datetime | None:
        ''' Convenience property to retrieve the value as a datetime object.

        Added in version 2.0
        '''
        if self.value is None:
            return None

        if isinstance(self.value, numbers.Number):
            return datetime.fromtimestamp(self.value / 1000, tz=UTC)

        return self.value

    @property
    def value_as_date(self) -> date | None:
        ''' Convenience property to retrieve the value as a date object.

        Added in version 2.0
        '''
        if self.value is None:
            return None

        if isinstance(self.value, numbers.Number):
            dt = datetime.fromtimestamp(self.value / 1000, tz=UTC)
            return date(*dt.timetuple()[:3])

        return self.value

    value = Required(Datetime, help="""
    Initial or selected value.
    """)

    start = Required(Datetime, help="""
    The minimum allowable value.
    """)

    end = Required(Datetime, help="""
    The maximum allowable value.
    """)

    step = Int(default=1, help="""
    The step between consecutive values, in units of days.
    """)

    _format = Override(NumericalSlider.format, default="%d %b %Y")

class DateRangeSlider(NumericalSlider):
    """ Slider-based date range selection widget. """

    @property
    def value_as_datetime(self) -> tuple[datetime, datetime] | None:
        ''' Convenience property to retrieve the value tuple as a tuple of
        datetime objects.

        Added in version 1.1
        '''
        if self.value is None:
            return None
        v1, v2 = self.value
        if isinstance(v1, numbers.Number):
            d1 = datetime.fromtimestamp(v1 / 1000, tz=UTC)
        else:
            d1 = v1
        if isinstance(v2, numbers.Number):
            d2 = datetime.fromtimestamp(v2 / 1000, tz=UTC)
        else:
            d2 = v2
        return d1, d2

    @property
    def value_as_date(self) -> tuple[date, date] | None:
        ''' Convenience property to retrieve the value tuple as a tuple of
        date objects.

        Added in version 1.1
        '''
        if self.value is None:
            return None
        v1, v2 = self.value
        if isinstance(v1, numbers.Number):
            dt = datetime.fromtimestamp(v1 / 1000, tz=UTC)
            d1 = date(*dt.timetuple()[:3])
        else:
            d1 = v1
        if isinstance(v2, numbers.Number):
            dt = datetime.fromtimestamp(v2 / 1000, tz=UTC)
            d2 = date(*dt.timetuple()[:3])
        else:
            d2 = v2
        return d1, d2

    value = Required(Tuple(Datetime, Datetime), help="""
    Initial or selected range.
    """)

    start = Required(Datetime, help="""
    The minimum allowable value.
    """)

    end = Required(Datetime, help="""
    The maximum allowable value.
    """)

    step = Int(default=1, help="""
    The step between consecutive values, in units of days.
    """)

    _format = Override(NumericalSlider.format, default="%d %b %Y")

class DatetimeRangeSlider(NumericalSlider):
    """ Slider-based datetime range selection widget. """

    @property
    def value_as_datetime(self) -> tuple[datetime, datetime] | None:
        ''' Convenience property to retrieve the value tuple as a tuple of
        datetime objects.
        '''
        if self.value is None:
            return None
        v1, v2 = self.value
        if isinstance(v1, numbers.Number):
            d1 = datetime.fromtimestamp(v1 / 1000, tz=UTC)
        else:
            d1 = v1
        if isinstance(v2, numbers.Number):
            d2 = datetime.fromtimestamp(v2 / 1000, tz=UTC)
        else:
            d2 = v2
        return d1, d2

    value = Required(Tuple(Datetime, Datetime), help="""
    Initial or selected range.
    """)

    start = Required(Datetime, help="""
    The minimum allowable value.
    """)

    end = Required(Datetime, help="""
    The maximum allowable value.
    """)

    step = Int(default=3_600_000, help="""
    The step between consecutive values, in units of milliseconds.
    Default is one hour.
    """)

    # TODO step_unit = Enum("hour", ...)(default="hour")

    _format = Override(NumericalSlider.format, default="%d %b %Y %H:%M:%S")

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
