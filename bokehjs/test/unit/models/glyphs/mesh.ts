import {render} from "preact"
import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {color2hex} from "@bokehjs/core/util/color"
import {Document} from "@bokehjs/document"
import {MeshDataSource} from "@bokehjs/models/sources/mesh_data_source"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import type {TooltipVars} from "@bokehjs/models/tools/inspectors/hover_tool"

function mesh(by_id = true) {
  return MeshDataSource.create({
    vertices: {id: [10, 20, 30, 40], x: [0, 2, 2, 0], y: [0, 0, 2, 2]},
    cells: {vertices: by_id ? [[10, 20, 30], [10, 30, 40]] : [[0, 1, 2], [0, 2, 3]], value: [1, 2], color: ["red", "blue"]},
    vertex_id_field: by_id ? "id" : null,
  })
}

function rename_vertex(doc: Document, source: MeshDataSource) {
  const copy = Document.from_json(doc.to_json())
  const other = copy.get_model_by_id(source.id) as MeshDataSource
  const events: Parameters<Document["create_json_patch"]>[0] = []
  copy.on_change((event) => events.push(event))
  const vertices = other.vertices as ColumnDataSource
  const cells = other.cells as ColumnDataSource
  vertices.patch({id: [[0, 100]], x: [[0, -0.5]]})
  cells.patch({vertices: [[0, [100, 20, 30]], [1, [100, 30, 40]]]})
  return {copy, events}
}

