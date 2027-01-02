from __future__ import annotations

from typing import TYPE_CHECKING

import numpy as np
import pytest

from bokeh.core.validation import check_integrity
from bokeh.core.validation.errors import BAD_COLUMN_NAME
from bokeh.core.validation.warnings import SHADOWED_MESH_FIELDS
from bokeh.geometry import point
from bokeh.models import (
    AjaxDataSource,
    Geometry,
    GeometryDataSource,
    MeshDataSource,
    RecordDataSource,
)
from bokeh.plotting import figure
from bokeh.transform import gather

if TYPE_CHECKING:
    from bokeh.models.sources import MeshCells, MeshVertices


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
    @pytest.fixture(params=["columns", "records"])
    def mesh_cells(self, request: pytest.FixtureRequest) -> MeshCells:
        if request.param == "records":
            return RecordDataSource(records=[dict(vertices=[0, 1])])
        return [[0, 1]]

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

    # Issue #16034
    @pytest.mark.parametrize("vertices, z_field", [
        ([[0, 0], [1, 1]], "z"),
        (dict(x=[0, 1], y=[0, 1], z=[2, 3]), "height"),
        (RecordDataSource(records=[dict(x=0, y=0), dict(x=1, y=1)]), "z"),
        (GeometryDataSource(geometries=[point([0, 0]), point([1, 1])]), "height"),
    ])
    def test_zs_requires_the_configured_vertex_field(self, vertices: MeshVertices, z_field: str, mesh_cells: MeshCells) -> None:
        mesh = MeshDataSource(vertices=vertices, cells=mesh_cells, z_field=z_field)
        renderer = figure().multi_line(xs="xs", ys="zs", source=mesh)
        [error] = check_integrity([renderer]).error
        assert error.code == BAD_COLUMN_NAME.code
        assert "ys='zs'" in error.extra

    @pytest.mark.parametrize("cells", [
        dict(vertices=[[0, 1]], zs=[[2, 3]]),
        RecordDataSource(records=[dict(vertices=[0, 1], zs=[2, 3])]),
    ])
    def test_cell_zs_cannot_supply_missing_vertex_z(self, cells: MeshCells) -> None:
        mesh = MeshDataSource(vertices=[[0, 0], [1, 1]], cells=cells)
        renderer = figure().multi_line(xs="xs", ys="zs", source=mesh)
        issues = check_integrity([renderer, mesh])
        [error] = issues.error
        [warning] = issues.warning
        assert error.code == BAD_COLUMN_NAME.code
        assert "ys='zs'" in error.extra
        assert warning.code == SHADOWED_MESH_FIELDS.code
        assert warning.extra == f"{mesh}: zs"

    @pytest.mark.parametrize("vertices, z_field", [
        ([[0, 0, 2], [1, 1, 3]], "z"),
        (dict(x=[0, 1], y=[0, 1], height=[2, 3]), "height"),
        (RecordDataSource(records=[dict(x=0, y=0), dict(x=1, y=1, height=3)]), "height"),
        (GeometryDataSource(geometries=[point([0, 0, 2]), point([1, 1, 3])]), "z"),
    ])
    def test_zs_uses_the_configured_vertex_field(self, vertices: MeshVertices, z_field: str, mesh_cells: MeshCells) -> None:
        mesh = MeshDataSource(vertices=vertices, cells=mesh_cells, z_field=z_field)
        renderer = figure().multi_line(xs="xs", ys="zs", source=mesh)
        assert check_integrity([renderer]).error == []

    def test_defers_zs_for_web_vertices(self, mesh_cells: MeshCells) -> None:
        mesh = MeshDataSource(vertices=AjaxDataSource(data_url="/vertices"), cells=mesh_cells, invalid_references="omit")
        renderer = figure().multi_line(xs="xs", ys="zs", source=mesh)
        assert check_integrity([renderer]).error == []

    def test_unused_zs_does_not_scan_vertex_records(self, mesh_cells: MeshCells) -> None:
        class Vertex(dict[str, int]):
            def __contains__(self, key: object) -> bool:
                pytest.fail("unexpected vertex field lookup")

        vertices = RecordDataSource(records=[Vertex(x=0, y=0), Vertex(x=1, y=1)])
        mesh = MeshDataSource(vertices=vertices, cells=mesh_cells)
        renderer = figure().multi_line(xs="xs", ys="ys", source=mesh)
        assert check_integrity([renderer]).error == []

    def test_empty_record_cells_defer_zs(self) -> None:
        mesh = MeshDataSource(vertices=[[0, 0]], cells=RecordDataSource(records=[]))
        renderer = figure().multi_line(xs="xs", ys="zs", source=mesh)
        assert check_integrity([renderer]).error == []

    @pytest.mark.parametrize("cells", [
        pytest.param(lambda: [], id="empty"),
        pytest.param(lambda: RecordDataSource(records=[dict(nodes=[0])]), id="records"),
        pytest.param(lambda: AjaxDataSource(data_url="/cells", data=dict(nodes=[[0]])), id="web"),
    ])
    def test_defers_validation(self, cells) -> None:
        mesh = MeshDataSource(vertices=[[0, 0]], cells=cells(), connectivity_field="nodes")
        renderer = figure().geometry(source=mesh, fill_color="pending")
        assert check_integrity([renderer]).error == []
