import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {settle_webgl} from "#framework/webgl"

import {show} from "@bokehjs/api/plotting"
import {assert} from "@bokehjs/core/util/assert"
import {ndarray} from "@bokehjs/core/util/ndarray"
import type {Regl} from "regl"

describe("WebGL glyph disposal (issue #16150)", () => {
  it("should release glyph resources when disposing a WebGL plot", async () => {
    const make_plot = () => {
      const plot = fig([240, 180], {output_backend: "webgl", x_range: [0, 3], y_range: [0, 3]})
      plot.patches([[0, 1, 1, 0], [1, 2, 2, 1]], [[0, 0, 1, 1], [1, 1, 2, 2]])
      const image = ndarray([0, 1, 2, 3], {dtype: "float64", shape: [2, 2]})
      plot.image({image: {value: image}, x: 1, y: 0, dw: 1, dh: 1})
      return plot
    }

    // Leave another plot mounted to check that disposing a plot preserves shared resources.
    const {view} = await display(make_plot())
    await settle_webgl(view)
    const webgl = view.canvas.webgl
    assert(webgl != null, "test requires WebGL")
    // Read regl's private statistics without adding a production API for this test.
    const {_regl: regl} = webgl.regl_wrapper as unknown as {_regl: Regl}
    const counts = () => ({
      buffers: regl.stats.bufferCount,
      elements: regl.stats.elementsCount,
      textures: regl.stats.textureCount,
    })
    const baseline = counts()

    const target = document.createElement("div")
    document.body.append(target)
    try {
      for (let cycle = 0; cycle < 3; cycle++) {
        const mount = show(make_plot(), target)
        try {
          await mount.ready
          await settle_webgl(mount.views[0])
          const mounted = counts()
          expect(mounted.buffers).to.be.above(baseline.buffers)
          expect(mounted.elements).to.be.above(baseline.elements)
          expect(mounted.textures).to.be.above(baseline.textures)
        } finally {
          await mount.dispose()
        }
        expect(counts()).to.be.equal(baseline)
      }
    } finally {
      target.remove()
    }
  })
})
