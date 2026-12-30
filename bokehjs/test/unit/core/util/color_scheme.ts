import {expect} from "#framework/assertions"

import {color_schemes, next_scheme} from "@bokehjs/core/util/color_scheme"

describe("core/util/color_scheme module", () => {
  it("should support next_scheme()", () => {
    expect(color_schemes).to.be.equal(["system", "light", "dark"])
    expect(next_scheme("light")).to.be.equal("dark")
    expect(next_scheme("dark")).to.be.equal("system")
    expect(next_scheme("system")).to.be.equal("light")
  })
})
