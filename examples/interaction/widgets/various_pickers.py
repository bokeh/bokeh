''' A showcase of inline date and time pickers in various configurations, e.g.
with a value, constraints on dates or times, custom formats, a 12-hour clock,
or disabled.

'''
from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import (
    CustomJS,
    DateMarker,
    DatePicker,
    DateRangePicker,
    DatetimePicker,
    DatetimeRangePicker,
    Div,
    GridBox,
    InputWidget,
    MultipleDatePicker,
    MultipleDatetimePicker,
    TimePicker,
    UIElement,
)

WIDTH = 300
NCOLS = 3

def group(name: str, *widgets: InputWidget) -> UIElement:
    for widget in widgets:
        widget.update(width=WIDTH, inline=True)
    grid = GridBox(children=[(widget, i // NCOLS, i % NCOLS) for i, widget in enumerate(widgets)], spacing=16)
    return column(Div(text=f"<h3>{name}</h3>"), grid)

weekends = (("2024-03-02", "2024-03-03"), ("2024-03-09", "2024-03-10"), ("2024-03-16", "2024-03-17"), ("2024-03-23", "2024-03-24"), ("2024-03-30", "2024-03-31"))

groups = [
    group("DatePicker",
        DatePicker(title="Date:"),
        DatePicker(title="Date with value:", value="2024-03-15"),
        DatePicker(title="Date within March 11-22, 2024:", value="2024-03-15", min_date="2024-03-11", max_date="2024-03-22"),
        DatePicker(title="Date without weekends:", value="2024-03-15", disabled_dates=list(weekends)),
        DatePicker(title="Date only on Mondays:", value="2024-03-11", enabled_dates=["2024-03-04", "2024-03-11", "2024-03-18", "2024-03-25"]),
        DatePicker(
            title="Date with markers:",
            value="2024-03-15",
            markers=[
                DateMarker(dates=["2024-03-17"], label="St. Patrick's Day", color="green"),
                DateMarker(dates=[("2024-03-11", "2024-03-15")], label="Conference", color="orange"),
                DateMarker(dates=["2024-03-15", "2024-03-29"], label="Deadline"),
            ],
        ),
        DatePicker(title="Date with week numbers:", value="2024-03-15", week_numbers=True),
        DatePicker(title="Date with weeks starting on Sunday:", value="2024-03-15", first_day_of_week="sunday"),
        DatePicker(title="Date with format:", value="2024-03-15", date_format="F j, Y"),
        DatePicker(title="Date with prefix & suffix:", value="2024-03-15", prefix="Due", suffix="UTC"),
        DatePicker(title="Disabled date:", value="2024-03-15", disabled=True),
    ),
    group("DateRangePicker",
        DateRangePicker(title="Date range:"),
        DateRangePicker(title="Date range with value:", value=("2024-03-11", "2024-03-15")),
        DateRangePicker(title="Date range spanning months:", value=("2024-02-26", "2024-03-08")),
        DateRangePicker(
            title="Date range within March 2024:",
            value=("2024-03-11", "2024-03-15"),
            min_date="2024-03-01",
            max_date="2024-03-31",
        ),
        DateRangePicker(title="Date range without weekends:", value=("2024-03-11", "2024-03-15"), disabled_dates=list(weekends)),
        DateRangePicker(title="Date range with format:", value=("2024-03-11", "2024-03-15"), date_format="M j"),
        DateRangePicker(title="Disabled date range:", value=("2024-03-11", "2024-03-15"), disabled=True),
    ),
    group("MultipleDatePicker",
        MultipleDatePicker(title="Multiple dates:"),
        MultipleDatePicker(title="Multiple dates with value:", value=["2024-03-11", "2024-03-13", "2024-03-21"]),
        MultipleDatePicker(title="Multiple dates with separator:", value=["2024-03-11", "2024-03-13"], separator=" | "),
        MultipleDatePicker(title="Multiple dates without weekends:", value=["2024-03-11", "2024-03-13"], disabled_dates=list(weekends)),
        MultipleDatePicker(title="Disabled multiple dates:", value=["2024-03-11", "2024-03-13"], disabled=True),
    ),
    group("DatetimePicker",
        DatetimePicker(title="Datetime:"),
        DatetimePicker(title="Datetime with value:", value="2024-03-15T09:30:00"),
        DatetimePicker(
            title="Datetime with seconds (12h):",
            value="2024-03-15T09:30:15",
            seconds=True,
            clock="12h",
            date_format="Y-m-d h:i:S K",
        ),
        DatetimePicker(
            title="Datetime with increments (2h, 15min):",
            value="2024-03-15T10:30:00",
            hour_increment=2,
            minute_increment=15,
        ),
        DatetimePicker(
            title="Datetime within March 11-22, 2024:",
            value="2024-03-15T09:30:00",
            min_date="2024-03-11T08:00:00",
            max_date="2024-03-22T18:00:00",
        ),
        DatetimePicker(title="Datetime with suffix:", value="2024-03-15T09:30:00", suffix="UTC"),
        DatetimePicker(title="Disabled datetime:", value="2024-03-15T09:30:00", disabled=True),
    ),
    group("DatetimeRangePicker",
        DatetimeRangePicker(title="Datetime range:"),
        DatetimeRangePicker(title="Datetime range with value:", value=("2024-03-11T09:00:00", "2024-03-15T17:00:00")),
        DatetimeRangePicker(
            title="Datetime range with seconds (12h):",
            value=("2024-03-11T09:00:00", "2024-03-15T17:00:00"),
            seconds=True,
            clock="12h",
            date_format="Y-m-d h:i:S K",
        ),
        DatetimeRangePicker(
            title="Disabled datetime range:",
            value=("2024-03-11T09:00:00", "2024-03-15T17:00:00"),
            disabled=True,
        ),
    ),
    group("MultipleDatetimePicker",
        MultipleDatetimePicker(title="Multiple datetimes:"),
        MultipleDatetimePicker(title="Multiple datetimes with value:", value=["2024-03-11T09:00:00", "2024-03-13T14:30:00"]),
        MultipleDatetimePicker(
            title="Multiple datetimes with separator:",
            value=["2024-03-11T09:00:00", "2024-03-13T14:30:00"],
            separator=" | ",
        ),
        MultipleDatetimePicker(
            title="Disabled multiple datetimes:",
            value=["2024-03-11T09:00:00", "2024-03-13T14:30:00"],
            disabled=True,
        ),
    ),
    group("TimePicker",
        TimePicker(title="Time:"),
        TimePicker(title="Time with value:", value="09:30"),
        TimePicker(title="Time with seconds (12h):", value="09:30:15", seconds=True, clock="12h", time_format="h:i:S K"),
        TimePicker(title="Time with increments (2h, 15min):", value="10:30", hour_increment=2, minute_increment=15),
        TimePicker(title="Time within 9-17:", value="12:00", min_time="09:00", max_time="17:00"),
        TimePicker(title="Time with prefix & suffix:", value="09:30", prefix="Starts", suffix="UTC"),
        TimePicker(title="Disabled time:", value="09:30", disabled=True),
    ),
]

layout = column(*groups)

for widget in layout.select({"type": InputWidget}):
    widget.js_on_change("value", CustomJS(code="console.log(`${cb_obj}: value=${cb_obj.value}`)"))

show(layout)