describe("Mesh rendering", () => {
  for (const output_backend of ["canvas", "webgl", "svg"] as const) {
    describe(output_backend, () => {
      function make_plot() {
        return fig([320, 320], {output_backend, x_range: [-1, 4], y_range: [-1, 4]})
      }

      async function empty_mesh() {
        const vertices = ColumnDataSource.create({data: {x: [], y: []}})
        const cells = ColumnDataSource.create({data: {vertices: []}})
        const source = MeshDataSource.create({vertices, cells})
        const plot = make_plot()
        const renderer = plot.geometry({source})
        const {view} = await display(plot)
        const glyph = view.owner.get_one(renderer).glyph as GeometryView
        return {source, view, glyph, vertices, cells}
      }

      it("renders cells streamed into an initially empty mesh", async () => {
        const {view, glyph, vertices, cells} = await empty_mesh()
        expect(glyph.data_size).to.be.equal(0)
        vertices.stream({x: [0, 1, 2, 0, 1, 2], y: [0, 0, 0, 1, 1, 1]})
        cells.stream({vertices: [[0, 1, 4, 3], [1, 2, 5, 4]]})
        await view.ready
        expect(glyph.data_size).to.be.equal(2)
        expect(glyph.screen_coordinates(1)[0][2]).to.be.similar(glyph.renderer.xscale.compute(2), 1e-4)
      })

      it("rebuilds the mesh after replacing a section with a smaller one", async () => {
        const {source, view, glyph, vertices, cells} = await empty_mesh()
        vertices.data = {x: [0, 1, 2, 0, 1, 2], y: [0, 0, 0, 1, 1, 1]}
        cells.data = {vertices: [[0, 1, 4, 3], [1, 2, 5, 4]]}
        await view.ready
        source.edge_intersections(-1, 0.5, 4, 0.5)

        // Drop old references before the new section shrinks the vertex table.
        cells.data = {vertices: []}
        vertices.data = {x: [0, 3, 3, 0], y: [0, 0, 1, 1]}
        cells.data = {vertices: [[0, 1, 2, 3]]}
        await view.ready
        expect(glyph.data_size).to.be.equal(1)
        expect(glyph.screen_coordinates(0)[0][2]).to.be.similar(glyph.renderer.xscale.compute(3), 1e-4)
        expect(source.edge_intersections(-1, 0.5, 4, 0.5).map(({x}) => x)).to.be.similar([0, 3])
      })

      async function filtered() {
        const source = mesh()
        const plot = make_plot()
        const renderer = plot.geometry({
          source, fill_color: {field: "color"}, hover_color: "orange",
          view: IndexedSubset.create({filter: IndexFilter.create({indices: [1]})}),
        })
        const linked = plot.geometry({source, fill_alpha: 0.1})
        plot.scatter({source: source.vertices, x: {field: "x"}, y: {field: "y"}})
        const hover = HoverTool.create({renderers: [renderer], tooltips: [["value", "@value"], ["nodes", "@vertices"]]})
        plot.add_tools(hover)
        const {view} = await display(plot)
        const rv = view.owner.get_one(renderer)
        const glyph = rv.glyph as GeometryView
        const point = {type: "point", sx: rv.xscale.compute(0.3), sy: rv.yscale.compute(1)} as const
        const cells = source.cells as ColumnDataSource
        const vertices = source.vertices as ColumnDataSource

        function tooltip() {
          const content = view.owner.get_one(hover)._render_tooltips(source, {index: 1} as TooltipVars)
          const element = document.createElement("div")
          if (content instanceof Element) {
            element.append(content)
          } else {
            render(content, element)
          }
          return element.textContent
        }

        return {source, renderer, linked, view, rv, glyph, point, cells, vertices, tooltip}
      }

      it("renders the default geometry field for the filtered cell", async () => {
        const {renderer, glyph} = await filtered()
        expect(renderer.glyph).to.be.instanceof(Geometry)
        expect(renderer.glyph.geometry).to.be.equal({field: "geometry"})
        expect(glyph.has_webgl()).to.be.equal(output_backend == "webgl")
        expect(glyph.data_size).to.be.equal(1)
      })

      it("shares the original cell index with linked selections", async () => {
        const {source, rv, point, view, linked} = await filtered()
        source.selection_manager.select([rv], point, true)
        await view.ready
        expect(source.selected.indices).to.be.equal([1])
        expect(linked.data_source.selected.indices).to.be.equal([1])
        expect(source.cells.selected.indices).to.be.equal([1])
      })

      it("shows the inspected cell's original vertex IDs in the tooltip", async () => {
        const {source, rv, point, tooltip} = await filtered()
        source.selection_manager.inspect(rv, point)
        expect(source.inspected.indices).to.be.equal([1])
        expect(tooltip()).to.be.equal("value: 2nodes: 10,30,40")
      })

      it("refreshes hover values and fill color after a cell patch", async () => {
        const {cells, view, glyph, tooltip} = await filtered()
        const color = () => color2hex(glyph.visuals.fill.fill_color.get(0))
        expect(color()).to.be.equal(color2hex("blue"))
        cells.patch({color: [[1, "green"]], value: [[1, 9]]})
        await view.ready
        expect(color()).to.be.equal(color2hex("green"))
        expect(tooltip()).to.be.equal("value: 9nodes: 10,30,40")
      })

      for (const edit of ["patch", "in-place edit"]) {
        it(`moves a filtered vertex on ${edit}`, async () => {
          const {vertices, view, glyph, rv} = await filtered()
          if (edit == "patch") {
            vertices.patch({x: [[3, -0.5]]})
          } else {
            vertices.get<number>("x")[3] = -0.5
            vertices.change.emit()
          }
          await view.ready
          expect(glyph.screen_coordinates(0)[0][4]).to.be.similar(rv.xscale.compute(-0.5), 1e-4)
        })
      }

      it("renders a newly streamed row after a filter change", async () => {
        const {cells, renderer, view, glyph} = await filtered()
        cells.stream({vertices: [[10, 20, 40]], value: [3], color: ["purple"]})
        renderer.view.filter = IndexFilter.create({indices: [2]})
        await view.ready
        expect(glyph.data_size).to.be.equal(1)
        expect(color2hex(glyph.visuals.fill.fill_color.get(0))).to.be.equal(color2hex("purple"))
      })

      it("clears the linked selection when all cells are removed", async () => {
        const {source, rv, point, cells, view, glyph} = await filtered()
        source.selection_manager.select([rv], point, true)
        await view.ready
        expect(source.selected.indices).to.be.equal([1])
        cells.data = {vertices: [], value: [], color: []}
        await view.ready
        expect(glyph.data_size).to.be.equal(0)
        expect(source.selected.indices).to.be.equal([])
      })

      for (const invalid_references of ["error", "omit"] as const) {
        async function rename() {
          const source = mesh()
          source.invalid_references = invalid_references
          const plot = make_plot()
          const renderer = plot.geometry({source})
          const {view} = await display(plot)
          const glyph = view.owner.get_one(renderer).glyph as GeometryView
          const doc = plot.document!
          return {source, view, doc, glyph, ...rename_vertex(doc, source)}
        }

        it(`recovers from split ID patches under ${invalid_references}`, async () => {
          const {doc, copy, events, view, glyph} = await rename()
          doc.apply_json_patch(copy.create_json_patch([events[0]]))
          if (invalid_references == "error") {
            const error = await view.ready.then(() => null, (error: unknown) => error)
            expect(String(error)).to.match(/unknown mesh vertex ID/)
          } else {
            await view.ready
            expect(glyph.screen_coordinates(0)).to.be.equal([])
          }
          doc.apply_json_patch(copy.create_json_patch([events[1]]))
          await view.ready
          expect(glyph.screen_coordinates(0)[0][0]).to.be.similar(glyph.renderer.xscale.compute(-0.5), 1e-4)
        })

        it(`renders coordinated ID patches under ${invalid_references}`, async () => {
          const {doc, copy, events, view, glyph, source} = await rename()
          doc.apply_json_patch(copy.create_json_patch(events))
          await view.ready
          expect(glyph.screen_coordinates(0)[0][0]).to.be.similar(glyph.renderer.xscale.compute(-0.5), 1e-4)
          expect(source.cells.get("vertices")).to.be.equal([[100, 20, 30], [100, 30, 40]])
          expect(source.cells.fields()).to.be.equal(["vertices", "value", "color"])
          expect(JSON.stringify(doc.to_json()).includes('"Polygon"')).to.be.false
        })
      }

      for (const by_id of [false, true]) {
        const mode = by_id ? "ID" : "positional"

        async function omit_cell() {
          const plot = make_plot()
          const source = mesh(by_id)
          source.invalid_references = "omit"
          const renderer = plot.geometry({source, fill_color: {field: "color"}})
          const {view} = await display(plot)
          const cells = source.cells as ColumnDataSource
          const vertices = source.vertices as ColumnDataSource
          const missing = by_id ? 999 : 4
          source.selected.indices = [0]
          cells.patch({vertices: [[0, by_id ? [10, 20, missing] : [0, 1, missing]]]})
          await view.ready
          const glyph = view.owner.get_one(renderer).glyph as GeometryView
          return {source, cells, vertices, missing, view, glyph}
        }

        it(`keeps valid ${mode} cells in their original rows`, async () => {
          const {glyph} = await omit_cell()
          expect(glyph.data_size).to.be.equal(2)
          expect(glyph.screen_coordinates(0)).to.be.equal([])
          expect(glyph.screen_coordinates(1).length).to.be.equal(1)
        })

        it(`preserves selection and attributes for omitted ${mode} cells`, async () => {
          const {source} = await omit_cell()
          expect(source.selected.indices).to.be.equal([0])
          expect(source.get_record(0).color).to.be.equal("red")
          expect(source.get_index_field("vertices", source.vertices)?.[0]).to.be.equal([])
        })

        it(`rechecks ${mode} references when switching policies`, async () => {
          const {source, view, glyph} = await omit_cell()
          source.invalid_references = "error"
          const error = await view.ready.then(() => null, (error: unknown) => error)
          expect(String(error)).to.match(by_id ? /unknown mesh vertex ID/ : /out of bounds/)
          source.invalid_references = "omit"
          await view.ready
          expect(glyph.screen_coordinates(0)).to.be.equal([])
        })

        it(`restores omitted ${mode} cells when the missing vertex arrives`, async () => {
          const {vertices, missing, cells, view, glyph} = await omit_cell()
          vertices.stream({id: [missing], x: [3], y: [3]})
          await view.ready
          expect(glyph.screen_coordinates(0).length).to.be.equal(1)
          expect(cells.get("vertices")[0]).to.be.equal(by_id ? [10, 20, missing] : [0, 1, missing])
        })
      }
    })
  }
})
