import {assert} from "@bokehjs/core/util/assert"
import {Stack} from "@bokehjs/models/expressions/stack"
import {isExpr, isField} from "@bokehjs/core/vectorization"
import {PathPlacement} from "@bokehjs/models/graphics/path_placement"
import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {expect_pixel} from "#framework/pixels"

import {figure} from "@bokehjs/api/plotting"
import {DEFAULT_TOOLS} from "@bokehjs/api/figure"
import {construct} from "@bokehjs/core/has_props"
import type {HasProps, HasPropsClass, ModelAttrs} from "@bokehjs/core/has_props"
import {
  Circle, ColumnDataSource, GeometryDataSource, HoverTool, LinearAxis,
  NormalHead, Segment, Text, Toolbar,
} from "@bokehjs/models"

describe("in api/plotting module", () => {
  describe("figure()", () => {
    describe("should support 'tools' option", () => {
      it("with default value", () => {
        const p = figure()
        expect(p.toolbar.tools.length).to.be.equal(DEFAULT_TOOLS.length)
        expect(p.toolbar_location).to.be.equal("right")
      })

      it("with an empty list", () => {
        const p = figure({tools: []})
        expect(p.toolbar.tools).to.be.equal([])
        expect(p.toolbar_location).to.be.equal("right")
      })

      it("with a string of tool names", () => {
        const p = figure({tools: "pan, reset"})
        expect(p.toolbar.tools.map((tool) => tool.type)).to.be.equal(["PanTool", "ResetTool"])
      })

      it("with null value", () => {
        const p = figure({tools: null})
        expect(p.toolbar.tools).to.be.equal([])
        expect(p.toolbar_location).to.be.null
      })

      it("with null value and explicit toolbar_location", () => {
        const p = figure({tools: null, toolbar_location: "above"})
        expect(p.toolbar.tools).to.be.equal([])
        expect(p.toolbar_location).to.be.equal("above")
      })

      it("with null value and toolbar", () => {
        expect(() => figure({tools: null, toolbar: Toolbar.create()})).to.throw(Error)
      })
    })

    describe("glyph methods", () => {
      it("should instantiate glyphs through their public factory", () => {
        let create_calls = 0

        class FactoryCircle extends Circle {
          static override create<T extends HasProps>(
            this: HasPropsClass<T>, attrs?: ModelAttrs<T>,
          ): T {
            create_calls += 1
            return construct(this, attrs)
          }
        }

        const renderer = figure()._glyph(FactoryCircle, "factory_circle", ["x", "y", "radius"], [])
        expect(renderer.glyph).to.be.instanceof(FactoryCircle)
        expect(create_calls).to.be.equal(5)
      })

      it("should validate arguments", () => {
        const source = ColumnDataSource.create()

        const gr0 = figure().circle()
        expect(gr0.glyph.x).to.be.equal({field: "x"})
        expect(gr0.glyph.y).to.be.equal({field: "y"})
        expect(gr0.glyph.properties.radius.is_unset).to.be.true
        expect(gr0.data_source).to.not.be.equal(source)

        const gr1 = figure().circle({source})
        expect(gr1.glyph.x).to.be.equal({field: "x"})
        expect(gr1.glyph.y).to.be.equal({field: "y"})
        expect(gr1.glyph.properties.radius.is_unset).to.be.true
        expect(gr1.data_source).to.be.identical(source)

        const gr2 = figure().circle(5, 10, 0.5)
        expect(gr2.glyph.x).to.be.equal({value: 5})
        expect(gr2.glyph.y).to.be.equal({value: 10})
        expect(gr2.glyph.radius).to.be.equal({value: 0.5})
        expect(gr2.data_source).to.not.be.equal(source)

        const gr3 = figure().circle(5, 10, 0.5, {source})
        expect(gr3.glyph.x).to.be.equal({value: 5})
        expect(gr3.glyph.y).to.be.equal({value: 10})
        expect(gr3.glyph.radius).to.be.equal({value: 0.5})
        expect(gr3.data_source).to.be.equal(source)

        const gr4 = figure().circle([1, 2, 3], [4, 5, 6], [7, 8, 9])
        expect(gr4.glyph.x).to.be.equal({field: "x"})
        expect(gr4.glyph.y).to.be.equal({field: "y"})
        expect(gr4.glyph.radius).to.be.equal({field: "radius"})
        expect(gr4.data_source).to.not.be.equal(source)

        const gr5 = figure().circle([1, 2, 3], [4, 5, 6], [7, 8, 9], {source})
        expect(gr5.glyph.x).to.be.equal({field: "x"})
        expect(gr5.glyph.y).to.be.equal({field: "y"})
        expect(gr5.glyph.radius).to.be.equal({field: "radius"})
        expect(gr5.data_source).to.be.equal(source)

        const gr6 = figure().circle({field: "X"}, {field: "Y"}, 0.5)
        expect(gr6.glyph.x).to.be.equal({field: "X"})
        expect(gr6.glyph.y).to.be.equal({field: "Y"})
        expect(gr6.glyph.radius).to.be.equal({value: 0.5})
        expect(gr6.data_source).to.not.be.equal(source)

        const gr7 = figure().circle({field: "X"}, {field: "Y"}, 0.5, {source})
        expect(gr7.glyph.x).to.be.equal({field: "X"})
        expect(gr7.glyph.y).to.be.equal({field: "Y"})
        expect(gr7.glyph.radius).to.be.equal({value: 0.5})
        expect(gr7.data_source).to.be.equal(source)

        const gr8 = figure().circle({field: "X"}, {field: "Y"}, {field: "R"})
        expect(gr8.glyph.x).to.be.equal({field: "X"})
        expect(gr8.glyph.y).to.be.equal({field: "Y"})
        expect(gr8.glyph.radius).to.be.equal({field: "R"})
        expect(gr8.data_source).to.not.be.equal(source)

        const gr9 = figure().circle({field: "X"}, {field: "Y"}, {field: "R"}, {source})
        expect(gr9.glyph.x).to.be.equal({field: "X"})
        expect(gr9.glyph.y).to.be.equal({field: "Y"})
        expect(gr9.glyph.radius).to.be.equal({field: "R"})
        expect(gr9.data_source).to.be.equal(source)

        const gr10 = figure().circle({field: "X"}, {field: "Y"}, {field: "R"}, {x: {field: "X1"}, source})
        expect(gr10.glyph.x).to.be.equal({field: "X1"})
        expect(gr10.glyph.y).to.be.equal({field: "Y"})
        expect(gr10.glyph.radius).to.be.equal({field: "R"})
        expect(gr10.data_source).to.be.equal(source)

        expect(() => {
          // @ts-ignore TS2575: No overload expects 2 arguments, (...)
          figure().circle(5, 10)
        }).to.throw(Error, /^wrong number of arguments/)

        expect(() => {
          // @ts-ignore TS2559: Type '0' has no properties in common with type 'Partial<CircleArgs>'
          figure().circle(5, 10, 0.5, 0)
        }).to.throw(Error, /^expected optional arguments/)

        expect(() => {
          // @ts-ignore TS2353: Object literal may only specify known properties, (...)
          figure().circle(5, 10, {source}, 0)
        }).to.throw(Error, /^invalid value for 'radius' parameter at position 2/)
      })

      it("should support '_units' auxiliary properties", () => {
        const p = figure()
        const attrs = {x: 0, y: 0, inner_radius: 1, outer_radius: 2}

        const r0 = p.annular_wedge({...attrs})
        expect(r0.glyph.start_angle).to.be.equal({field: "start_angle"})
        expect(r0.glyph.end_angle).to.be.equal({field: "end_angle"})

        const r1 = p.annular_wedge({
          ...attrs,
          start_angle: [0, 120, 240],
          end_angle: [60, 180, 300], end_angle_units: "deg",
        })
        expect(r1.glyph.start_angle).to.be.equal({field: "start_angle"})
        expect(r1.glyph.end_angle).to.be.equal({field: "end_angle", units: "deg"})

        const r2 = p.annular_wedge({
          ...attrs,
          start_angle: [0, 120, 240], start_angle_units: "deg",
          end_angle: [60, 180, 300],
        })
        expect(r2.glyph.start_angle).to.be.equal({field: "start_angle", units: "deg"})
        expect(r2.glyph.end_angle).to.be.equal({field: "end_angle"})

        const r3 = p.annular_wedge({
          ...attrs,
          start_angle: [0, 120, 240], start_angle_units: "deg",
          end_angle: [60, 180, 300], end_angle_units: "deg",
        })
        expect(r3.glyph.start_angle).to.be.equal({field: "start_angle", units: "deg"})
        expect(r3.glyph.end_angle).to.be.equal({field: "end_angle", units: "deg"})

        const r4 = p.annular_wedge({
          ...attrs,
          start_angle: 120,
          end_angle: 180, end_angle_units: "deg",
        })
        expect(r4.glyph.start_angle).to.be.equal({value: 120})
        expect(r4.glyph.end_angle).to.be.equal({value: 180, units: "deg"})

        const r5 = p.annular_wedge({
          ...attrs,
          start_angle: 120, start_angle_units: "deg",
          end_angle: 180,
        })
        expect(r5.glyph.start_angle).to.be.equal({value: 120, units: "deg"})
        expect(r5.glyph.end_angle).to.be.equal({value: 180})

        const r6 = p.annular_wedge({
          ...attrs,
          start_angle: 120, start_angle_units: "deg",
          end_angle: 180, end_angle_units: "deg",
        })
        expect(r6.glyph.start_angle).to.be.equal({value: 120, units: "deg"})
        expect(r6.glyph.end_angle).to.be.equal({value: 180, units: "deg"})

        expect(() => p.annular_wedge({...attrs, start_angle_units: "deg"})).to.throw(Error)
        expect(() => p.annular_wedge({...attrs, end_angle_units: "deg"})).to.throw(Error)
      })

      it("should preserve null image dimensions with explicit units", () => {
        const {glyph, data_source} = figure().image_url({
          url: ["image.png"], x: [1], y: [2],
          w: null, w_units: "screen", h: {value: null}, h_units: "screen",
        })
        for (const prop of [glyph.properties.w, glyph.properties.h]) {
          expect(prop.get_value()).to.be.equal({value: null, units: "screen"})
          expect(prop.uniform(data_source).get(0)).to.be.null
        }
      })

      describe("text()", () => {
        it("should support bounding box visuals in all glyph states", () => {
          const r = figure().text({
            x: 0, y: 0, text: "a",
            background_fill_color: "white", border_line_color: "black", border_line_width: 2,
            hover_border_line_color: "red",
          })
          assert(r.nonselection_glyph instanceof Text)
          assert(r.muted_glyph instanceof Text)
          assert(r.hover_glyph instanceof Text)

          expect(r.glyph.background_fill_color).to.be.equal({value: "white"})
          expect(r.glyph.border_line_width).to.be.equal({value: 2})

          expect(r.nonselection_glyph.background_fill_alpha).to.be.equal({value: 0.1})
          expect(r.nonselection_glyph.border_line_alpha).to.be.equal({value: 0.1})
          expect(r.muted_glyph.background_fill_alpha).to.be.equal({value: 0.2})
          expect(r.muted_glyph.border_line_alpha).to.be.equal({value: 0.2})

          expect(r.hover_glyph.background_fill_color).to.be.equal({value: "white"})
          expect(r.hover_glyph.border_line_color).to.be.equal({value: "red"})
          expect(r.hover_glyph.border_line_width).to.be.equal({value: 2})
        })

        it("should apply 'alpha' but not 'color' to bounding box visuals", () => {
          const r = figure().text({x: 0, y: 0, text: "a", color: "red", alpha: 0.5})
          expect(r.glyph.text_color).to.be.equal({value: "red"})
          expect(r.glyph.text_alpha).to.be.equal({value: 0.5})
          expect(r.glyph.background_fill_color).to.be.equal({value: null})
          expect(r.glyph.background_fill_alpha).to.be.equal({value: 0.5})
          expect(r.glyph.border_line_color).to.be.equal({value: null})
          expect(r.glyph.border_line_alpha).to.be.equal({value: 0.5})
        })
      })

      describe("quiver()", () => {
        it("computes scaled endpoints from arrays and forwards arrow options", () => {
          const r = figure().quiver(new Float64Array([1, 2]), [3, 4], new Float32Array([-2, 0]), [0, 3], {scale: 0.5, end: null})
          const {x1, y1} = r.glyph
          assert(isField(x1) && isField(y1))
          expect(r.data_source.get_field(x1.field)).to.be.equal([0, 2])
          expect(r.data_source.get_field(y1.field)).to.be.equal([3, 5.5])
          expect(r.glyph.path_markings.length).to.be.equal(0)
        })

        it("updates named endpoints when source data or scale changes", () => {
          const source = ColumnDataSource.create({data: {x: [1], y: [2], u: [3], v: [-4]}})
          const r = figure().quiver({x: "x", y: "y", u: "u", v: "v", source})
          const {x1, y1} = r.glyph
          assert(isExpr(x1) && x1.expr instanceof Stack)
          assert(isExpr(y1) && y1.expr instanceof Stack)
          expect(x1.expr.v_compute(source)).to.be.equal(new Float64Array([4]))
          expect(y1.expr.v_compute(source)).to.be.equal(new Float64Array([-2]))
          source.patch({u: [[0, 7]]})
          expect(x1.expr.v_compute(source)).to.be.equal(new Float64Array([8]))
          x1.expr.weights = [1, 2]
          expect(x1.expr.v_compute(source)).to.be.equal(new Float64Array([15]))
        })

        it("renders a missing vector only after its component is patched to zero", async () => {
          const source = ColumnDataSource.create({data: {x: [0, 1], y: [0, 0], u: [null, 0], v: [1, 1]}})
          const p = fig([200, 200], {
            x_range: [-0.5, 1.5], y_range: [-0.5, 1.5], x_axis_type: null, y_axis_type: null,
            background_fill_color: "white",
          })
          p.quiver("x", "y", "u", "v", {source, line_color: "red", line_width: 6})
          const {view} = await display(p)
          const red = [255, 0, 0, 255]
          // Sample the midpoint of each arrow shaft.
          expect_pixel(view, [0, 0.5], [255, 255, 255, 255])
          expect_pixel(view, [1, 0.5], red)

          source.patch({u: [[0, 0]]})
          await view.ready
          expect_pixel(view, [0, 0.5], red)
          expect_pixel(view, [1, 0.5], red)
        })

        it("rejects mismatched lengths and literal coordinates with a source", () => {
          const p = figure()
          expect(() => p.quiver([1], [2], [], [4])).to.throw(Error)
          expect(() => p.quiver([1], "y", "u", "v", {source: {y: [2], u: [3], v: [4]}})).to.throw(Error)
        })
      })

      describe("arrow()", () => {
        it("should construct an annotation segment with the supplied coordinates", () => {
          const renderer = figure().arrow(10, 20, 1, 2)
          expect(renderer.glyph).to.be.instanceof(Segment)
          expect(renderer.level).to.be.equal("annotation")
          expect([renderer.glyph.x0, renderer.glyph.y0, renderer.glyph.x1, renderer.glyph.y1])
            .to.be.equal([{value: 10}, {value: 20}, {value: 1}, {value: 2}])
        })

        for (const node of ["start", "end"] as const) {
          it(`should place the supplied ${node} head with its inset`, () => {
            const head = NormalHead.create({size: 10})
            const renderer = figure().arrow({start: null, end: null, [node]: head, [`${node}_inset`]: 3})
            const [path_marking] = renderer.glyph.path_markings
            expect(renderer.glyph.path_markings.length).to.be.equal(1)
            assert(path_marking instanceof PathPlacement)
            expect(path_marking.marking).to.be.identical(head)
            expect(path_marking.positions).to.be.equal({value: node})
            expect(path_marking.inset).to.be.equal({value: 3})
          })
        }
      })
    })

    it("should support singular and plural accessors", () => {
      const hover = HoverTool.create()
      const p = figure({x_axis_label: "X0", y_axis_label: "Y0"})
      p.add_tools(hover)
      p.scatter(0, 0, {legend_label: "circle"})

      expect(p.xaxes.length).to.be.equal(1)
      expect(p.yaxes.length).to.be.equal(1)
      expect(p.axes.length).to.be.equal(2)
      expect(p.xaxis).to.be.identical(p.xaxes[0])
      expect(p.yaxis).to.be.identical(p.yaxes[0])
      expect(p.axis).to.be.identical(p.axes[0])
      expect(p.xgrid).to.be.identical(p.xgrids[0])
      expect(p.ygrid).to.be.identical(p.ygrids[0])
      expect(p.grid).to.be.identical(p.grids[0])
      expect(p.legend).to.be.identical(p.legends[0])
      expect(p.hover).to.be.identical(hover)
      expect([...p.hovers]).to.be.equal([hover])

      expect(p.xaxes.map((axis) => axis.axis_label)).to.be.equal(["X0"])
      expect(p.yaxes.map((axis) => axis.axis_label)).to.be.equal(["Y0"])

      p.add_layout(LinearAxis.create(), "left")
      p.add_layout(LinearAxis.create(), "right")

      p.add_layout(LinearAxis.create(), "above")
      p.add_layout(LinearAxis.create(), "below")

      expect(p.xaxes.length).to.be.equal(3)
      expect(p.yaxes.length).to.be.equal(3)
      expect(p.axes.length).to.be.equal(6)

      p.xaxes.axis_label = "X1"
      p.yaxes.axis_label = "Y1"

      expect(p.xaxes.map((axis) => axis.axis_label)).to.be.equal(["X1", "X1", "X1"])
      expect(p.yaxes.map((axis) => axis.axis_label)).to.be.equal(["Y1", "Y1", "Y1"])

      p.xaxes.forEach((axis) => axis.axis_label = "X2")
      p.yaxes.forEach((axis) => axis.axis_label = "Y2")

      expect(p.xaxes.map((axis) => axis.axis_label)).to.be.equal(["X2", "X2", "X2"])
      expect(p.yaxes.map((axis) => axis.axis_label)).to.be.equal(["Y2", "Y2", "Y2"])

      expect(p.select(LinearAxis).first).to.be.instanceof(LinearAxis)
      p.select(LinearAxis).axis_label = "X3"

      expect(p.axes.map((axis) => axis.axis_label)).to.be.equal(["X3", "X3", "X3", "X3", "X3", "X3"])

      const empty = figure({x_axis_type: null, y_axis_type: null, tools: []})

      expect(empty.xaxes.first).to.be.undefined
      expect(empty.yaxes.first).to.be.undefined
      expect(empty.grids.first).to.be.undefined
      expect(empty.legends.first).to.be.undefined
      expect(empty.hovers.first).to.be.undefined
      expect(() => empty.xaxis).to.throw(Error, /Use plot\.xaxes/)
      expect(() => empty.yaxis).to.throw(Error, /Use plot\.yaxes/)
      expect(() => empty.grid).to.throw(Error, /Use plot\.grids/)
      expect(() => empty.legend).to.throw(Error, /Use plot\.legends/)
      expect(() => empty.hover).to.throw(Error, /Use plot\.hovers/)
    })

    it("should order legend_group items like Python", () => {
      const labels = (group: unknown[]) => {
        const p = figure()
        const source = ColumnDataSource.create({data: {x: group.map((_, i) => i), y: group.map((_, i) => i), group}})
        p.scatter({x: {field: "x"}, y: {field: "y"}, source, legend_group: "group"})
        return p.legend.items.map((item) => item.label)
      }

      // numbers numerically, not as strings
      expect(labels([10, 2, 1, 2])).to.be.equal([{value: "1"}, {value: "2"}, {value: "10"}])
      // strings lexicographically
      expect(labels(["b", "c", "a", "b"])).to.be.equal([{value: "a"}, {value: "b"}, {value: "c"}])
      // values that can't be ordered against each other in first appearance order
      expect(labels([2, "a", 1, null])).to.be.equal([{value: "2"}, {value: "a"}, {value: "1"}, {value: "null"}])
    })

    it("should throw if multiple legend_* attributes are provided", () => {
      expect(() => figure().scatter(0, 0, {legend_label: "circle", legend_field: "circle"})).to.throw()
    })
  })
})

