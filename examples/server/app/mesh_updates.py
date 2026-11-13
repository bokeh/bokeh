''' Move one shared vertex and update cell attributes from Python callbacks.

Run with ``bokeh serve --show mesh_updates.py``.
'''
from bokeh.io import curdoc
from bokeh.layouts import column, row
from bokeh.models import MeshDataSource, Slider
from bokeh.plotting import figure

mesh = MeshDataSource(
    vertices=dict(id=["SW", "SE", "NE", "NW", "center"], x=[0, 2, 2, 0, 1], y=[0, 0, 2, 2, 1]),
    cells=dict(vertices=[["SW", "SE", "center"], ["SE", "NE", "center"],
                         ["NE", "NW", "center"], ["NW", "SW", "center"]],
               color=["#4c78a8", "#f58518", "#54a24b", "#e45756"], value=[1, 2, 3, 4]),
    vertex_id_field="id", name="mesh",
)
slider = Slider(title="Shared center x-coordinate", start=0.5, end=1.5, value=1, step=0.05, name="center")


def update(attr, old, new):
    mesh.vertices.patch(dict(x=[(4, new)]))
    mesh.cells.patch(dict(value=[(0, new)]))


slider.on_change("value", update)
plots = []
for backend in ["canvas", "webgl"]:
    p = figure(width=380, height=380, x_range=(-0.2, 2.2), y_range=(-0.2, 2.2),
               output_backend=backend, title=f"Shared mesh updates: {backend}",
               tools="pan,wheel_zoom,reset,tap,hover", tooltips=[("cell", "$index"), ("value", "@value")])
    renderer = p.polygons(source=mesh, fill_color="color", line_color="white", line_width=3)
    p.hover.renderers = [renderer]
    p.scatter("x", "y", source=mesh.vertices, size=8, color="#172033")
    plots.append(p)
curdoc().add_root(column(slider, row(*plots)))
