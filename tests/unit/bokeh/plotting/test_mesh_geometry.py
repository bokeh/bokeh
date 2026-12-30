import numpy as np
import pytest

from bokeh.core.validation import check_integrity
from bokeh.core.validation.errors import BAD_COLUMN_NAME
from bokeh.models import AjaxDataSource, Geometry, MeshDataSource, RecordDataSource
from bokeh.plotting import figure
from bokeh.transform import gather


@pytest.fixture
def mesh() -> MeshDataSource:
    return MeshDataSource(vertices=np.array([[0, 0], [1, 0], [0, 1]]),
                          cells=dict(vertices=np.array([[0, 1, 2]]), color=["red"]))


def test_default_geometry_field(mesh) -> None:
    renderer = figure().geometry(source=mesh)
    assert isinstance(renderer.glyph, Geometry)
    assert renderer.glyph.geometry == "geometry"
    assert renderer.data_source is mesh


def test_explicit_coordinate_expressions(mesh) -> None:
    renderer = figure().patches(source=mesh, xs=gather(mesh.vertices, "x", indices="vertices"),
                                ys=gather(mesh.vertices, "y", indices="vertices"))
    assert renderer.glyph.xs.expr.indices == renderer.glyph.ys.expr.indices == "vertices"
    assert check_integrity([renderer]).error == []


class TestMeshCellFields:
    def test_virtual_fields_are_not_model_properties(self, mesh) -> None:
        assert {"geometry", "xs", "ys", "zs"}.isdisjoint(mesh.properties())

    @pytest.mark.parametrize("method", ["geometry", "patches", "multi_line"])
    def test_virtual_fields_and_cell_attributes(self, mesh, method) -> None:
        renderer = getattr(figure(), method)(source=mesh, line_color="color")
        assert check_integrity([renderer]).error == []
        assert set(mesh.cells.data) == {"vertices", "color"}

    def test_suggests_matching_cell_field(self, mesh) -> None:
        renderer = figure().geometry(source=mesh, fill_color="colour")
        [error] = check_integrity([renderer]).error
        assert error.code == BAD_COLUMN_NAME.code
        assert "fill_color='colour' [closest match: 'color']" in error.extra

    def test_vertex_fields_are_not_cell_fields(self, mesh) -> None:
        renderer = figure().geometry(source=mesh, fill_alpha="x")
        [error] = check_integrity([renderer]).error
        assert error.code == BAD_COLUMN_NAME.code
        assert "fill_alpha='x'" in error.extra

    @pytest.mark.parametrize("cells", [
        pytest.param(lambda: [], id="empty"),
        pytest.param(lambda: RecordDataSource(records=[dict(nodes=[0])]), id="records"),
        pytest.param(lambda: AjaxDataSource(data_url="/cells", data=dict(nodes=[[0]])), id="web"),
    ])
    def test_defers_validation(self, cells) -> None:
        mesh = MeshDataSource(vertices=[[0, 0]], cells=cells(), connectivity_field="nodes")
        renderer = figure().geometry(source=mesh, fill_color="pending")
        assert check_integrity([renderer]).error == []