describe("MultiScatter plotting API", () => {
  it("creates grouped column sources and preserves an explicit source", () => {
    const p = figure()
    const source = ColumnDataSource.create({data: {xs: [[1, 3]], ys: [[2, 4]]}})
    const explicit: ColumnDataSource = p.multi_scatter({source}).data_source
    expect(explicit).to.be.identical(source)
    expect(p.multi_scatter([[1]], [[2]]).data_source.data).to.be.equal({xs: [[1]], ys: [[2]]})
    const default_source: ColumnDataSource = p.multi_scatter().data_source
    expect(default_source).to.be.instanceof(ColumnDataSource)
    const grouped: ColumnDataSource = p.multi_scatter([[1, 3]], [[2, 4]], {size: 12, angle: 0.25, marker: "square"}).data_source
    expect(grouped.data).to.be.equal({xs: [[1, 3]], ys: [[2, 4]]})
  })

  it("rejects geometry sources without changing their attributes", () => {
    const p = figure()
    const source = GeometryDataSource.create({geometries: [{type: "Point", coordinates: [1, 2]}], data: {name: ["site"]}})
    const original = source.data
    // @ts-expect-error MultiScatter requires a column source
    expect(() => p.multi_scatter({source})).to.throw(Error, /requires a ColumnarDataSource/)
    expect(source.data).to.be.identical(original)
    expect(source.data).to.be.equal({name: ["site"]})
    expect(p.renderers).to.be.equal([])
  })

  it("rejects geometry arguments without changing column data", () => {
    const p = figure()
    const source = ColumnDataSource.create({data: {xs: [[1]], ys: [[2]]}})
    const original = source.data
    // @ts-expect-error MultiScatter has no geometry input
    expect(() => p.multi_scatter({source, geometry: "geometry", fill_color: ["red"]})).to.throw(Error, /unknown property MultiScatter.geometry/)
    expect(source.data).to.be.identical(original)
    expect(source.data).to.be.equal({xs: [[1]], ys: [[2]]})
    expect(p.renderers).to.be.equal([])
  })
})
