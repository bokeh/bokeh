''' A showcase of standalone calendars in various configurations, e.g. with
different selection modes, constraints on dates, markers, week numbers, time
editors, or disabled.

'''
from bokeh.events import DayClick
from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import (
    Calendar,
    CustomJS,
    DateMarker,
    Div,
    GridBox,
    UIElement,
)

NCOLS = 3

def card(label: str, calendar: Calendar) -> UIElement:
    return column(Div(text=f"<b>{label}</b>"), calendar)

def group(name: str, *cards: UIElement) -> UIElement:
    grid = GridBox(children=[(card, i // NCOLS, i % NCOLS) for i, card in enumerate(cards)], spacing=16)
    return column(Div(text=f"<h3>{name}</h3>"), grid)

weekends = (
    ("2024-03-02", "2024-03-03"),
    ("2024-03-09", "2024-03-10"),
    ("2024-03-16", "2024-03-17"),
    ("2024-03-23", "2024-03-24"),
    ("2024-03-30", "2024-03-31"),
)

markers = [
    DateMarker(dates=["2024-03-17"], label="St. Patrick's Day", color="green"),
    DateMarker(dates=[("2024-03-11", "2024-03-15")], label="Conference", color="orange"),
    DateMarker(dates=["2024-03-15", "2024-03-29"], label="Deadline"),
]

groups = [
    group("Selection modes",
        card("Single day", Calendar(mode="single", month=(2024, 3))),
        card("Single day with selection", Calendar(mode="single", selection=["2024-03-15"])),
        card("Multiple days", Calendar(mode="multiple", selection=["2024-03-11", "2024-03-13", "2024-03-21"])),
        card("Range", Calendar(mode="range", selection=[("2024-03-11", "2024-03-15")])),
        card("Range spanning months", Calendar(mode="range", selection=[("2024-02-26", "2024-03-08")])),
        card("Multiple ranges", Calendar(
            mode="ranges",
            selection=[("2024-03-04", "2024-03-06"), "2024-03-13", ("2024-03-18", "2024-03-22")],
        )),
    ),
    group("Constraints",
        card("Within March 11-22, 2024", Calendar(selection=["2024-03-15"], min_date="2024-03-11", max_date="2024-03-22")),
        card("Without weekends", Calendar(mode="ranges", selection=[("2024-03-11", "2024-03-15")], disabled_dates=list(weekends))),
        card("Only on Mondays", Calendar(
            mode="multiple",
            selection=["2024-03-11"],
            enabled_dates=["2024-03-04", "2024-03-11", "2024-03-18", "2024-03-25"],
        )),
        card("Range within March 2024 without weekends", Calendar(
            mode="range",
            selection=[("2024-03-11", "2024-03-15")],
            min_date="2024-03-01",
            max_date="2024-03-31",
            disabled_dates=list(weekends),
        )),
        card("Range within March-May and August of 2025-2027", Calendar(
            mode="range",
            selection=[("2026-04-13", "2026-04-17")],
            min_date="2025-03-01",
            max_date="2027-08-31",
            enabled_dates=[
                date_range
                for year in (2025, 2026, 2027)
                for date_range in ((f"{year}-03-01", f"{year}-05-31"), (f"{year}-08-01", f"{year}-08-31"))
            ],
        )),
    ),
    group("Display",
        card("With markers", Calendar(selection=["2024-03-15"], markers=markers)),
        card("With week numbers", Calendar(selection=["2024-03-15"], week_numbers=True)),
        card("With weeks starting on Sunday", Calendar(selection=["2024-03-15"], first_day_of_week="sunday")),
        card("With week numbers and weeks starting on Sunday", Calendar(
            selection=["2024-03-15"],
            week_numbers=True,
            first_day_of_week="sunday",
        )),
        card("Everything at once", Calendar(
            mode="ranges",
            selection=[("2024-03-04", "2024-03-06"), ("2024-03-18", "2024-03-20")],
            markers=markers,
            week_numbers=True,
            disabled_dates=list(weekends),
        )),
    ),
    group("With time",
        card("Datetime", Calendar(mode="single", time=True, selection=["2024-03-15T09:30:00"])),
        card("Datetime with seconds (12h)", Calendar(mode="single", time=True, seconds=True, clock="12h", selection=["2024-03-15T09:30:15"])),
        card("Multiple datetimes", Calendar(mode="multiple", time=True, selection=["2024-03-11T09:00:00", "2024-03-13T14:30:00"])),
        card("Datetime range", Calendar(mode="range", time=True, selection=[("2024-03-11T09:00:00", "2024-03-15T17:00:00")])),
        card("Multiple datetime ranges with increments (15min)", Calendar(
            mode="ranges",
            time=True,
            minute_increment=15,
            selection=[("2024-03-04T09:00:00", "2024-03-06T12:00:00"), ("2024-03-18T13:30:00", "2024-03-18T17:00:00")],
        )),
    ),
    group("Disabled",
        card("Disabled", Calendar(selection=["2024-03-15"], disabled=True)),
        card("Disabled range with markers", Calendar(mode="range", selection=[("2024-03-11", "2024-03-15")], markers=markers, disabled=True)),
        card("Disabled datetime", Calendar(time=True, selection=["2024-03-15T09:30:00"], disabled=True)),
    ),
]

layout = column(*groups)

for calendar in layout.select({"type": Calendar}):
    calendar.js_on_change("selection", CustomJS(code="console.log(`${cb_obj}: selection=${JSON.stringify(cb_obj.selection)}`)"))
    calendar.js_on_change("month", CustomJS(code="console.log(`${cb_obj}: month=${cb_obj.month}`)"))
    calendar.js_on_event(DayClick, CustomJS(code="console.log(`${cb_obj.origin}: clicked ${cb_obj.date}`)"))

show(layout)
