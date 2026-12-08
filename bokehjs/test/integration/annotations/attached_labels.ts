import {column, display, fig, row} from "#framework/layouts"

import {ColumnDataSource} from "@bokehjs/models"

const {PI} = Math

describe("Attached labels", () => {
  it("should render radial_offset on Arc, Wedge, and AnnularWedge regardless of sweep direction", async () => {
    function make_panel(kind: "arc" | "wedge" | "annular_wedge", direction: "clock" | "anticlock", title: string) {
      const p = fig([220, 140], {
        title, x_range: [-2.0, 2.0], y_range: [-0.4, 2.0], x_axis_type: null, y_axis_type: null,
      })
      const common = {
        x: 0, y: 0,
        start_angle: (direction == "clock" ? 160 : 20)*PI/180,
        end_angle: (direction == "clock" ? 20 : 160)*PI/180,
        direction,
        line_color: "#334155", line_width: 3,
      }
      const renderer = kind == "arc"
        ? p.arc({...common, radius: 1.25})
        : kind == "wedge"
          ? p.wedge({...common, radius: 1.25, fill_color: "#e2e8f0"})
          : p.annular_wedge({...common, inner_radius: 0.65, outer_radius: 1.25, fill_color: "#e2e8f0"})

      renderer.add_labels({value: "out"}, {
        at: 0.5, orientation: "path", radial_offset: 16,
        text_color: "#0f766e", text_font_size: "12px", text_font_style: "bold",
      })
      renderer.add_labels({value: "in"}, {
        at: 0.5, orientation: "path", radial_offset: -18,
        text_color: "#b91c1c", text_font_size: "12px", text_font_style: "bold",
      })
      return p
    }

    await display(column([
      row([
        make_panel("arc", "anticlock", "Arc (anticlock)"),
        make_panel("arc", "clock", "Arc (clock)"),
      ]),
      row([
        make_panel("wedge", "anticlock", "Wedge (anticlock)"),
        make_panel("wedge", "clock", "Wedge (clock)"),
      ]),
      row([
        make_panel("annular_wedge", "anticlock", "AnnularWedge (anticlock)"),
        make_panel("annular_wedge", "clock", "AnnularWedge (clock)"),
      ]),
    ]))
  })

  it("should support data-unit and source-backed radial_offset on unequally scaled circular glyphs", async () => {
    const p_units = fig([300, 190], {
      title: "Screen vs data units", x_range: [-3, 3], y_range: [-3, 3],
    })
    const source = ColumnDataSource.create({
      data: {
        x: [0, 0], y: [0, 0], radius: [0.85, 0.85],
        start: [20*PI/180, 200*PI/180], end: [160*PI/180, 340*PI/180],
        offset: [16, -16],
        label: ["+16px", "+0.7 data"],
      },
    })
    const arcs = p_units.arc({field: "x"}, {field: "y"}, {field: "radius"}, {field: "start"}, {field: "end"}, {
      source, line_color: "#1d4ed8", line_width: 3,
    })
    arcs.add_labels({field: "label"}, {
      rows: [0], at: "middle", radial_offset: {field: "offset"},
      text_color: "#0f766e", text_font_size: "12px", text_font_style: "bold",
    })
    arcs.add_labels({field: "label"}, {
      rows: [1], at: "middle", radial_offset: {value: 0.7, units: "data"},
      text_color: "#b91c1c", text_font_size: "12px", text_font_style: "bold",
    })

    const p_combined = fig([250, 190], {
      title: "Combined normal + radial", x_range: [-2.0, 2.0], y_range: [-0.5, 2.1],
      x_axis_type: null, y_axis_type: null,
    })
    const combined_arcs = p_combined.arc(0, 0, 1.15, 20*PI/180, 160*PI/180, {
      direction: "anticlock", line_color: "#334155", line_width: 3,
    })
    combined_arcs.add_labels({value: "n: +18"}, {
      at: 0.22, radial_offset: 0, normal_offset: 18, text_color: "#1d4ed8", text_font_size: "11px",
    })
    combined_arcs.add_labels({value: "r: +18"}, {
      at: 0.5, radial_offset: 18, normal_offset: 0, text_color: "#0f766e", text_font_size: "11px",
    })
    combined_arcs.add_labels({value: "n: -14, r: +14"}, {
      at: 0.78, radial_offset: 14, normal_offset: -14, text_color: "#b91c1c", text_font_size: "11px",
    })

    await display(row([p_units, p_combined]))
  })
})
