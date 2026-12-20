import {expect} from "#framework/assertions"

import {padding} from "@bokehjs/models/common/resolve"
import {ColorBar, LinearColorMapper} from "@bokehjs/models"
import {Spectral10} from "@bokehjs/api/palettes"

describe("ColorBar", () => {

  it("should resolve padding in left, right, top, bottom order", () => {
    const color_mapper = new LinearColorMapper({palette: Spectral10})
    const bar = new ColorBar({color_mapper, padding: [1, 2, 3, 4]})
    expect(padding(bar.padding)).to.be.equal({left: 1, right: 2, top: 3, bottom: 4})
  })

  describe("display cutoffs", () => {

    it("should be null by default", () => {
      const palette = Spectral10
      const color_mapper = new LinearColorMapper({palette})
      const color_bar = new ColorBar({color_mapper})

      expect(color_bar.display_low).to.be.null
      expect(color_bar.display_high).to.be.null
    })
  })
})
