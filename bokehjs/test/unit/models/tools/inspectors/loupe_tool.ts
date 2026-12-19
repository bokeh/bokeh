import {expect, expect_instanceof, expect_not_null} from "#framework/assertions"
import {actions, xy} from "#framework/interactive"
import {display, fig} from "#framework/layouts"

import {group_tools} from "@bokehjs/api/gridplot"
import {polar_figure} from "@bokehjs/api/polar_figure"
import type {OutputBackend} from "@bokehjs/core/enums"
import {bounding_box} from "@bokehjs/core/dom"
import {ValidationError} from "@bokehjs/core/properties"
import {execute} from "@bokehjs/core/util/callbacks"
import {color2rgba, transparent} from "@bokehjs/core/util/color"
import {isFunction} from "@bokehjs/core/util/types"
import type {Menu} from "@bokehjs/models"
import {CrosshairTool, HoverTool, LoupeTool, MenuItem, PanTool, ToolProxy} from "@bokehjs/models"

const {floor} = Math

function pixel(lens: Element, dx = 0, dy = 0): number[] {
  const canvas = lens.querySelector("canvas")!
  const ratio = canvas.width/canvas.offsetWidth
  const x = floor(canvas.width/2 + dx*ratio)
  const y = floor(canvas.height/2 + dy*ratio)
  return Array.from(canvas.getContext("2d")!.getImageData(x, y, 1, 1).data)
}

function lens_svg(lens: Element): SVGSVGElement {
  return lens.querySelector(".bk-layer")!.shadowRoot!.querySelector("svg")!
}

const marks = [
  [0, 0, "red"], [2, 0, "lime"], [2, 2, "blue"], [0, 2, "magenta"],
  [1, 0, "cyan"], [2, 1, "yellow"], [1, 2, "black"], [0, 1, "purple"],
  [1, 1, "orange"],
] as const

const positions = [
  ["Top left", "top_left", "top_left"],
  ["Top", "top", "top_center"],
  ["Top right", "top_right", "top_right"],
  ["Left", "left", "center_left"],
  ["Center", "center", "center_center"],
  ["Right", "right", "center_right"],
  ["Bottom left", "bottom_left", "bottom_left"],
  ["Bottom", "bottom", "bottom_center"],
  ["Bottom right", "bottom_right", "bottom_right"],
] as const

function checked_locations(tool: LoupeTool) {
  return tool.menu.flatMap((item) => item instanceof MenuItem && isFunction(item.checked) && item.checked() ? [item.label] : [])
}

async function choose_location(menu: Menu, label: string) {
  const item = menu.items.find((entry) => entry instanceof MenuItem && entry.label == label)
  expect_instanceof(item, MenuItem)
  await execute(item.action!, menu, {item})
}

async function setup(output_backend: OutputBackend = "canvas") {
  const tool = LoupeTool.create({size: 96})
  const plot = fig([320, 280], {output_backend, x_range: [0, 2], y_range: [0, 2], tools: [tool]})
  const renderer = plot.scatter(marks.map(([x]) => x), marks.map(([, y]) => y), {
    marker: "square", size: 12, color: marks.map(([, , color]) => color), line_color: null,
  })
  const {view} = await display(plot)
  const {shadow_el, el: canvas_el} = view.canvas_view
  const ui = actions(view, {pause: 0})

  async function move(x = 1, y = 1) {
    await ui.hover(xy(x, y), undefined, 2)
    return shadow_el.querySelector<HTMLElement>(".bk-loupe")
  }

  async function inspect(x = 1, y = 1) {
    const lens = await move(x, y)
    expect_not_null(lens)
    return lens
  }

  return {tool, plot, renderer, view, canvas_el, move, inspect}
}

