import numpy as np

from bokeh.core.validation import check_integrity
from bokeh.core.validation.errors import BAD_COLUMN_NAME
from bokeh.models import Geometry, IndexedDataSource, MeshDataSource
from bokeh.plotting import figure
from bokeh.transform import gather


def test_mesh_geometry_and_coordinate_expressions() -> None:
    mesh = MeshDataSource(vertices=np.array([[0, 0], [1, 0], [0, 1]]), cells=np.array([[0, 1, 2]]))
    plot = figure()
    renderer = plot.geometry(source=mesh)
    assert isinstance(mesh, IndexedDataSource)
    assert isinstance(renderer.glyph, Geometry)
    assert renderer.glyph.geometry == "geometry"
    assert renderer.data_source is mesh
    assert {"geometry", "xs", "ys", "zs"}.isdisjoint(mesh.properties())
    patches = plot.patches(source=mesh, xs=gather(mesh.vertices, "x", indices="vertices"),
                            ys=gather(mesh.vertices, "y", indices="vertices"))
    assert patches.glyph.xs.expr.indices == "vertices"
    assert check_integrity([renderer, patches]).error == []


def test_mesh_cell_field_validation() -> None:
    plot = figure()
    mesh = MeshDataSource(vertices=[[0, 0], [1, 0], [0, 1]], cells=dict(vertices=[[0, 1, 2]], color=["red"]))
    renderer = plot.geometry(source=mesh, fill_color="color")
    patches = plot.patches("xs", "ys", source=mesh)
    deferred = plot.geometry(source=MeshDataSource(), fill_color="color")
    assert check_integrity([renderer, patches, deferred]).error == []
    renderer.glyph.fill_color = "colour"
    [error] = check_integrity([renderer]).error
    assert error.code == BAD_COLUMN_NAME.code
    assert "fill_color='colour' [closest match: 'color']" in error.extra
