''' Plot hydraulic conductivity by element and concentration by node.

.. bokeh-example-metadata::
    :apis: bokeh.models.MeshDataSource, bokeh.plotting.figure.geometry
    :refs: :ref:`ug_basic_data_mesh_source`
    :keywords: mesh, dataframe, connectivity, vertex IDs
'''

import pandas as pd

from bokeh.models import HoverTool, MeshDataSource
from bokeh.plotting import figure, show
from bokeh.transform import linear_cmap

nodes = pd.DataFrame({
    "Node Index": [999, 307, 101, 409, 205],
    "X": [1.0, 2.0, 0.0, 0.0, 2.0],
    "Y": [1.0, 2.0, 0.0, 2.0, 0.0],
    "elevation": [32, 36, 25, 30, 28],
    "concentration": [120, 990, 125, 101, 500],
})
elements = pd.DataFrame({
    "Node Indices": [[101, 205, 999], [205, 307, 999], [307, 409, 999], [409, 101, 999]],
    "conductivity": [2.4, 5.2, 8.7, 4.1],
})
mesh = MeshDataSource(
    vertices=nodes, cells=elements,
    vertex_id_field="Node Index", connectivity_field="Node Indices",
    x_field="X", y_field="Y",
)

p = figure(
    width=500, height=430, match_aspect=True,
    tools="pan,wheel_zoom,reset,tap",
    title="Element conductivity and node concentration",
)
p.x_range.range_padding = p.y_range.range_padding = 0.5
cells = p.geometry(source=mesh, fill_color=linear_cmap("conductivity", "Viridis256", 0, 10),
                   line_color="white", line_width=3)
points = p.scatter("X", "Y", source=mesh.vertices, size=14, line_color="white",
                   fill_color=linear_cmap("concentration", "Magma256", 0, 1000))
p.add_tools(
    HoverTool(renderers=[cells], attachment="below", point_policy="follow_mouse",
              tooltips=[("node IDs", "@{Node Indices}"), ("conductivity", "@conductivity")]),
    HoverTool(renderers=[points], attachment="above",
              tooltips=[("node ID", "@{Node Index}"), ("elevation", "@elevation"), ("concentration", "@concentration")]),
)
show(p)
