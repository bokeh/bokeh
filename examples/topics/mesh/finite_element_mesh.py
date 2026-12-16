''' Display an illustrative stress field on a plate with a circular cutout.

.. bokeh-example-metadata::
    :apis: bokeh.models.MeshDataSource, bokeh.plotting.figure.geometry
    :refs: :ref:`ug_basic_areas_meshes`
    :keywords: mesh, finite element, polygon
'''
from math import atan2, cos, hypot, sin, tau
from statistics import fmean

from bokeh.core.properties import field
from bokeh.models import ColorBar, HoverTool, LinearColorMapper, MeshDataSource
from bokeh.plotting import figure, show

half_width, half_height = 3, 2
hole_radius = 0.6
angular_sectors = 48
radial_bands = 7
radial_spacing_exponent = 1.6  # Values above one pack vertices closer to the cutout.
nominal_stress, stress_amplitude = 1, 2

# Include the corner directions so the outer boundary follows the plate edges.
angles = sorted({tau*sector/angular_sectors for sector in range(angular_sectors)} | {
    atan2(y, x) % tau for x in (-half_width, half_width) for y in (-half_height, half_height)
})
vertices = []
for level in range(radial_bands + 1):
    fraction = (level/radial_bands)**radial_spacing_exponent
    for angle in angles:
        dx, dy = cos(angle), sin(angle)
        # Extend the unit direction until it reaches either side of the plate.
        outer_radius = 1/max(abs(dx)/half_width, abs(dy)/half_height)
        radius = hole_radius + fraction*(outer_radius - hole_radius)
        vertices.append((radius*dx, radius*dy))

cells = []
vertices_per_ring = len(angles)
for ring in range(radial_bands):
    for sector in range(vertices_per_ring):
        inner_start = ring*vertices_per_ring + sector
        inner_end = ring*vertices_per_ring + (sector + 1) % vertices_per_ring
        outer_start = inner_start + vertices_per_ring
        outer_end = inner_end + vertices_per_ring
        for triangle in [(inner_start, outer_start, outer_end), (inner_start, outer_end, inner_end)]:
            x = fmean(vertices[i][0] for i in triangle)
            y = fmean(vertices[i][1] for i in triangle)
            # Illustrate stress concentrating near the hole along the vertical axis.
            radius = hypot(x, y)
            stress = nominal_stress + stress_amplitude*(hole_radius/radius)**2*(y/radius)**2
            cells.append((triangle, dict(stress=stress)))

mesh = MeshDataSource(vertices=vertices, cells=cells)
color_mapper = LinearColorMapper(palette="Turbo256", low=nominal_stress, high=nominal_stress + stress_amplitude)
frame_margin = 0.1  # Extra space around the plate as a fraction of its dimensions.
x_extent = (1 + frame_margin)*half_width
y_extent = (1 + frame_margin)*half_height
p = figure(width=800, height=520, match_aspect=True, output_backend="webgl",
           x_range=(-x_extent, x_extent), y_range=(-y_extent, y_extent), tools="pan,wheel_zoom,reset,tap",
           title=f"Plate with cutout: {len(vertices)} shared nodes, {len(cells)} cells")
renderer = p.geometry(source=mesh, fill_color=field("stress", color_mapper), line_color="white", line_alpha=0.5,
                      line_width=0.7, hover_line_color="black", nonselection_fill_alpha=0.2)
p.scatter("x", "y", source=mesh.vertices, size=2, color="#172033")
p.add_tools(HoverTool(renderers=[renderer], tooltips=[("cell", "$index"), ("stress", "@stress{0.000}")]))
p.add_layout(ColorBar(color_mapper=color_mapper, title="stress / nominal"), "right")
p.grid.visible = False
show(p)
