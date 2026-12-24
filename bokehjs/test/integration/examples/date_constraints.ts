import {display} from "#framework/layouts"

import {d} from "@bokehjs/api/date_expr"
import {Column, GridBox} from "@bokehjs/models"
import type {UIElement} from "@bokehjs/models/ui/ui_element"
import {
  Calendar,
  DateMarker,
  DateRangePicker,
  Dates,
  DatetimeRangePicker,
  Div,
} from "@bokehjs/models/widgets"

const {floor} = Math

/**
 * Combinations of constraints on dates in calendars and date pickers.
 *
 * Days that can be selected are given by `allowed_dates` together with `min_date`,
 * `max_date`, `disabled_dates` and `enabled_dates`. In range modes, `range_dates`
 * tells which days a range can include. Markers show why days can't be selected.
 *
 * Date filters are written as `d` expressions, e.g. `` d`~(Saturday | Sunday)` ``,
 * which give the same models as combining filters with `not()`, `and()`, `or()`
 * and `minus()`.
 *
 * The same example is implemented in Python in
 * `examples/interaction/widgets/date_constraints.py`.
 */
describe("Examples", () => {
  it("should support constraints on dates in calendars and date pickers", async () => {
    const NCOLS = 3
    const march: [number, number] = [2027, 3]

    function card(label: string, description: string, widget: UIElement): UIElement {
      const text = `<b>${label}</b><br><small>${description}</small>`
      return Column.create({children: [Div.create({text, width: 300}), widget]})
    }

    function group(name: string, ...cards: UIElement[]): UIElement {
      const children = cards.map((card, i) => [card, floor(i/NCOLS), i % NCOLS] as [UIElement, number, number])
      const grid = GridBox.create({children, spacing: 16})
      return Column.create({children: [Div.create({text: `<h3>${name}</h3>`}), grid]})
    }

    // Days, which can be substituted in expressions.
    const holidays = Dates.create({dates: ["2027-03-26", "2027-03-29"]})      // Good Friday, Easter Monday
    const booked = Dates.create({dates: [["2027-03-08", "2027-03-10"], ["2027-03-19", "2027-03-21"], "2027-03-27"]})
    const blackout = Dates.create({dates: [["2027-03-15", "2027-03-17"]]})    // e.g. a company event

    // Markers explain why days can't be selected (they don't take filters yet).
    const holiday_markers = DateMarker.create({dates: holidays.dates, label: "Holiday", color: "green"})
    const booked_markers = DateMarker.create({dates: booked.dates, label: "Booked", color: "red"})
    const blackout_markers = DateMarker.create({dates: blackout.dates, label: "Blackout", color: "orange"})

    const groups = [
      group("Days that can be selected (allowed_dates)",
        card(
          "Workdays",
          "~(Saturday | Sunday)",
          Calendar.create({
            mode: "multiple", month: march,
            allowed_dates: d`~(Saturday | Sunday)`,
          }),
        ),
        card(
          "Workdays without holidays",
          "~(Saturday | Sunday) - holidays",
          Calendar.create({
            mode: "multiple", month: march,
            allowed_dates: d`~(Saturday | Sunday) - ${holidays}`,
            markers: [holiday_markers],
          }),
        ),
        card(
          "Weekends and holidays",
          "Saturday | Sunday | holidays",
          Calendar.create({
            mode: "multiple", month: march,
            allowed_dates: d`Saturday | Sunday | ${holidays}`,
            markers: [holiday_markers],
          }),
        ),
        card(
          "Summer months",
          "June | July | August; arrows skip other months",
          Calendar.create({
            mode: "single", month: [2027, 6],
            allowed_dates: d`June | July | August`,
          }),
        ),
        card(
          "Summer weekends of 2027",
          "(June | July | August) & (Saturday | Sunday), min/max_date",
          Calendar.create({
            mode: "multiple", month: [2027, 6],
            allowed_dates: d`(June | July | August) & (Saturday | Sunday)`,
            min_date: "2027-01-01", max_date: "2027-12-31",
          }),
        ),
        card(
          "Mixed with shorthands",
          "allowed_dates: ~(Saturday | Sunday), disabled_dates: [March 10-12]",
          Calendar.create({
            mode: "multiple", month: march,
            allowed_dates: d`~(Saturday | Sunday)`,
            disabled_dates: [["2027-03-10", "2027-03-12"]],
          }),
        ),
      ),
      group("Days that a range can include (range_dates)",
        card(
          "Hotel: can't span booked nights",
          'allowed_dates: ~booked, range_dates: "allowed" (default)',
          Calendar.create({
            mode: "range", month: march,
            allowed_dates: d`~${booked}`,
            markers: [booked_markers],
          }),
        ),
        card(
          "Flights: only ends matter",
          'allowed_dates: Tuesday | Thursday | Saturday, range_dates: "any"',
          Calendar.create({
            mode: "range", month: march,
            allowed_dates: d`Tuesday | Thursday | Saturday`,
            range_dates: "any",
          }),
        ),
        card(
          "Leave: weekends yes, blackout no",
          "allowed_dates: ~(Saturday | Sunday) - blackout, range_dates: ~blackout",
          Calendar.create({
            mode: "range", month: march,
            allowed_dates: d`~(Saturday | Sunday) - ${blackout}`,
            range_dates: d`~${blackout}`,
            markers: [blackout_markers],
          }),
        ),
        card(
          "Leave in multiple ranges",
          'mode: "ranges", same as above',
          Calendar.create({
            mode: "ranges", month: march,
            allowed_dates: d`~(Saturday | Sunday) - ${blackout}`,
            range_dates: d`~${blackout}`,
            markers: [blackout_markers],
          }),
        ),
        card(
          "Workdays without spanning weekends",
          'allowed_dates: ~(Saturday | Sunday), range_dates: "allowed"',
          Calendar.create({
            mode: "range", month: march,
            allowed_dates: d`~(Saturday | Sunday)`,
          }),
        ),
        card(
          "Old API: disabled_dates",
          "disabled_dates: [booked nights], same as the hotel",
          Calendar.create({
            mode: "range", month: march,
            disabled_dates: [["2027-03-08", "2027-03-10"], ["2027-03-19", "2027-03-21"], "2027-03-27"],
            markers: [booked_markers],
          }),
        ),
      ),
      group("Pickers (try typing ranges, too)",
        card(
          "Hotel",
          "DateRangePicker, can't span booked nights",
          DateRangePicker.create({
            inline: true,
            value: ["2027-03-01", "2027-03-05"],
            allowed_dates: d`~${booked}`,
            markers: [booked_markers],
          }),
        ),
        card(
          "Flights",
          'DateRangePicker, range_dates: "any"',
          DateRangePicker.create({
            inline: true,
            value: ["2027-03-02", "2027-03-13"],
            allowed_dates: d`Tuesday | Thursday | Saturday`,
            range_dates: "any",
          }),
        ),
        card(
          "Leave",
          "DatetimeRangePicker, range_dates: ~blackout",
          DatetimeRangePicker.create({
            inline: true,
            value: ["2027-03-01T09:00", "2027-03-05T17:00"],
            allowed_dates: d`~(Saturday | Sunday) - ${blackout}`,
            range_dates: d`~${blackout}`,
            markers: [blackout_markers],
          }),
        ),
      ),
    ]

    const layout = Column.create({children: groups})
    await display(layout, [1000, 2100])
  })
})
