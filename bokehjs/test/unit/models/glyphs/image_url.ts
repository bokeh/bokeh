import * as sinon from "sinon"
import {expect, expect_not_null} from "#framework/assertions"
import {restorable} from "#framework/util"

import {create_glyph_view, create_glyph_renderer_view} from "./_util"
import {delay} from "@bokehjs/core/util/defer"
import {ImageURL} from "@bokehjs/models/glyphs/image_url"
import {ColumnDataSource} from "@bokehjs/models/sources"
import {ScreenArray, Indices} from "@bokehjs/core/types"
import {load_image} from "@bokehjs/core/util/image"

describe("ImageURL module", () => {

  describe("ImageURL Model", () => {

    describe("Default creation", () => {
      const image_url = ImageURL.create()

      it("should have global_alpha=1.0", () => {
        expect(image_url.global_alpha).to.be.equal({value: 1.0})
      })

      it("should have retry_attempts=0", () => {
        expect(image_url.retry_attempts).to.be.equal(0)
      })

      it("should have retry_timeout=0", () => {
        expect(image_url.retry_timeout).to.be.equal(0)
      })
    })
  })

  describe("ImageURLView", () => {

    for (const [w, h] of [[null, null], [30, null], [null, 15], [30, 15]]) {
      it(`should draw a replacement image at the current natural size with w=${w}, h=${h}`, async () => {
        const url = (width: number, height: number, color: string) =>
          `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/></svg>`)}`
        const glyph = ImageURL.create({url: {value: url(20, 10, "red")}, x: 25, y: 75, w, h})
        glyph.properties.w.units = "screen"
        glyph.properties.h.units = "screen"
        const view = await create_glyph_view(glyph)
        await view.loaders[0]?.promise
        const {renderer} = view
        await renderer.plot_view.ready
        renderer.paint(renderer.layer.ctx)

        using maps = restorable(sinon.spy(view, "map_data"))
        const replacement = await load_image(url(40, 20, "blue"))
        // A loader may replace a retained image after it has been painted.
        // This callback does not prepare coordinates again.
        view.image[0] = replacement
        renderer.request_paint()
        await renderer.plot_view.ready

        const width = w ?? 40, height = h ?? 20
        const {ctx} = renderer.plot_view.canvas_view.primary
        const pixel = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
        expect(pixel(view.sx[0] + width - 1, view.sy[0] + height - 1)).to.be.equal([0, 0, 255, 255])
        expect(pixel(view.sx[0] + width + 1, view.sy[0] + height/2)).to.be.equal([255, 255, 255, 255])
        expect(maps.callCount).to.be.equal(0)
      })
    }

    it.skip("`_set_data` should correctly set Image src", async () => {
      // ImageURLView._set_data is called during GlyphRendererView.initialize
      const image_url = ImageURL.create()
      image_url.url = "image.jpg"

      const image_url_view = await create_glyph_view(image_url)
      const indices = Indices.all_set(1)
      const source = ColumnDataSource.create()
      await image_url_view.set_data(source, indices)
      image_url_view.set_visuals(source, indices)

      // TODO await
      const image = image_url_view.image[0]
      expect_not_null(image)
      expect(image.src).to.be.equal("image.jpg")
    })

    it("`_map_data` should correctly map data if w and h units are 'data'", async () => {
      // ImageURLView._map_data is called by ImageURLView.map_data
      const image_url = ImageURL.create()
      image_url.url = {value: "data:image/png;base64,"}
      image_url.x = 0
      image_url.y = 0
      image_url.w = 17
      image_url.h = 19

      const image_url_view = await create_glyph_view(image_url)
      const indices = Indices.all_set(1)
      const source = ColumnDataSource.create()
      await image_url_view.set_data(source, indices)
      image_url_view.set_visuals(source, indices)
      image_url_view.map_data()

      expect(image_url_view.sw).to.be.equal(new ScreenArray([34]))
      expect(image_url_view.sh).to.be.equal(new ScreenArray([38]))
    })

    it("`_map_data` should correctly map data if w and h units are 'screen'", async () => {
      // ImageURLView._map_data is called by ImageURLView.map_data
      const image_url = ImageURL.create()
      image_url.url = {value: "data:image/png;base64,"}
      image_url.x = 0
      image_url.y = 0
      image_url.w = 1
      image_url.h = 2
      image_url.properties.w.units = "screen"
      image_url.properties.h.units = "screen"

      const image_url_view = await create_glyph_view(image_url)
      const indices = Indices.all_set(1)
      const source = ColumnDataSource.create()
      await image_url_view.set_data(source, indices)
      image_url_view.set_visuals(source, indices)
      image_url_view.map_data()

      expect(image_url_view.sw).to.be.equal(new ScreenArray([1]))
      expect(image_url_view.sh).to.be.equal(new ScreenArray([2]))
    })

    it("`_map_data` should map data to NaN if w and h are null, 'data' units", async () => {
      // if sw, sh are NaN, then the image width or height are used during render
      const image_url = ImageURL.create()
      image_url.url = {value: "data:image/png;base64,"}
      image_url.x = 0
      image_url.y = 0
      image_url.w = null as any // XXX
      image_url.h = null as any // XXX

      const image_url_view = await create_glyph_view(image_url)
      const indices = Indices.all_set(1)
      const source = ColumnDataSource.create()
      await image_url_view.set_data(source, indices)
      image_url_view.set_visuals(source, indices)
      image_url_view.map_data()

      expect(image_url_view.sw).to.be.equal(new ScreenArray([NaN]))
      expect(image_url_view.sh).to.be.equal(new ScreenArray([NaN]))
    })

    it("`_map_data` should map data to NaN if w and h are null, 'screen' units", async () => {
      const image_url = ImageURL.create()
      image_url.url = {value: "data:image/png;base64,"}
      image_url.x = 0
      image_url.y = 0
      image_url.w = null as any // XXX
      image_url.h = null as any // XXX
      image_url.properties.w.units = "screen"
      image_url.properties.h.units = "screen"

      const image_url_view = await create_glyph_view(image_url)
      const indices = Indices.all_set(1)
      const source = ColumnDataSource.create()
      await image_url_view.set_data(source, indices)
      image_url_view.set_visuals(source, indices)
      image_url_view.map_data()

      expect(image_url_view.sw).to.be.equal(new ScreenArray([NaN]))
      expect(image_url_view.sh).to.be.equal(new ScreenArray([NaN]))
    })

    it("should paint all images when some of them are selected", async () => {
      const url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
      const image_url = ImageURL.create({url: {field: "url"}, x: {field: "x"}, y: {field: "y"}, w: 10, h: 10})
      const renderer_view = await create_glyph_renderer_view(image_url, {url: [url, url, url], x: [0, 20, 40], y: [0, 20, 40]})
      renderer_view.model.data_source.selected.indices = [1]
      await renderer_view.ready

      const glyph = renderer_view.glyph
      for (let i = 0; i < 100 && !glyph.image.every((image) => image != null); i++) {
        glyph.paint(glyph.canvas.create_layer().ctx, new Int32Array([0, 1, 2]))
        await delay(10)
      }
      expect(glyph.image.every((image) => image != null)).to.be.true

      const ctx = glyph.canvas.create_layer().ctx
      using draw_image = restorable(sinon.spy(ctx, "drawImage"))
      renderer_view.paint(ctx)
      expect(draw_image.callCount).to.be.equal(3)
    })
  })
})
