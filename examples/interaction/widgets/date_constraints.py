''' Combinations of constraints on dates in calendars and date pickers.

Days that can be selected are given by ``allowed_dates`` (date filters combined
with ``&``, ``|``, ``-`` and ``~``) together with ``min_date``, ``max_date``,
``disabled_dates`` and ``enabled_dates``. In range modes, ``range_dates`` tells
which days a range can include. Markers show why days can't be selected.

The same example is implemented with BokehJS in
``bokehjs/test/integration/examples/date_constraints.ts``.

'''
from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import (
    Calendar,
    DateMarker,
    DateRangePicker,
    Dates,
    DatetimeRangePicker,
    DaysOfWeek,
    Div,
    GridBox,
    Months,
    UIElement,
)

NCOLS = 3
MARCH = (2027, 3)

def card(label: str, description: str, widget: UIElement) -> UIElement:
    return column(Div(text=f"<b>{label}</b><br><small>{description}</small>", width=300), widget)

def group(name: str, *cards: UIElement) -> UIElement:
    grid = GridBox(children=[(card, i // NCOLS, i % NCOLS) for i, card in enumerate(cards)], spacing=16)
    return column(Div(text=f"<h3>{name}</h3>"), grid)

# Filters, which can be reused and combined.
weekends = DaysOfWeek(["saturday", "sunday"])
workdays = ~weekends
holidays = Dates(["2027-03-26", "2027-03-29"])                         # Good Friday, Easter Monday
booked = Dates([("2027-03-08", "2027-03-10"), ("2027-03-19", "2027-03-21"), "2027-03-27"])
blackout = Dates([("2027-03-15", "2027-03-17")])                       # e.g. a company event
flights = DaysOfWeek(["tuesday", "thursday", "saturday"])
summer = Months(["june", "july", "august"])

# Markers explain why days can't be selected (they don't take filters yet).
holiday_markers = DateMarker(dates=["2027-03-26", "2027-03-29"], label="Holiday", color="green")
booked_markers = DateMarker(dates=[("2027-03-08", "2027-03-10"), ("2027-03-19", "2027-03-21"), "2027-03-27"], label="Booked", color="red")
blackout_markers = DateMarker(dates=[("2027-03-15", "2027-03-17")], label="Blackout", color="orange")

groups = [
    group("Days that can be selected (allowed_dates)",
        card("Workdays", "~DaysOfWeek([saturday, sunday])", Calendar(
            mode="multiple", month=MARCH,
            allowed_dates=workdays,
        )),
        card("Workdays without holidays", "~weekends - holidays", Calendar(
            mode="multiple", month=MARCH,
            allowed_dates=workdays - holidays,
            markers=[holiday_markers],
        )),
        card("Weekends and holidays", "weekends | holidays", Calendar(
            mode="multiple", month=MARCH,
            allowed_dates=weekends | holidays,
            markers=[holiday_markers],
        )),
        card("Summer months", "Months([june, july, august]); arrows skip other months", Calendar(
            mode="single", month=(2027, 6),
            allowed_dates=summer,
        )),
        card("Summer weekends of 2027", "summer & weekends, with min_date and max_date", Calendar(
            mode="multiple", month=(2027, 6),
            allowed_dates=summer & weekends,
            min_date="2027-01-01", max_date="2027-12-31",
        )),
        card("Mixed with shorthands", "allowed_dates=workdays, disabled_dates=[March 10-12]", Calendar(
            mode="multiple", month=MARCH,
            allowed_dates=workdays,
            disabled_dates=[("2027-03-10", "2027-03-12")],
        )),
    ),
    group("Days that a range can include (range_dates)",
        card("Hotel: can't span booked nights", 'range_dates="allowed" (default)', Calendar(
            mode="range", month=MARCH,
            allowed_dates=~booked,
            markers=[booked_markers],
        )),
        card("Flights: only ends matter", 'flights on Tue, Thu, Sat; range_dates="any"', Calendar(
            mode="range", month=MARCH,
            allowed_dates=flights,
            range_dates="any",
        )),
        card("Leave: weekends yes, blackout no", "allowed_dates=workdays - blackout, range_dates=~blackout", Calendar(
            mode="range", month=MARCH,
            allowed_dates=workdays - blackout,
            range_dates=~blackout,
            markers=[blackout_markers],
        )),
        card("Leave in multiple ranges", 'mode="ranges", same as above', Calendar(
            mode="ranges", month=MARCH,
            allowed_dates=workdays - blackout,
            range_dates=~blackout,
            markers=[blackout_markers],
        )),
        card("Workdays without spanning weekends", 'allowed_dates=workdays, range_dates="allowed"', Calendar(
            mode="range", month=MARCH,
            allowed_dates=workdays,
        )),
        card("Old API: disabled_dates", "disabled_dates=[booked nights], same as the hotel", Calendar(
            mode="range", month=MARCH,
            disabled_dates=[("2027-03-08", "2027-03-10"), ("2027-03-19", "2027-03-21"), "2027-03-27"],
            markers=[booked_markers],
        )),
    ),
    group("Pickers (try typing ranges, too)",
        card("Hotel", "DateRangePicker, can't span booked nights", DateRangePicker(
            inline=True,
            value=("2027-03-01", "2027-03-05"),
            allowed_dates=~booked,
            markers=[booked_markers],
        )),
        card("Flights", 'DateRangePicker, range_dates="any"', DateRangePicker(
            inline=True,
            value=("2027-03-02", "2027-03-13"),
            allowed_dates=flights,
            range_dates="any",
        )),
        card("Leave", "DatetimeRangePicker, range_dates=~blackout", DatetimeRangePicker(
            inline=True,
            value=("2027-03-01T09:00", "2027-03-05T17:00"),
            allowed_dates=workdays - blackout,
            range_dates=~blackout,
            markers=[blackout_markers],
        )),
    ),
]

layout = column(*groups)
show(layout)
