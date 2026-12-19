import {expect} from "#framework/assertions"
import {display, fig, row} from "#framework/layouts"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {MeshDataSource} from "@bokehjs/models/sources/mesh_data_source"

describe("Geometry and mesh", () => {
  it("shows holes, disjoint parts, and a selected mesh cell", async () => {
    const features = ColumnDataSource.create({
      data: {
        geometry: [
          {
            type: "Polygon", coordinates: [
              [[1, 1], [7, 1], [7, 8], [1, 8]],
              [[3, 3], [5, 3], [5, 6], [3, 6]],
            ],
          },
          {
            type: "MultiPolygon", coordinates: [
              [[[9, 5], [11, 5], [11, 8], [9, 8]]],
              [[[12, 5], [15, 5], [14, 8]]],
            ],
          },
        ],
        color: ["steelblue", "darkorange"],
      },
    })
    const mesh = MeshDataSource.create({
      vertices: [[9, 1], [15, 1], [15, 4], [9, 4]],
      cells: [[0, 1, 2], [0, 2, 3]],
    })

    function panel(output_backend: "canvas" | "webgl", title: string) {
      const plot = fig([360, 235], {
        title, output_backend, x_range: [0, 16], y_range: [0, 9], x_axis_type: null, y_axis_type: null,
      })
      plot.geometry({source: features, fill_color: {field: "color"}, line_color: "#263746"})
      const renderer = plot.geometry({
        source: mesh, fill_color: "seagreen", line_color: "#263746", nonselection_fill_alpha: 0.25,
      })
      return {plot, renderer}
    }

    const canvas = panel("canvas", "Canvas")
    const webgl = panel("webgl", "WebGL")
    const {view} = await display(row([canvas.plot, webgl.plot]))
    const renderer = view.owner.get_one(canvas.renderer)
    const [cell_x, cell_y] = [13, 2] // Inside the first mesh triangle.
    const sx = renderer.xscale.compute(cell_x)
    const sy = renderer.yscale.compute(cell_y)
    mesh.selection_manager.select([renderer], {type: "point", sx, sy}, true)
    await view.ready
    expect(mesh.cells.selected.indices).to.be.equal([0])
    expect(view.owner.get_one(webgl.renderer).glyph.has_webgl()).to.be.true
  })
})
