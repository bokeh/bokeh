import sinon from "sinon"

import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {require_glglyph} from "#framework/webgl"

import {Range1d} from "@bokehjs/models"
import type {Float32Buffer} from "@bokehjs/models/glyphs/webgl/buffer"

type RectGLInternal = {
  _centers: Float32Buffer
  _widths: Float32Buffer
  _heights: Float32Buffer
  _angles: Float32Buffer
}

describe("RectGL", () => {
  it("should not re-upload angles on pan/zoom for data-unit rects", async () => {
    const x_range = Range1d.create({start: 0, end: 10})
    const y_range = Range1d.create({start: 0, end: 10})
    const p = fig([200, 200], {output_backend: "webgl", x_range, y_range})
    const renderer = p.rect({
      x: [2, 5, 8],
      y: [2, 5, 8],
      width: [1, 1, 1],
      height: [1, 1, 1],
      angle: [0.1, 0.2, 0.3],
    })

    const {view} = await display(p)
    // Test-only inspection of private RectGL buffers.
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as RectGLInternal

    const centers_spy = sinon.spy(gl._centers, "update")
    const widths_spy = sinon.spy(gl._widths, "update")
    const heights_spy = sinon.spy(gl._heights, "update")
    const angles_spy = sinon.spy(gl._angles, "set_from_prop")

    try {
      x_range.setv({start: 1, end: 11})
      await view.ready

      expect(centers_spy.callCount).to.be.above(0)
      expect(widths_spy.callCount).to.be.above(0)
      expect(heights_spy.callCount).to.be.above(0)
      expect(angles_spy.callCount).to.be.equal(0)
    } finally {
      centers_spy.restore()
      widths_spy.restore()
      heights_spy.restore()
      angles_spy.restore()
    }
  })

  it("should not re-upload widths, heights, or angles on pan/zoom for screen-unit rects", async () => {
    const x_range = Range1d.create({start: 0, end: 10})
    const y_range = Range1d.create({start: 0, end: 10})
    const p = fig([200, 200], {output_backend: "webgl", x_range, y_range})
    const renderer = p.rect({
      x: [2, 5, 8],
      y: [2, 5, 8],
      width: 10,
      height: 20,
      width_units: "screen",
      height_units: "screen",
      angle: [0.1, 0.2, 0.3],
    })

    const {view} = await display(p)
    // Test-only inspection of private RectGL buffers.
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as RectGLInternal

    const centers_spy = sinon.spy(gl._centers, "update")
    const widths_spy = sinon.spy(gl._widths, "update")
    const heights_spy = sinon.spy(gl._heights, "update")
    const angles_spy = sinon.spy(gl._angles, "set_from_prop")

    try {
      x_range.setv({start: 1, end: 11})
      await view.ready

      expect(centers_spy.callCount).to.be.above(0)
      expect(widths_spy.callCount).to.be.equal(0)
      expect(heights_spy.callCount).to.be.equal(0)
      expect(angles_spy.callCount).to.be.equal(0)
    } finally {
      centers_spy.restore()
      widths_spy.restore()
      heights_spy.restore()
      angles_spy.restore()
    }
  })
})
