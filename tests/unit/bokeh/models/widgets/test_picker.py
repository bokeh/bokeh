#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
from datetime import datetime

import pytest

from bokeh.document import Document

# Module under test
import bokeh.models.widgets.pickers as mwp # isort:skip

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("value", [
    "2026-09-15T17:10:51",
    datetime(2026, 9, 15, 17, 10, 51),
])
def test_datetime_picker_initial_value(value) -> None:
    picker = mwp.DatetimePicker(value=value)
    assert picker.value == 1789492251000.0

@pytest.mark.parametrize("value", [
    ("2026-09-15T09:00:00", "2026-09-15T17:10:51"),
    (datetime(2026, 9, 15, 9), datetime(2026, 9, 15, 17, 10, 51)),
])
def test_datetime_range_picker_initial_value(value) -> None:
    picker = mwp.DatetimeRangePicker(value=value)
    assert picker.value == (1789462800000.0, 1789492251000.0)

@pytest.mark.parametrize("picker_type", [mwp.DatetimePicker, mwp.DatetimeRangePicker])
@pytest.mark.parametrize("bounds", [
    ("2026-09-15T09:00:00", "2026-09-15T17:10:51"),
    (datetime(2026, 9, 15, 9), datetime(2026, 9, 15, 17, 10, 51)),
])
def test_datetime_picker_bounds(picker_type, bounds) -> None:
    picker = picker_type(min_date=bounds[0], max_date=bounds[1])
    assert picker.min_date == 1789462800000.0
    assert picker.max_date == 1789492251000.0

@pytest.mark.parametrize("picker_type, initial, selected, expected_old, expected_new", [
    (
        mwp.DatetimePicker,
        "2026-09-15T09:00:00",
        "2026-09-15T17:10:51",
        1789462800000.0,
        1789492251000.0,
    ),
    (
        mwp.DatetimeRangePicker,
        ("2026-09-15T09:00:00", "2026-09-15T09:00:00"),
        ["2026-09-15T09:00:00", "2026-09-15T17:10:51"],
        (1789462800000.0, 1789462800000.0),
        (1789462800000.0, 1789492251000.0),
    ),
])
def test_datetime_picker_json_patch(picker_type, initial, selected, expected_old, expected_new) -> None:
    picker = picker_type(value=initial)
    doc = Document()
    doc.add_root(picker)
    changes = []
    picker.on_change("value", lambda attr, old, new: changes.append((old, new)))

    doc.apply_json_patch({"events": [{
        "kind": "ModelChanged",
        "model": {"id": picker.id},
        "attr": "value",
        "new": selected,
    }]})

    assert picker.value == expected_new
    assert changes == [(expected_old, expected_new)]

def test_date_filters_positional_args() -> None:
    assert mwp.Dates(["2024-03-01", ("2024-03-05", "2024-03-07")]).dates == ["2024-03-01", ("2024-03-05", "2024-03-07")]
    assert mwp.DaysOfWeek(["saturday", "sunday"]).days == ["saturday", "sunday"]
    assert mwp.DaysOfWeek([6, "sunday"]).days == [6, "sunday"]
    assert mwp.Months([6, 7, 8]).months == [6, 7, 8]
    assert mwp.Months(["june", 7, "august"]).months == ["june", 7, "august"]

def test_date_filters_days_of_week_range() -> None:
    with pytest.raises(ValueError):
        mwp.DaysOfWeek([0])
    with pytest.raises(ValueError):
        mwp.DaysOfWeek([8])
    with pytest.raises(ValueError):
        mwp.DaysOfWeek(["sat"])

def test_date_filters_months_range() -> None:
    with pytest.raises(ValueError):
        mwp.Months([0])
    with pytest.raises(ValueError):
        mwp.Months([13])
    with pytest.raises(ValueError):
        mwp.Months(["jun"])

def test_date_filters_operators() -> None:
    weekends = mwp.DaysOfWeek(["saturday", "sunday"])
    holidays = mwp.Dates(["2024-12-25"])

    inverted = ~weekends
    assert isinstance(inverted, mwp.DateInversion) and inverted.operand is weekends

    for combined, cls in [
        (weekends & holidays, mwp.DateIntersection),
        (weekends | holidays, mwp.DateUnion),
        (weekends - holidays, mwp.DateDifference),
    ]:
        assert isinstance(combined, cls)
        assert combined.operands == [weekends, holidays]

@pytest.mark.parametrize("model_type", [mwp.DatePicker, mwp.DatetimeRangePicker, mwp.Calendar])
def test_first_day_of_week(model_type) -> None:
    assert model_type().first_day_of_week == "monday"
    assert model_type(first_day_of_week="sunday").first_day_of_week == "sunday"
    assert model_type(first_day_of_week=7).first_day_of_week == 7
    for value in [0, 8, "sun"]:
        with pytest.raises(ValueError):
            model_type(first_day_of_week=value)

@pytest.mark.parametrize("model_type", [mwp.DateRangePicker, mwp.DatetimeRangePicker, mwp.Calendar])
def test_range_dates(model_type) -> None:
    assert model_type().range_dates == "allowed"
    assert model_type(range_dates="any").range_dates == "any"
    blackout = mwp.Dates([("2024-03-15", "2024-03-17")])
    assert model_type(range_dates=~blackout).range_dates.operand is blackout
    with pytest.raises(ValueError):
        model_type(range_dates="none")
