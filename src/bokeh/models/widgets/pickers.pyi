#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import Literal, Sequence, TypedDict, Unpack

from ..._types import (
    Color,
    Date,
    Datetime,
    Positive,
    Time,
)
from ...core.enums import (
    CalendarPositionType as CalendarPosition,
    DayOfWeekType as DayOfWeek,
)
from ...core.has_props import HasProps
from ...model.model import Model, _ModelInit
from .inputs import InputWidget, _InputWidgetInit
from .widget import Widget, _WidgetInit

class _PickerBaseInit(_InputWidgetInit, total=False):
    position: CalendarPosition
    inline: bool

class PickerBase(InputWidget):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_PickerBaseInit]) -> None: ...

    position: CalendarPosition = ...
    inline: bool = ...

class _TimeCommonInit(TypedDict, total=False):
    hour_increment: Positive[int]
    minute_increment: Positive[int]
    second_increment: Positive[int]
    seconds: bool
    clock: Literal["12h", "24h"]

class TimeCommon(HasProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_TimeCommonInit]) -> None: ...

    hour_increment: Positive[int] = ...
    minute_increment: Positive[int] = ...
    second_increment: Positive[int] = ...
    seconds: bool = ...
    clock: Literal["12h", "24h"] = ...

class _TimePickerInit(_PickerBaseInit, _TimeCommonInit, total=False):
    value: Time | None
    time_format: str
    min_time: Time | None
    max_time: Time | None

class TimePicker(PickerBase, TimeCommon):
    def __init__(self, **kwargs: Unpack[_TimePickerInit]) -> None: ...

    value: Time | None = ...
    time_format: str = ...
    min_time: Time | None = ...
    max_time: Time | None = ...

class _DateMarkerInit(_ModelInit, total=False):
    dates: Sequence[Date | tuple[Date, Date]]
    label: str | None
    color: Color | None
    css_classes: Sequence[str]

class DateMarker(Model):
    def __init__(self, **kwargs: Unpack[_DateMarkerInit]) -> None: ...

    dates: Sequence[Date | tuple[Date, Date]] = ...
    label: str | None = ...
    color: Color | None = ...
    css_classes: Sequence[str] = ...

type WeekdayNumber = Literal[1, 2, 3, 4, 5, 6, 7]

class _CalendarCommonInit(TypedDict, total=False):
    disabled_dates: list[Date | tuple[Date, Date]] | None
    enabled_dates: list[Date | tuple[Date, Date]] | None
    markers: Sequence[DateMarker]
    first_day_of_week: DayOfWeek | WeekdayNumber
    week_numbers: bool

class CalendarCommon(HasProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_CalendarCommonInit]) -> None: ...

    disabled_dates: list[Date | tuple[Date, Date]] | None = ...
    enabled_dates: list[Date | tuple[Date, Date]] | None = ...
    markers: Sequence[DateMarker] = ...
    first_day_of_week: DayOfWeek | WeekdayNumber = ...
    week_numbers: bool = ...

class _DateCommonInit(_CalendarCommonInit, total=False):
    date_format: str

class DateCommon(CalendarCommon):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_DateCommonInit]) -> None: ...

    date_format: str = ...

class _BaseDatePickerInit(_PickerBaseInit, _DateCommonInit, total=False):
    min_date: Date | None
    max_date: Date | None

class BaseDatePicker(PickerBase, DateCommon):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_BaseDatePickerInit]) -> None: ...

    min_date: Date | None = ...
    max_date: Date | None = ...

class _DatePickerInit(_BaseDatePickerInit, total=False):
    value: Date | None

class DatePicker(BaseDatePicker):
    def __init__(self, **kwargs: Unpack[_DatePickerInit]) -> None: ...

    value: Date | None = ...

class _DateRangePickerInit(_BaseDatePickerInit, total=False):
    value: tuple[Date, Date] | None

class DateRangePicker(BaseDatePicker):
    def __init__(self, **kwargs: Unpack[_DateRangePickerInit]) -> None: ...

    value: tuple[Date, Date] | None = ...

class _MultipleDatePickerInit(_BaseDatePickerInit, total=False):
    value: list[Date]
    separator: str

class MultipleDatePicker(BaseDatePicker):
    def __init__(self, **kwargs: Unpack[_MultipleDatePickerInit]) -> None: ...

    value: list[Date] = ...
    separator: str = ...

class _BaseDatetimePickerInit(_PickerBaseInit, _DateCommonInit, _TimeCommonInit, total=False):
    min_date: Datetime | Date | None
    max_date: Datetime | Date | None

class BaseDatetimePicker(PickerBase, DateCommon, TimeCommon):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_BaseDatetimePickerInit]) -> None: ...

    min_date: Datetime | Date | None = ...
    max_date: Datetime | Date | None = ...

class _DatetimePickerInit(_BaseDatetimePickerInit, total=False):
    value: Datetime | None

class DatetimePicker(BaseDatetimePicker):
    def __init__(self, **kwargs: Unpack[_DatetimePickerInit]) -> None: ...

    value: Datetime | None = ...

class _DatetimeRangePickerInit(_BaseDatetimePickerInit, total=False):
    value: tuple[Datetime, Datetime] | None

class DatetimeRangePicker(BaseDatetimePicker):
    def __init__(self, **kwargs: Unpack[_DatetimeRangePickerInit]) -> None: ...

    value: tuple[Datetime, Datetime] | None = ...

class _MultipleDatetimePickerInit(_BaseDatetimePickerInit, total=False):
    value: list[Datetime]
    separator: str

class MultipleDatetimePicker(BaseDatetimePicker):
    def __init__(self, **kwargs: Unpack[_MultipleDatetimePickerInit]) -> None: ...

    value: list[Datetime] = ...
    separator: str = ...

class _CalendarInit(_WidgetInit, _CalendarCommonInit, _TimeCommonInit, total=False):
    mode: Literal["single", "multiple", "range", "ranges"]
    selection: list[Datetime | tuple[Datetime, Datetime]]
    month: tuple[int, int] | None
    time: bool
    min_date: Date | None
    max_date: Date | None

class Calendar(Widget, CalendarCommon, TimeCommon):
    def __init__(self, **kwargs: Unpack[_CalendarInit]) -> None: ...

    mode: Literal["single", "multiple", "range", "ranges"] = ...
    selection: list[Datetime | tuple[Datetime, Datetime]] = ...
    month: tuple[int, int] | None = ...
    time: bool = ...
    min_date: Date | None = ...
    max_date: Date | None = ...
