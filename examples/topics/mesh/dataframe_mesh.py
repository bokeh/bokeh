''' Build a mesh directly from dataframes whose cells reference node IDs.

.. bokeh-example-metadata::
    :apis: bokeh.models.MeshDataSource, bokeh.plotting.figure.geometry
    :refs: :ref:`ug_basic_data_mesh_source`
    :keywords: mesh, dataframe, connectivity, vertex IDs
'''

import pandas as pd

from bokeh.models import MeshDataSource
from bokeh.plotting import figure, show
from bokeh.transform import linear_cmap

nodes = pd.DataFrame({
    "Node Index": [999, 307, 101, 409, 205],
    "X": [1.0, 2.0, 0.0, 0.0, 2.0],
    "Y": [1.0, 2.0, 0.0, 2.0, 0.0],
    "elevation": [32, 36, 25, 30, 28],
})
elements = pd.DataFrame({
    "Node Indices": [[101, 205, 999], [205, 307, 999], [307, 409, 999], [409, 101, 999]],
    "stress": [2.4, 5.2, 8.7, 4.1],
})
mesh = MeshDataSource(
    vertices=nodes, cells=elements,
    vertex_id_field="Node Index", connectivity_field="Node Indices",
    x_field="X", y_field="Y",
)

p = figure(
    width=500, height=430, match_aspect=True,
    tools="pan,wheel_zoom,reset,tap,hover",
    tooltips=[("node IDs", "@{Node Indices}"), ("stress", "@stress{0.0}")],
    title="Mesh connectivity by node ID",
)
renderer = p.geometry(source=mesh, fill_color=linear_cmap("stress", "Viridis256", 0, 10), line_color="white", line_width=3)
p.hover.renderers = [renderer]
p.scatter("X", "Y", source=mesh.vertices, size=8, color="#263238")
show(p)
