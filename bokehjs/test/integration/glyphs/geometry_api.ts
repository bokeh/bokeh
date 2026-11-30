import {test_geometry_visuals} from "./_geometry"

for (const output_backend of ["canvas", "webgl", "svg"] as const) {
  describe(`Geometry visual columns on ${output_backend} with literal geometry`, () => {
    it.no_image("renders base, selection, nonselection, hover, and muted colors", async () => {
      await test_geometry_visuals(output_backend, (p, shapes, columns) =>
        p.geometry(shapes, {...columns, line_color: null, nonselection_fill_alpha: 1, muted_fill_alpha: 1}))
    })
  })
}
