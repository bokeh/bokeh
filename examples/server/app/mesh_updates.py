''' Move one shared vertex and update cell attributes from Python callbacks.

Run with ``bokeh serve --show mesh_updates.py``.
'''
from bokeh.io import curdoc
from bokeh.layouts import column, row
from bokeh.models import ColumnDataSource, MeshDataSource, Slider
from bokeh.plotting import figure

vertex_ids = ["SW", "SE", "NE", "NW", "center"]
center_vertex = vertex_ids.index("center")
south_cell = 0
vertices = ColumnDataSource(dict(id=vertex_ids, x=[0, 2, 2, 0, 1], y=[0, 0, 2, 2, 1]))
cells = ColumnDataSource(dict(
    vertices=[["SW", "SE", "center"], ["SE", "NE", "center"], ["NE", "NW", "center"], ["NW", "SW", "center"]],
    color=["#4c78a8", "#f58518", "#54a24b", "#e45756"], value=[1, 2, 3, 4],
))
mesh = MeshDataSource(
    vertices=vertices, cells=cells, vertex_id_field="id", name="mesh",
)
slider = Slider(title="Shared center x-coordinate", start=0.5, end=1.5, value=1, step=0.05, name="center")


def update(attr, old, new):
    vertices.patch(dict(x=[(center_vertex, new)]))
    # All four cells move with the center. Update just the south cell's tooltip value.
    cells.patch(dict(value=[(south_cell, new)]))


slider.on_change("value", update)
plots = []
for backend in ("canvas", "webgl"):
    p = figure(width=380, height=380, x_range=(-0.2, 2.2), y_range=(-0.2, 2.2),
               output_backend=backend, title=f"Shared mesh updates: {backend}",
               tools="pan,wheel_zoom,reset,tap,hover", tooltips=[("cell", "$index"), ("value", "@value")])
    renderer = p.polygons(source=mesh, fill_color="color", line_color="white", line_width=3)
    p.hover.renderers = [renderer]
    p.scatter("x", "y", source=vertices, size=8, color="#172033")
    plots.append(p)
curdoc().add_root(column(slider, row(*plots)))
