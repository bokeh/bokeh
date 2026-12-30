import {expect, expect_instanceof} from "#framework/assertions"

import {
  PanTool, TapTool, SaveTool, BoxSelectTool, HoverTool,
  ToolProxy, BoxAnnotation, GlyphRenderer, CrosshairTool, MenuItem,
} from "@bokehjs/models"

import {gridplot, group_tools} from "@bokehjs/api/gridplot"
import {figure} from "@bokehjs/api/figure"

describe("api/gridplot module", () => {
  it("keeps the proxy's derived visibility local to the toolbar", () => {
    const hidden = PanTool.create({visible: false})
    const proxy = ToolProxy.create({tools: [hidden]})
    expect(proxy.visible).to.be.false
    expect(proxy.properties.visible.syncable).to.be.false
    expect(ToolProxy.create({tools: [hidden, PanTool.create()]}).visible).to.be.true
  })

  it("should support group_tools() function", () => {
    const pan0 = PanTool.create({dimensions: "both"})
    const pan1 = PanTool.create({dimensions: "both"})
    const pan2 = PanTool.create({dimensions: "width"})
    const pan3 = PanTool.create({dimensions: "width"})
    const pan4 = PanTool.create({dimensions: "width"})
    const pan5 = PanTool.create({dimensions: "height"})
    const tap0 = TapTool.create({behavior: "select"})
    const tap1 = TapTool.create({behavior: "select"})
    const tap2 = TapTool.create({behavior: "inspect"})
    const save0 = SaveTool.create({filename: "foo.png"})
    const save1 = SaveTool.create({filename: "foo.png"})
    const select0 = BoxSelectTool.create({overlay: BoxAnnotation.create()})
    const select1 = BoxSelectTool.create({overlay: BoxAnnotation.create()})
    const select2 = BoxSelectTool.create({overlay: BoxAnnotation.create()})
    const hover0 = HoverTool.create({renderers: [GlyphRenderer.create()]})
    const hover1 = HoverTool.create({renderers: [GlyphRenderer.create()]})
    const hover2 = HoverTool.create({renderers: [GlyphRenderer.create()]})

    const tools = group_tools([
      pan0, tap0, pan2, pan1, tap1, pan5, pan4, pan3, tap2, save0,
      save1, select0, hover0, hover1, select1, select2, hover2,
    ], (_cls, group) => {
      return group[0] instanceof SaveTool ? SaveTool.create() : null
    })

    expect(tools.length).to.be.equal(8)
    const [t0, t1, t2, t3, t4, t5, t6, t7] = tools

    expect_instanceof(t0, ToolProxy)
    expect_instanceof(t1, ToolProxy)
    expect_instanceof(t2, PanTool)
    expect_instanceof(t3, ToolProxy)
    expect_instanceof(t4, TapTool)
    expect_instanceof(t5, SaveTool)
    expect_instanceof(t6, ToolProxy)
    expect_instanceof(t7, ToolProxy)

    expect(t0.tools).to.be.equal([pan0, pan1])
    expect(t1.tools).to.be.equal([pan2, pan4, pan3])
    expect(t2).to.be.equal(pan5)
    expect(t3.tools).to.be.equal([tap0, tap1])
    expect(t4).to.be.equal(tap2)
    expect(t5).to.not.be.equal(save0)
    expect(t5).to.not.be.equal(save1)
    expect(t5.filename).to.be.equal(null)
    expect(t6.tools).to.be.equal([select0, select1, select2])
    expect(t7.tools).to.be.equal([hover0, hover1, hover2])
  })

  it("merges crosshairs with readouts and keeps the proxy overflow menu working", () => {
    const plain = CrosshairTool.create()
    const first = CrosshairTool.create()
    const second = CrosshairTool.create()
    first.add_axis_labels({side: "left"})
    second.add_axis_labels({side: "right"})

    const grouped = group_tools([plain, first, second])
    expect(grouped.length).to.be.equal(1)
    const proxy = grouped[0]
    expect_instanceof(proxy, ToolProxy)
    expect(proxy.tools).to.be.equal([plain, first, second])

    const item = proxy.menu_item().menu?.items[0]
    expect_instanceof(item, MenuItem)
    const toggle = item.action as () => void
    toggle()
    expect(plain.show_axis_labels).to.be.true
    expect(first.show_axis_labels).to.be.false
    expect(second.show_axis_labels).to.be.false

    const later = CrosshairTool.create()
    const dynamic = ToolProxy.create({tools: [CrosshairTool.create(), later]})
    expect(dynamic.menu).to.be.null
    later.add_axis_labels({side: "left"})
    expect(dynamic.menu).to.not.be.null
  })

  describe("implements gridplot() function", () => {
    it("that supports flat arrays and ncols", async () => {
      const p0 = figure()
      const p1 = figure()
      const p2 = figure()
      const p3 = figure()

      p0.scatter([0, 1, 2], [0, 1, 2], {size: 10, color: "red"})
      p1.scatter([0, 1, 2], [0, 1, 2], {size: 20, color: "green"})
      p2.scatter([0, 1, 2], [0, 1, 2], {size: 30, color: "blue"})
      p3.scatter([0, 1, 2], [0, 1, 2], {size: 40, color: "yellow"})

      const gp = gridplot([p0, null, p1, p2, undefined, p3], {ncols: 2})
      expect(gp.children).to.be.equal([
        [p0, 0, 0],
        [p1, 1, 0], [p2, 1, 1],
        [p3, 2, 1],
      ])
    })

    it("that allows to merge toolbars' active_* and other properties (issue #13265)", () => {
      const p1 = figure({active_inspect: null})
      const p2 = figure({active_inspect: null})
      const p3 = figure({active_inspect: null})

      const gp0 = gridplot([[p1, p2, p3]], {merge_tools: true})
      expect(gp0.toolbar.active_inspect).to.be.null

      const gp1 = gridplot([[p1, p2, p3]], {merge_tools: false})
      expect(gp1.toolbar.active_inspect).to.be.equal("auto")

      const p4 = figure({active_inspect: null})
      const p5 = figure({active_inspect: null})
      const p6 = figure({active_inspect: "auto"})

      const gp2 = gridplot([[p4, p5, p6]], {merge_tools: true})
      expect(gp2.toolbar.active_inspect).to.be.equal("auto")
    })
  })
})
