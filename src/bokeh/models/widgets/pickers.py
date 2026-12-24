#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Various kinds of date, time and date/time picker widgets, and a calendar.

"""

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

import datetime as dt
from typing import Any

from ...core.enums import CalendarPosition, DayOfWeek, Month
from ...core.has_props import HasProps, abstract
from ...core.property.color import Color
from ...core.property.container import List, NonEmpty, Seq, Tuple
from ...core.property.datetime import Date, Datetime, Time
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.instance import Instance
from ...core.property.nullable import Nullable
from ...core.property.numeric import Positive
from ...core.property.override import Override
from ...core.property.primitive import Bool, Int, String
from ...core.property.required import Required
from ...core.validation import error
from ...core.validation.errors import (
    CALENDAR_INVALID_MONTH,
    CALENDAR_SELECTION_MISMATCH,
)
from ...model import Model
from .inputs import InputWidget
from .widget import Widget

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "Calendar",
    "DateDifference",
    "DateFilter",
    "DateIntersection",
    "DateInversion",
    "DateMarker",
    "DatePicker",
    "DateRangePicker",
    "DateUnion",
    "Dates",
    "DatetimePicker",
    "DatetimeRangePicker",
    "DaysOfWeek",
    "Months",
    "MultipleDatePicker",
    "MultipleDatetimePicker",
    "TimePicker",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class PickerBase(InputWidget):
    """ Base class for various kinds of picker widgets. """

    position = Enum(CalendarPosition, default="auto", help="""
    Where the calendar is rendered relative to the input when ``inline`` is False.
    """)

    inline = Bool(default=False, help="""
    Whether the calendar should be displayed inline.
    """)

@abstract
class TimeCommon(HasProps):
    """ Common properties for time-like picker widgets. """

    hour_increment = Positive(Int)(default=1, help="""
    Defines the granularity of hour value incremements in the UI.
    """)

    minute_increment = Positive(Int)(default=1, help="""
    Defines the granularity of minute value incremements in the UI.
    """)

    second_increment = Positive(Int)(default=1, help="""
    Defines the granularity of second value incremements in the UI.
    """)

    seconds = Bool(default=False, help="""
    Allows to select seconds. By default only hours and minutes are
    selectable, and AM/PM depending on ``clock`` option.
    """)

    clock = Enum("12h", "24h", default="24h", help="""
    Whether to use 12 hour or 24 hour clock.
    """)

class TimePicker(PickerBase, TimeCommon):
    """ Widget for picking time. """

    value = Nullable(Time, default=None, help="""
    The initial or picked time.
    """)

    time_format = String(default="H:i", help="""
    Formatting specification for the display of the picked date.

    +---+------------------------------------+------------+
    | H | Hours (24 hours)                   | 00 to 23   |
    | h | Hours                              | 1 to 12    |
    | G | Hours, 2 digits with leading zeros | 1 to 12    |
    | i | Minutes                            | 00 to 59   |
    | S | Seconds, 2 digits                  | 00 to 59   |
    | s | Seconds                            | 0, 1 to 59 |
    | K | AM/PM                              | AM or PM   |
    +---+------------------------------------+------------+

    See also https://flatpickr.js.org/formatting/#date-formatting-tokens.
    """)

    min_time = Nullable(Time)(default=None, help="""
    Optional earliest allowable time.
    """)

    max_time = Nullable(Time)(default=None, help="""
    Optional latest allowable time.
    """)

@abstract
class DateFilter(Model):
    """ A set of days, e.g. days that can be selected in a calendar.

    Filters can be combined with ``&`` (days in both), ``|`` (days in either),
    ``-`` (days in the first, but not in the second) and ``~`` (days not in
    a filter), e.g. ``DaysOfWeek(["saturday", "sunday"]) | Dates(holidays)``.

    """

    def __invert__(self) -> DateFilter:
        return DateInversion(operand=self)

    def __and__(self, other: DateFilter) -> DateFilter:
        return DateIntersection(operands=[self, other])

    def __or__(self, other: DateFilter) -> DateFilter:
        return DateUnion(operands=[self, other])

    def __sub__(self, other: DateFilter) -> DateFilter:
        return DateDifference(operands=[self, other])

class Dates(DateFilter):
    """ Given days and ranges of days. """

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        if len(args) == 1 and "dates" not in kwargs:
            kwargs["dates"] = args[0]
            args = ()
        super().__init__(*args, **kwargs)

    dates = Seq(Either(Date, Tuple(Date, Date)), default=[], help="""
    A sequence of dates or ``(start, end)`` date ranges (both ends included).
    """)

class DaysOfWeek(DateFilter):
    """ Given days of the week, by names or by ISO 8601 numbers (1 is Monday). """

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        if len(args) == 1 and "days" not in kwargs:
            kwargs["days"] = args[0]
            args = ()
        super().__init__(*args, **kwargs)

    days = Seq(Either(Enum(DayOfWeek), Enum(1, 2, 3, 4, 5, 6, 7)), default=[], help="""
    A sequence of days of the week, given by names, e.g. ``["saturday", "sunday"]``,
    or by numbers like in ISO 8601, from 1 (Monday) to 7 (Sunday).
    """)

class Months(DateFilter):
    """ Given months of any year, by names or by numbers (1 is January). """

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        if len(args) == 1 and "months" not in kwargs:
            kwargs["months"] = args[0]
            args = ()
        super().__init__(*args, **kwargs)

    months = Seq(Either(Enum(Month), Enum(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)), default=[], help="""
    A sequence of months, given by names, e.g. ``["june", "july"]``, or by numbers
    like in ISO 8601, from 1 (January) to 12 (December).
    """)

class DateInversion(DateFilter):
    """ Days not in a filter. """

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    operand = Required(Instance(DateFilter), help="""
    The filter to invert.
    """)

@abstract
class CompositeDateFilter(DateFilter):
    """ Base class of filters combining other filters. """

    operands = Required(NonEmpty(Seq(Instance(DateFilter))), help="""
    The filters to combine.
    """)

class DateIntersection(CompositeDateFilter):
    """ Days in all filters. """

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

class DateUnion(CompositeDateFilter):
    """ Days in any of filters. """

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

class DateDifference(CompositeDateFilter):
    """ Days in the first filter, but not in any of the others. """

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

class DateMarker(Model):
    """ Marks dates in calendars of date pickers, e.g. holidays or deadlines.

    Marked dates show a dot in the marker's color and its label as a tooltip.
    They can still be selected, unless also disabled.

    """

    dates = Seq(Either(Date, Tuple(Date, Date)), default=[], help="""
    A sequence of dates or ``(start, end)`` date ranges to mark.
    """)

    label = Nullable(String, default=None, help="""
    A description of marked dates, e.g. the name of a holiday. It's shown as
    a tooltip and is available to assistive technologies.
    """)

    color = Nullable(Color, default=None, help="""
    The color of the marker. If not given, the theme's primary color is used.
    """)

    css_classes = Seq(String, default=[], help="""
    CSS classes added to marked days, e.g. to style them with the picker's
    ``stylesheets``.
    """)

@abstract
class CalendarCommon(HasProps):
    """ Common properties of widgets showing a calendar. """

    disabled_dates = Nullable(List(Either(Date, Tuple(Date, Date))), default=None, help="""
    A list of dates of ``(start, end)`` date ranges to make unavailable for
    selection. All other dates will be available.

    .. note::
        Only one of ``disabled_dates`` and ``enabled_dates`` should be specified.
    """)

    enabled_dates = Nullable(List(Either(Date, Tuple(Date, Date))), default=None, help="""
    A list of dates of ``(start, end)`` date ranges to make available for
    selection. All other dates will be unavailable.

    .. note::
        Only one of ``disabled_dates`` and ``enabled_dates`` should be specified.
    """)

    allowed_dates = Nullable(Instance(DateFilter), default=None, help="""
    Days that can be selected, e.g. ``~DaysOfWeek(["saturday", "sunday"])``.

    It's combined with other properties that limit which days can be selected
    (``min_date``, ``max_date``, ``disabled_dates`` and ``enabled_dates``),
    i.e. a day can be selected only if all of them allow it.
    """)

    markers = Seq(Instance(DateMarker), default=[], help="""
    A sequence of markers of dates, e.g. holidays or deadlines.
    """)

    first_day_of_week = Either(Enum(DayOfWeek), Enum(1, 2, 3, 4, 5, 6, 7), default="monday", help="""
    The day weeks start on in the calendar, given by its name, e.g. ``"sunday"``,
    or by its number like in ISO 8601, from 1 (Monday) to 7 (Sunday).
    """)

    week_numbers = Bool(default=False, help="""
    Whether to show week numbers in front of weeks in the calendar.

    Weeks are numbered according to ISO 8601, i.e. the first week of a year
    is the week with the year's first Thursday. If weeks don't start on
    Monday, a week is numbered by its Thursday.
    """)

@abstract
class DateCommon(CalendarCommon):
    """ Common properties for date-like picker widgets. """

    date_format = String(default="Y-m-d", help="""
    Formatting specification for the display of the picked date.

    +---+-----------------------------------------------------------+-----------------------------------------+
    | d | Day of the month, 2 digits with leading zeros             | 01 to 31                                |
    | D | A textual representation of a day                         | Mon through Sun                         |
    | l | A full textual representation of the day of the week      | Sunday through Saturday                 |
    | j | Day of the month without leading zeros                    | 1 to 31                                 |
    | J | Day of the month without leading zeros and ordinal suffix | 1st, 2nd, to 31st                       |
    | w | Numeric representation of the day of the week             | 0 (for Sunday) through 6 (for Saturday) |
    | W | Numeric representation of the week                        | 0 through 52                            |
    | F | A full textual representation of a month                  | January through December                |
    | m | Numeric representation of a month, with leading zero      | 01 through 12                           |
    | n | Numeric representation of a month, without leading zeros  | 1 through 12                            |
    | M | A short textual representation of a month                 | Jan through Dec                         |
    | U | The number of seconds since the Unix Epoch                | 1413704993                              |
    | y | A two digit representation of a year                      | 99 or 03                                |
    | Y | A full numeric representation of a year, 4 digits         | 1999 or 2003                            |
    | Z | ISO Date format                                           | 2017-03-04T01:23:43.000Z                |
    +---+-----------------------------------------------------------+-----------------------------------------+

    See also https://flatpickr.js.org/formatting/#date-formatting-tokens.
    """)

@abstract
class BaseDatePicker(PickerBase, DateCommon):
    """ Bases for various calendar-based date picker widgets.

    """

    min_date = Nullable(Date, default=None, help="""
    Optional earliest allowable date.
    """)

    max_date = Nullable(Date, default=None, help="""
    Optional latest allowable date.
    """)

class DatePicker(BaseDatePicker):
    """ Calendar-based date picker widget.

    """

    value = Nullable(Date, default=None, help="""
    The initial or picked date.
    """)

class DateRangePicker(BaseDatePicker):
    """ Calendar-based picker of date ranges. """

    value = Nullable(Tuple(Date, Date), default=None, help="""
    The initial or picked date range.
    """)

    range_dates = Either(Enum("allowed", "any"), Instance(DateFilter), default="allowed", help="""
    Which days a range can include:

    * ``"allowed"``: only days that can be selected, i.e. a range can't span
      days that can't be selected,
    * ``"any"``: any days, i.e. only ends of a range must be days that can be
      selected (e.g. flights on days when there are flights),
    * a filter: days of the filter (and ends must be days that can be selected),
      e.g. weekends can be within a range of vacation days, but not holidays.

    After the start of a range is picked, days that the range can't reach are
    shown as disabled.
    """)

class MultipleDatePicker(BaseDatePicker):
    """ Calendar-based picker of dates. """

    value = List(Date, default=[], help="""
    The initial or picked dates.
    """)

    separator = String(default=", ", help="""
    The separator between displayed dates.
    """)

@abstract
class BaseDatetimePicker(PickerBase, DateCommon, TimeCommon):
    """ Bases for various calendar-based datetime picker widgets.

    """

    min_date = Nullable(Either(Datetime, Date), default=None, help="""
    Optional earliest allowable date and time.
    """)

    max_date = Nullable(Either(Datetime, Date), default=None, help="""
    Optional latest allowable date and time.
    """)

    _date_format = Override(DateCommon.date_format, default="Y-m-d H:i")

class DatetimePicker(BaseDatetimePicker):
    """ Calendar-based date and time picker widget.

    """

    value = Nullable(Datetime, default=None, help="""
    The initial or picked date and time.
    """)

class DatetimeRangePicker(BaseDatetimePicker):
    """ Calendar-based picker of date and time ranges. """

    value = Nullable(Tuple(Datetime, Datetime), default=None, help="""
    The initial or picked date and time range.
    """)

    range_dates = Either(Enum("allowed", "any"), Instance(DateFilter), default="allowed", help="""
    Which days a range can include:

    * ``"allowed"``: only days that can be selected, i.e. a range can't span
      days that can't be selected,
    * ``"any"``: any days, i.e. only ends of a range must be days that can be
      selected (e.g. flights on days when there are flights),
    * a filter: days of the filter (and ends must be days that can be selected),
      e.g. weekends can be within a range of vacation days, but not holidays.

    After the start of a range is picked, days that the range can't reach are
    shown as disabled.
    """)

class MultipleDatetimePicker(BaseDatetimePicker):
    """ Calendar-based picker of dates and times. """

    value = List(Datetime, default=[], help="""
    The initial or picked dates and times.
    """)

    separator = String(default=", ", help="""
    The separator between displayed dates and times.
    """)

class Calendar(Widget, CalendarCommon, TimeCommon):
    """ A calendar for selecting days, multiple days, a range of days or multiple
    ranges of days, optionally with times.

    Unlike date pickers, a calendar is always shown and isn't an input widget,
    i.e. it doesn't have a text input. Clicks on days, including days that can't
    be selected, are announced with :class:`~bokeh.events.DayClick` events.

    """

    # explicit __init__ to support Init signatures
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)

    mode = Enum("single", "multiple", "range", "ranges", default="single", help="""
    How days are selected:

    * ``"single"``: a single day,
    * ``"multiple"``: any number of days, where clicking a day toggles it,
    * ``"range"``: a range of days, picked by clicking both of its ends or by
      dragging from one end to the other,
    * ``"ranges"``: any number of ranges, picked like in ``"range"`` mode, where
      overlapping ranges are merged and clicking a day within a range removes it.
    """)

    selection = List(Either(Datetime, Tuple(Datetime, Datetime)), default=[], help="""
    Selected days or ranges of days, depending on ``mode``.

    Items are days in ``"single"`` and ``"multiple"`` modes, and ``(start, end)``
    ranges in ``"range"`` and ``"ranges"`` modes, where a day is equivalent to
    a single day range. With ``time`` enabled, items are dates with times, e.g.
    ``"2024-03-15T09:30:00"``, otherwise just dates, e.g. ``"2024-03-15"``.
    """)

    month = Nullable(Tuple(Int, Int), default=None, help="""
    The shown month as a ``(year, month)`` pair, where months are numbered from 1.

    The calendar shows this month initially (by default the month of the first
    selected day, or the current month) and updates it when the user navigates
    to another month. Setting this property navigates the calendar.
    """)

    time = Bool(default=False, help="""
    Whether to show editors of times of selected days.

    The editors edit times of the most recently picked day or range (``From``
    and ``To`` times for ranges), or of the next picked one.
    """)

    min_date = Nullable(Date, default=None, help="""
    Optional earliest allowable date.
    """)

    max_date = Nullable(Date, default=None, help="""
    Optional latest allowable date.
    """)

    range_dates = Either(Enum("allowed", "any"), Instance(DateFilter), default="allowed", help="""
    In range modes, which days a range can include:

    * ``"allowed"``: only days that can be selected, i.e. a range can't span
      days that can't be selected,
    * ``"any"``: any days, i.e. only ends of a range must be days that can be
      selected (e.g. flights on days when there are flights),
    * a filter: days of the filter (and ends must be days that can be selected),
      e.g. weekends can be within a range of vacation days, but not holidays.

    After the start of a range is picked, days that the range can't reach are
    shown as disabled.
    """)

    @error(CALENDAR_SELECTION_MISMATCH)
    def _check_selection(self) -> str | None:
        is_range = [isinstance(item, tuple) for item in self.selection]
        if self.mode in ("single", "multiple") and any(is_range):
            return f"{self!s} with mode={self.mode!r} can only select days, not ranges"
        if self.mode in ("single", "range") and len(self.selection) > 1:
            return f"{self!s} with mode={self.mode!r} can select at most one item, got {len(self.selection)}"
        for item in self.selection:
            if isinstance(item, tuple):
                start, end = (_to_datetime(value) for value in item)
                if start > end:
                    return f"{self!s} has a range ending before it starts: {item!r}"
        return None

    @error(CALENDAR_INVALID_MONTH)
    def _check_month(self) -> str | None:
        if self.month is not None:
            _, month = self.month
            if not 1 <= month <= 12:
                return f"{self!s} with month={self.month!r}"
        return None

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _to_datetime(value: str | float | dt.date) -> dt.datetime:
    """ Converts a value of a ``Datetime`` property, for comparisons. """
    if isinstance(value, dt.datetime):
        return value.replace(tzinfo=None)
    elif isinstance(value, dt.date):
        return dt.datetime.combine(value, dt.time())
    elif isinstance(value, str):
        return dt.datetime.fromisoformat(value).replace(tzinfo=None)
    else:
        return dt.datetime(1970, 1, 1) + dt.timedelta(milliseconds=value)

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