describe("LoupeTool", () => {
  it("registers the loupe alias as a move inspector", () => {
    const [tool] = fig([320, 280], {tools: "loupe"}).toolbar.inspectors
    expect_instanceof(tool, LoupeTool)
    expect(tool.event_type).to.be.equal("move")
  })

  it("defaults to a pointer-following 160 pixel lens with threefold magnification", () => {
    const {location, size, magnification} = LoupeTool.create()
    expect([location, size, magnification]).to.be.equal(["auto", 160, 3])
  })

  it("separates Follow pointer from the nine fixed positions in reading order", () => {
    const labels = LoupeTool.create().menu.map((item) => item instanceof MenuItem ? item.label : null)
    expect(labels).to.be.equal(["Follow pointer", null, ...positions.map(([label]) => label)])
  })

  for (const [label, location] of [["Follow pointer", "auto"], ...positions] as const) {
    it(`activates the loupe at ${location} from the submenu`, async () => {
      const tool = LoupeTool.create({location: location == "auto" ? "center" : "auto", active: false})
      await choose_location(tool.menu_item().menu!, label)
      expect([tool.active, tool.location]).to.be.equal([true, location])
      expect(checked_locations(tool)).to.be.equal([label])
    })
  }

  it("activates and repositions both loupes from a merged toolbar", async () => {
    const tools = [LoupeTool.create({active: false}), LoupeTool.create({active: false})]
    const [proxy] = group_tools(tools)
    expect_instanceof(proxy, ToolProxy)
    await choose_location(proxy.menu_item().menu!, "Bottom")
    expect(tools.map(({active, location}) => [active, location])).to.be.equal([[true, "bottom"], [true, "bottom"]])
  })

  for (const location of ["upper_right", [0, 1]]) {
    it(`rejects location=${String(location)}`, () => {
      expect(LoupeTool.create().properties.location.valid(location)).to.be.false
    })
  }

  for (const attrs of [{size: 0}, {size: 1.5}, {magnification: 0}, {magnification: -1}, {magnification: Infinity}]) {
    it(`rejects ${Object.entries(attrs)[0].join("=")}`, () => {
      expect(() => LoupeTool.create(attrs)).to.throw(ValidationError)
    })
  }

  for (const [x, y, color] of marks.slice(0, -1)) {
    it(`magnifies the ${color} mark at (${x}, ${y}) and clips outside the frame`, async () => {
      const {inspect, view, canvas_el} = await setup()
      const lens = await inspect(x, y)
      const dx = (1 - x)*12
      const dy = (y - 1)*12
      expect(pixel(lens, dx, dy)).to.be.equal(color2rgba(color))
      expect(pixel(lens, -dx, -dy)).to.be.equal(transparent())
      const box = bounding_box(lens, canvas_el)
      expect(box.intersection(view.frame.bbox)).to.be.equal(box)
    })
  }

  for (const [label, location, anchor] of positions) {
    if (location != anchor) {
      it(`checks ${label} for the equivalent anchor ${anchor}`, () => {
        expect(checked_locations(LoupeTool.create({location: anchor}))).to.be.equal([label])
      })
    }

    it(`keeps the lens at ${location} while inspecting opposite corners`, async () => {
      const {tool, inspect, view, canvas_el} = await setup()
      tool.location = location
      const expected = view.frame.bbox.shrink_by(tool.size/2 + 8)[anchor]
      const first = await inspect(0, 0)
      expect(bounding_box(first, canvas_el).center).to.be.equal(expected)
      expect(pixel(first, 12, -12)).to.be.equal(color2rgba("red"))
      const last = await inspect(2, 2)
      expect(bounding_box(last, canvas_el).center).to.be.equal(expected)
    })
  }

  it("updates the sample as the pointer moves into the fixed lens", async () => {
    const {tool, inspect} = await setup()
    tool.location = "center"
    const lens = await inspect(0, 0)
    expect(pixel(lens, 12, -12)).to.be.equal(color2rgba("red"))
    await inspect()
    expect(pixel(lens)).to.be.equal(color2rgba("orange"))
  })

  it("repositions a stationary lens without copying SVG content again", async () => {
    const {tool, inspect, canvas_el} = await setup("svg")
    const lens = await inspect()
    const box = bounding_box(lens, canvas_el)
    const content = lens_svg(lens).lastElementChild
    tool.location = "top_right"
    expect(bounding_box(lens, canvas_el)).to.not.be.equal(box)
    tool.location = "auto"
    expect(bounding_box(lens, canvas_el)).to.be.equal(box)
    expect(lens_svg(lens).lastElementChild).to.be.identical(content)
  })

  it("keeps a fixed lens inside a frame smaller than the requested size", async () => {
    const {tool, inspect, view, canvas_el, plot} = await setup()
    tool.setv({location: "bottom_right", size: 200})
    const lens = await inspect(0, 2)
    plot.height = 150
    await view.ready
    const box = bounding_box(lens, canvas_el)
    expect(box.intersection(view.frame.bbox)).to.be.equal(box)
    expect(box.bottom_right).to.be.equal(view.frame.bbox.bottom_right)
  })

  it("updates the SVG viewport when lens settings change without another move", async () => {
    const {tool, inspect} = await setup("svg")
    const svg = lens_svg(await inspect())
    const content = svg.lastElementChild
    tool.setv({size: 64, magnification: 2})
    expect(svg.viewBox.baseVal.width).to.be.equal(32)
    expect(svg.lastElementChild).to.be.identical(content)
  })

  it("samples the rendered WebGL layer", async () => {
    const {inspect} = await setup("webgl")
    const lens = await inspect()
    expect(pixel(lens)).to.be.equal(color2rgba("orange"))
  })

  it("keeps the original scale when the sample is clipped", async () => {
    const {inspect} = await setup()
    const lens = await inspect(0, 0)
    // A 12px square centered at the corner extends 18px into the lens at 3x.
    expect(pixel(lens, 14, -14)).to.be.equal(color2rgba("red"))
    expect(pixel(lens, 22, -22)).to.not.be.equal(color2rgba("red"))
  })

  it("doesn't modify either plot range", async () => {
    const {inspect, plot} = await setup()
    await inspect(0, 2)
    expect([plot.x_range.interval, plot.y_range.interval]).to.be.equal([[0, 2], [0, 2]])
  })

  it("resamples after the range moves under a stationary pointer", async () => {
    const {inspect, plot, view} = await setup()
    const lens = await inspect()
    plot.x_range.setv({start: 1, end: 3})
    await view.ready
    expect(pixel(lens)).to.be.equal(color2rgba("yellow"))
  })

  for (const [start, end, location] of [[0, 360, "auto"], [300, 420, "top_left"]] as const) {
    it(`resamples a stationary loupe after zooming a polar plot spanning ${start}° to ${end}°`, async () => {
      const plot = polar_figure({
        width: 320, height: 320, toolbar_location: null, tools: [LoupeTool.create({location})],
        radial_range: [0, 10], angular_range: [start, end],
      })
      plot.scatter({radius: [9.6, 4.8], theta: [20, 20], size: 16, color: ["red", "blue"], line_color: null})
      const {view} = await display(plot)
      await actions(view, {pause: 0}).hover(xy(9.6, 20), undefined, 2)
      const lens = view.canvas_view.shadow_el.querySelector(".bk-loupe")
      expect_not_null(lens)
      expect(pixel(lens)).to.be.equal(color2rgba("red"))

      // Doubling the polar viewport scale moves the inner mark under the pointer.
      view.set_polar_viewport({x: 0, y: 0, scale: 2})
      await view.ready
      expect(pixel(lens)).to.be.equal(color2rgba("blue"))
    })
  }

  it("keeps the dragged mark under the lens when panning", async () => {
    const {inspect, plot, view} = await setup()
    plot.add_tools(PanTool.create())
    await view.ready
    const lens = await inspect()
    const {x_center, y_center} = view.frame.bbox
    await actions(view, {units: "screen"}).pan(xy(x_center, y_center), xy(x_center + 40, y_center), 4)
    await view.ready
    expect(plot.x_range.start < 0).to.be.true
    expect(pixel(lens)).to.be.equal(color2rgba("orange"))
  })

  it("clears old pixels after a renderer disappears", async () => {
    const {inspect, renderer, view} = await setup()
    const lens = await inspect()
    expect(pixel(lens)).to.be.equal(color2rgba("orange"))
    renderer.visible = false
    await view.ready
    expect(pixel(lens)).to.not.be.equal(color2rgba("orange"))
  })

  it("applies new lens settings without another move", async () => {
    const {inspect, tool} = await setup()
    const lens = await inspect()
    tool.setv({size: 64, magnification: 1})
    expect(lens.offsetWidth).to.be.equal(64)
    expect(pixel(lens, 12, 0)).to.not.be.equal(color2rgba("orange"))
  })

  for (const dimension of ["width", "height"] as const) {
    it(`shrinks the lens to fit the frame ${dimension} on resize`, async () => {
      const {inspect, plot, view, tool} = await setup()
      tool.size = 200
      const lens = await inspect(0, 2)
      plot[dimension] = 150
      await view.ready
      const size = view.frame.bbox[dimension]
      expect(size < tool.size).to.be.true
      expect([lens.offsetWidth, lens.offsetHeight]).to.be.equal([size, size])
    })
  }

  it("preserves the corner sample when the lens fills the frame", async () => {
    const {tool, inspect} = await setup()
    tool.size = 500
    const lens = await inspect(2, 2)
    expect(pixel(lens, -12, 12)).to.be.equal(color2rgba("blue"))
  })

  for (const location of ["auto", "top_left"] as const) {
    it(`hides outside the frame with location=${location}`, async () => {
      const {tool, inspect, move} = await setup()
      tool.location = location
      const lens = await inspect()
      await move(-0.1, 1)
      expect(lens.isConnected).to.be.false
    })
  }

  it("clears on deactivation and ignores moves while inactive", async () => {
    const {inspect, move, tool} = await setup()
    const lens = await inspect()
    tool.active = false
    expect(lens.isConnected).to.be.false
    expect(await move()).to.be.null
  })

  it("lets HoverTool inspect the same corner mark while the lens is offset", async () => {
    const {inspect, plot, view, renderer} = await setup()
    const hover = HoverTool.create({renderers: [renderer]})
    plot.add_tools(hover)
    await view.ready
    const lens = await inspect(0, 0)
    expect(renderer.get_selection_manager().inspectors.get(renderer)?.indices).to.be.equal([0])
    expect(pixel(lens, 12, -12)).to.be.equal(color2rgba("red"))
  })

  it("allows page scrolling when the loupe is the only active tool", async () => {
    const {view} = await setup()
    expect(getComputedStyle(view.canvas_view.events_el).touchAction).to.be.equal("auto")
  })

  it("restores the lens above the overlays after rebuilding the canvas", async () => {
    const {view, inspect} = await setup()
    const lens = await inspect()
    view.canvas_view.render()
    view.request_repaint()
    await view.ready
    expect(lens.previousElementSibling).to.be.identical(view.canvas_view.overlays_el)
  })

  it("reuses SVG content when only the viewport and crosshair move", async () => {
    const {inspect, view, plot} = await setup("svg")
    plot.add_tools(CrosshairTool.create())
    await view.ready
    const lens = await inspect()
    const svg = lens_svg(lens)
    const initial = svg.getAttribute("viewBox")
    const content = svg.lastElementChild
    await inspect(0, 0)
    await view.ready
    expect(svg.getAttribute("viewBox")).to.not.be.equal(initial)
    expect(svg.lastElementChild).to.be.identical(content)
  })

  it("refreshes SVG content when the plot repaints", async () => {
    const {inspect, renderer, view} = await setup("svg")
    const lens = await inspect()
    const svg = lens_svg(lens)
    const content = svg.lastElementChild
    renderer.visible = false
    await view.ready
    expect(svg.lastElementChild).to.not.be.identical(content)
  })
})
