import numpy as np

from bokeh.core.validation import check_integrity
from bokeh.models import MeshDataSource
from bokeh.plotting import figure
from bokeh.transform import gather


def test_mesh_polygon_geometry_and_coordinate_expressions() -> None:
    mesh = MeshDataSource(vertices=np.array([[0, 0], [1, 0], [0, 1]]), cells=np.array([[0, 1, 2]]))
    plot = figure()
    polygons = plot.polygons(source=mesh)
    assert polygons.glyph.geometry == "geometry"
    assert polygons.data_source is mesh
    patches = plot.patches(source=mesh, xs=gather(mesh.vertices, "x", indices="vertices"),
                            ys=gather(mesh.vertices, "y", indices="vertices"))
    assert patches.glyph.xs.expr.indices == "vertices"
    assert check_integrity([polygons, patches]).error == []
