import {expect} from "#framework/assertions"

import {format_date, parse_date} from "@bokehjs/core/util/date_format"

describe("core/util/date_format module", () => {
  const date = new Date(2024, 1, 29, 13, 5, 9)

  it("should support format_date()", () => {
    expect(format_date(date, "Y-m-d")).to.be.equal("2024-02-29")
    expect(format_date(date, "Y-m-d H:i:S")).to.be.equal("2024-02-29 13:05:09")
    expect(format_date(date, "y/n/j h:i K")).to.be.equal("24/2/29 1:05 PM")
    expect(format_date(date, "D, M J Y")).to.be.equal("Thu, Feb 29th 2024")
    expect(format_date(date, "l, F j, W")).to.be.equal("Thursday, February 29, 9")
    expect(format_date(date, "G:i s w")).to.be.equal("01:05 9 4")
    expect(format_date(date, "\\Y Y")).to.be.equal("Y 2024")
    expect(format_date(date, "u")).to.be.equal(`${date.getTime()}`)
  })

  it("should support parse_date()", () => {
    expect(parse_date("2024-02-29", "Y-m-d")).to.be.equal(new Date(2024, 1, 29))
    expect(parse_date("2024-02-29 13:05:09", "Y-m-d H:i:S")).to.be.equal(date)
    expect(parse_date("24/2/29 13:05", "y/n/j H:i")).to.be.equal(new Date(2024, 1, 29, 13, 5))
    // like in flatpickr, names (e.g. of months or AM/PM) aren't parsed
    expect(parse_date("24/2/29 1:05 PM", "y/n/j h:i K")).to.be.equal(new Date(2024, 1, 29, 1, 5))
    expect(parse_date("February 29, 2024", "F j, Y")).to.be.equal(new Date(2024, 0, 29))
    expect(parse_date(date, "Y-m-d")).to.be.equal(date)
    expect(parse_date(date, "Y-m-d")).to.not.be.identical(date)
  })

  it("should support parse_date() with timestamps as wall-clock time in UTC", () => {
    expect(parse_date(Date.UTC(2024, 1, 29, 13, 5, 9), "Y-m-d")).to.be.equal(date)
    expect(parse_date(NaN, "Y-m-d")).to.be.null
  })

  it("should return null from parse_date() for invalid dates", () => {
    expect(parse_date("", "Y-m-d")).to.be.null
    expect(parse_date("garbage", "Y-m-d")).to.be.null
    expect(parse_date("garbage", "Z")).to.be.null
  })
})
