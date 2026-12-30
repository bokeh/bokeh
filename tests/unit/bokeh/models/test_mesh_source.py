import numpy as np
import pytest

import bokeh.models.sources as bms
from bokeh.core.serialization import MAX_SAFE_INT
from bokeh.core.validation import check_integrity
from bokeh.core.validation.errors import MALFORMED_MESH_SOURCE
from bokeh.core.validation.warnings import SHADOWED_MESH_FIELDS
from bokeh.document import Document
from bokeh.models.selections import IntersectRenderers, Selection
from bokeh.plotting import figure
from bokeh.protocol import apply_patch, patch_doc


class _StorageNeutralSource(bms.IndexedDataSource):
    """Exercise non-columnar children without registering a public model."""


class TestMeshVertexSource:
    @pytest.mark.parametrize("vertices", [None, [], ()])
    @pytest.mark.parametrize("id_field", [None, "id"])
    def test_empty(self, vertices, id_field) -> None:
        source = bms._mesh_vertex_source(vertices, id_field, ("u", "v", "elev"))
        assert source.data == (dict(u=[], v=[]) if id_field is None else dict(u=[], v=[], id=[]))

    @pytest.mark.parametrize("dimension", [2, 3])
    @pytest.mark.parametrize("array", [False, True], ids=["rows", "numpy"])
    def test_generated_columns(self, dimension, array) -> None:
        fields = ("u", "v", "elev")
        rows = [[1, 2, 3][:dimension], [4, 5, 6][:dimension]]
        vertices = np.array(rows, dtype=np.float32) if array else rows
        source = bms._mesh_vertex_source(vertices, None, fields)
        expected = dict(u=[1, 4], v=[2, 5])
        if dimension == 3:
            expected["elev"] = [3, 6]
        assert {k: list(v) for k, v in source.data.items()} == expected

    @pytest.mark.parametrize("fields", [("u", "u", "w"), ("u", "v", "u"), ("u", "v", "v")])
    def test_duplicate_coordinate_names(self, fields) -> None:
        with pytest.raises(ValueError, match="coordinate field names must be distinct"):
            bms._mesh_vertex_source([[1, 2, 3]], None, fields)

    @pytest.mark.parametrize("vertices", [[0, 1], [[0]], np.empty((0, 4)), np.zeros((1, 1, 2))])
    def test_wrong_shape(self, vertices) -> None:
        with pytest.raises(ValueError, match=r"mesh vertices must be an \(n, 2\) or \(n, 3\) array"):
            bms._mesh_vertex_source(vertices, None, ("x", "y", "z"))

    @pytest.mark.parametrize("vertices", [[["0", "1"]], [[True, False]], [[None, 1]]])
    def test_non_numeric_coordinates(self, vertices) -> None:
        with pytest.raises(ValueError, match="coordinates must be numbers"):
            bms._mesh_vertex_source(vertices, None, ("x", "y", "z"))


class TestMeshCellSource:
    @pytest.mark.parametrize("by_id", [False, True])
    @pytest.mark.parametrize("cells", [[], np.array([], dtype=np.int32), np.empty((0, 3), dtype=np.int32)])
    def test_empty(self, cells, by_id) -> None:
        source = bms._mesh_cell_source(cells, "faces", by_id=by_id)
        assert len(source.data["faces"]) == 0

    @pytest.mark.parametrize(("by_id", "row"), [(False, [0, 1, 2]), (True, [10, 20, 30]), (True, ["a", "b", "c"])])
    @pytest.mark.parametrize("array", [False, True], ids=["list", "numpy"])
    def test_flat_input_is_one_cell(self, by_id, row, array) -> None:
        cells = np.array(row) if array else row
        source = bms._mesh_cell_source(cells, "nodes", by_id=by_id)
        np.testing.assert_array_equal(source.data["nodes"], [row])

    @pytest.mark.parametrize("by_id", [False, True])
    def test_preserves_dense_connectivity(self, by_id) -> None:
        cells = np.array([[0, 1, 2], [0, 2, 3]], dtype=np.int32)
        source = bms._mesh_cell_source(cells, "vertices", by_id=by_id)
        assert source.data["vertices"] is cells

    @pytest.mark.parametrize("by_id", [False, True])
    @pytest.mark.parametrize("first", [[0, 1, 2], np.array([0, 1, 2])], ids=["mixed", "numpy"])
    @pytest.mark.parametrize("second", [[0, 2, 3], [0, 1, 2, 3]], ids=["uniform", "ragged"])
    def test_numpy_rows(self, by_id, first, second) -> None:
        source = bms._mesh_cell_source([first, np.array(second)], "faces", by_id=by_id)
        assert source.data["faces"] == [[0, 1, 2], second]

    @pytest.mark.parametrize("by_id", [False, True])
    def test_records_preserve_row_order_and_fill_missing_attributes(self, by_id) -> None:
        cells = [
            ([0, 1, 2], {"material": "a", "value": 10}),
            {"nodes": np.array([0, 2, 3]), "material": "b"},
        ]
        source = bms._mesh_cell_source(cells, "nodes", by_id=by_id)
        assert source.data == dict(nodes=[[0, 1, 2], [0, 2, 3]], material=["a", "b"], value=[10, None])
        assert isinstance(cells[1]["nodes"], np.ndarray)

    @pytest.mark.parametrize(("cells", "message"), [
        (np.array([[[0, 1, 2]]]), "one- or two-dimensional array"),
        ([np.array([[0, 1, 2]])], "one-dimensional sequences"),
        ([([0, 1, 2], {"value": 1}), [0, 1, 2]], "cannot mix"),
        ([{"value": 1}], "must define the 'faces' connectivity field"),
        ([([0], {"faces": [1]})], "reserved 'faces' field"),
        ([{"faces": 0}], "must contain sequences of vertex references"),
    ])
    @pytest.mark.parametrize("by_id", [False, True])
    def test_invalid_shape(self, cells, message, by_id) -> None:
        with pytest.raises(ValueError, match=message):
            bms._mesh_cell_source(cells, "faces", by_id=by_id)

    @pytest.mark.parametrize("cells", [
        np.array([[0.5]]), [np.array([0.5])], [[0.5]], [{"vertices": [0.5]}], [{"vertices": np.array([0.5])}],
    ])
    def test_non_integer_indices(self, cells) -> None:
        with pytest.raises(ValueError, match="indices must be integers"):
            bms._mesh_cell_source(cells, "vertices")


class TestMeshVertexID:
    @pytest.mark.parametrize(("value", "expected"), [
        (-MAX_SAFE_INT, -MAX_SAFE_INT), (MAX_SAFE_INT, MAX_SAFE_INT), (1.0, 1), ("1", "1"),
        (np.int32(-7), -7), (np.float64(42), 42), (np.str_("a"), "a"),
    ])
    def test_normalizes_scalar(self, value, expected) -> None:
        result = bms._mesh_vertex_id(value)
        assert result == expected
        assert type(result) is type(expected)

    @pytest.mark.parametrize("value", [None, True, np.bool_(False), np.nan, np.inf, 0.5, 2**53, -(2**53), [1, 2]])
    def test_rejects_invalid_scalar(self, value) -> None:
        with pytest.raises(ValueError, match="mesh vertex IDs must be strings or integers in the JavaScript safe integer range"):
            bms._mesh_vertex_id(value)

    def test_distinguishes_numeric_and_string_ids(self) -> None:
        vertices = bms.ColumnDataSource(dict(node=[1, "1", "__proto__"]))
        assert bms._mesh_vertex_rows(vertices, "node") == {1: 0, "1": 1, "__proto__": 2}

    def test_duplicate_after_normalization(self) -> None:
        vertices = bms.ColumnDataSource(dict(node=[42, "42", np.float64(42)]))
        with pytest.raises(ValueError, match="duplicate mesh vertex ID 42 at row 2"):
            bms._mesh_vertex_rows(vertices, "node")

    def test_missing_field(self) -> None:
        with pytest.raises(ValueError, match="unknown vertex ID field 'node'"):
            bms._mesh_vertex_rows(bms.ColumnDataSource(), "node")


class TestDenseMeshIDs:
    def test_sparse_integer_ids_use_bulk_validation(self, monkeypatch) -> None:
        def unexpected_scalar_lookup(*args):
            pytest.fail("dense integer arrays should not need a row dictionary")

        monkeypatch.setattr(bms, "_mesh_vertex_rows", unexpected_scalar_lookup)
        ids = MAX_SAFE_INT - np.arange(300, dtype=np.int64) * 10000
        vertices = dict(id=ids, x=np.arange(len(ids)), y=np.zeros(len(ids)))
        cells = ids.astype(np.uint64).reshape(-1, 3)
        mesh = bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field="id")
        assert not check_integrity([mesh]).error

    @pytest.mark.parametrize(("ids", "cells"), [
        (np.array([30, -5, 10]), np.array([[10, 30], [-5, 10]], dtype=np.int32)),
        (np.array([MAX_SAFE_INT, 0], dtype=np.uint64), np.array([[0, MAX_SAFE_INT]])),
        (np.array([-MAX_SAFE_INT, 0]), np.array([[0]], dtype=np.uint64)),
        (np.array([], dtype=int), np.empty((0, 3), dtype=int)),
    ])
    def test_valid(self, ids, cells) -> None:
        assert bms._valid_dense_mesh_ids(ids, cells, len(ids), omit=False)

    @pytest.mark.parametrize("omit", [False, True])
    @pytest.mark.parametrize(("ids", "cells"), [
        ([10], np.array([[10]])),
        (np.array([10]), [[10]]),
        (np.array([10.0]), np.array([[10]])),
        (np.array([10]), np.array([[10.0]])),
        (np.array([[10]]), np.array([[10]])),
        (np.array([10]), np.array([10])),
    ])
    def test_defer_to_scalar_validation(self, ids, cells, omit) -> None:
        assert not bms._valid_dense_mesh_ids(ids, cells, len(ids), omit=omit)

    @pytest.mark.parametrize("policy", ["error", "omit"])
    @pytest.mark.parametrize(("ids", "cells", "message"), [
        ([10, 20, 10], [[10]], "duplicate mesh vertex ID 10 at row 2"),
        ([MAX_SAFE_INT + 1], np.empty((0, 1), dtype=int), "JavaScript safe integer range"),
        ([10], [[-MAX_SAFE_INT - 1]], "JavaScript safe integer range"),
        ([10], [[2**64 - 1]], "JavaScript safe integer range"),
    ])
    def test_errors_retain_scalar_diagnostics(self, ids, cells, message, policy) -> None:
        vertices = dict(id=np.array(ids), x=np.zeros(len(ids)), y=np.zeros(len(ids)))
        with pytest.raises(ValueError, match=message):
            bms.MeshDataSource(vertices=vertices, cells=np.asarray(cells),
                               vertex_id_field="id", invalid_references=policy)

    @pytest.mark.parametrize("omit", [False, True])
    @pytest.mark.parametrize(("reference", "length"), [(20, 1), (99, 2)])
    def test_unresolved_ids(self, reference, length, omit) -> None:
        assert bms._valid_dense_mesh_ids(np.array([10, 20]), np.array([[reference]]), length, omit=omit) == omit

    def test_revalidate_after_edit(self) -> None:
        mesh = bms.MeshDataSource(vertices=dict(id=np.array([30, 10]), x=[0, 1], y=[0, 1]),
                                  cells=np.array([[10], [30]]), vertex_id_field="id")
        mesh.vertices.patch(dict(id=[(0, 20)]))
        [error] = check_integrity([mesh]).error
        assert error.extra == "unknown mesh vertex ID 30 in cell 1"


class TestMeshReferences:
    @pytest.mark.parametrize(("id_field", "reference", "message"), [
        (None, -1, "index -1 is out of bounds"),
        (None, 1, "index 1 is out of bounds"),
        ("id", 11, "unknown mesh vertex ID 11 in cell 1"),
    ])
    @pytest.mark.parametrize("dense", [False, True], ids=["rows", "numpy"])
    def test_reports_first_bad_reference(self, id_field, reference, message, dense) -> None:
        vertices = bms.ColumnDataSource(dict(x=[0], y=[0], id=[10]))
        rows = [[0 if id_field is None else 10], [reference], [999]]
        cells = bms.ColumnDataSource(dict(nodes=np.array(rows) if dense else rows))
        with pytest.raises(ValueError, match=message):
            bms._validate_mesh_references(vertices, cells, "nodes", id_field, omit=False)

    @pytest.mark.parametrize("policy", ["error", "omit"])
    @pytest.mark.parametrize(("id_field", "ids", "rows", "message"), [
        (None, [10], [[True]], "indices must be integers"),
        (None, [10], [[np.bool_(True)]], "indices must be integers"),
        (None, [10], [[0.5]], "indices must be integers"),
        ("id", [10, 10], [[10]], "duplicate mesh vertex ID"),
        ("id", [True], [], "mesh vertex IDs must be"),
        ("id", [10], [[0.5]], "mesh vertex IDs must be"),
    ])
    def test_malformed_references_always_fail(self, policy, id_field, ids, rows, message) -> None:
        with pytest.raises(ValueError, match=message):
            bms.MeshDataSource(vertices=dict(id=ids, x=[0]*len(ids), y=[0]*len(ids)), cells=dict(vertices=rows),
                               vertex_id_field=id_field, invalid_references=policy)

    @pytest.mark.parametrize("policy", ["error", "omit"])
    @pytest.mark.parametrize("id_field", [None, "id"])
    @pytest.mark.parametrize(("cells", "message"), [
        ({"other": [[0]]}, "unknown connectivity field 'nodes'"),
        ({"nodes": [0]}, "sequences of vertex IDs or indices"),
        ({"nodes": np.empty((1, 0, 3), dtype=int)}, "one-dimensional sequences"),
    ])
    def test_malformed_columns_always_fail(self, cells, message, policy, id_field) -> None:
        with pytest.raises(ValueError, match=message):
            bms.MeshDataSource(vertices=dict(x=[0], y=[0], id=[0]), cells=cells, connectivity_field="nodes",
                               vertex_id_field=id_field, invalid_references=policy)

    @pytest.mark.parametrize("indices", [np.array([[0, -1]]), np.array([[0, 1]], dtype=np.uint32)])
    def test_dense_index_bounds(self, indices) -> None:
        with pytest.raises(ValueError, match=f"index {indices[0, 1]} is out of bounds"):
            bms.MeshDataSource(vertices=[[0, 0]], cells=indices)

    @pytest.mark.parametrize(("id_field", "indices"), [
        (None, np.array([[0, -1]])), (None, np.array([[0, 1]], dtype=np.uint32)), ("id", np.array([[10, 99]])),
    ])
    def test_omit_preserves_dense_references(self, id_field, indices) -> None:
        mesh = bms.MeshDataSource(vertices=dict(x=[0], y=[0], id=[10]), cells=indices,
                                  vertex_id_field=id_field, invalid_references="omit")
        np.testing.assert_array_equal(mesh.cells.data["vertices"], indices)
        assert check_integrity([mesh]).error == []


class TestMeshDataSource:
    def test_keyword_only(self) -> None:
        with pytest.raises(TypeError, match="MeshDataSource only accepts keyword arguments"):
            bms.MeshDataSource([], [])

    def test_properties(self) -> None:
        assert issubclass(bms.MeshDataSource, bms.IndexedDataSource)
        assert bms.MeshDataSource.properties().keys() - bms.IndexedDataSource.properties().keys() == {
            "vertices", "cells", "x_field", "y_field", "z_field", "connectivity_field", "vertex_id_field", "invalid_references",
        }

    def test_defaults(self) -> None:
        mesh = bms.MeshDataSource()
        assert (mesh.x_field, mesh.y_field, mesh.z_field) == ("x", "y", "z")
        assert (mesh.connectivity_field, mesh.vertex_id_field, mesh.invalid_references) == ("vertices", None, "error")
        assert mesh.length == 0

    def test_empty_children(self) -> None:
        mesh = bms.MeshDataSource()
        assert mesh.vertices.data == dict(x=[], y=[])
        assert mesh.cells.data == dict(vertices=[])

    @pytest.mark.parametrize(("factory", "expected"), [
        (bms._default_mesh_vertices, dict(x=[], y=[])), (bms._default_mesh_cells, dict(vertices=[])),
    ])
    def test_default_sources_are_independent(self, factory, expected) -> None:
        source = factory()
        assert source.data == expected
        assert source is not factory()

    @pytest.mark.parametrize("x", [None, "u"])
    @pytest.mark.parametrize("y", [None, "v"])
    @pytest.mark.parametrize("z", [None, "w"])
    @pytest.mark.parametrize("connectivity", [None, "nodes"])
    def test_generated_field_names(self, x, y, z, connectivity) -> None:
        fields = dict(x_field=x, y_field=y, z_field=z, connectivity_field=connectivity)
        overrides = {name: value for name, value in fields.items() if value is not None}
        mesh = bms.MeshDataSource(vertices=np.array([[1, 2, 3], [4, 5, 6]]), cells=np.array([[1, 0]]), **overrides)
        expected = {x or "x": [1, 4], y or "y": [2, 5], z or "z": [3, 6]}
        assert {k: list(v) for k, v in mesh.vertices.data.items()} == expected
        assert mesh.cells.data[connectivity or "vertices"].tolist() == [[1, 0]]

    @pytest.mark.parametrize(("id_field", "row"), [(None, [0, 1]), ("id", [10, 20]), ("id", ["a", "b"])])
    @pytest.mark.parametrize("cells", [
        pytest.param(np.array, id="flat"),
        pytest.param(lambda row: np.array([row]), id="dense"),
        pytest.param(lambda row: [(row, {"value": 7})], id="pair"),
        pytest.param(lambda row: [{"nodes": np.array(row), "value": 7}], id="record"),
    ])
    def test_connectivity_inputs(self, id_field, row, cells) -> None:
        vertices = dict(x=[0, 1], y=[1, 2], id=np.array(row))
        mesh = bms.MeshDataSource(vertices=vertices, cells=cells(row), vertex_id_field=id_field, connectivity_field="nodes")
        assert mesh.length == 1
        assert list(mesh.cells.data["nodes"][0]) == row

    def test_ragged_cells_preserve_attributes(self) -> None:
        cells = dict(vertices=[[0, 1, 2], [0, 2, 3, 1]], value=[10, 20])
        mesh = bms.MeshDataSource(vertices=[[0, 0], [1, 0], [1, 1], [0, 1]], cells=cells)
        assert mesh.cells.data == cells
        assert mesh.length == 2

    @pytest.mark.parametrize(("id_field", "row", "message"), [
        (None, [0, 1], "index 1 is out of bounds"),
        ("id", [10, 99], "unknown mesh vertex ID 99"),
    ])
    def test_unresolved_references_fail_by_default(self, id_field, row, message) -> None:
        with pytest.raises(ValueError, match=message):
            bms.MeshDataSource(vertices=dict(x=[0], y=[0], id=[10]), cells=[row], vertex_id_field=id_field)

    @pytest.mark.parametrize("policy", ["error", "omit"])
    def test_requires_configured_id_field(self, policy) -> None:
        with pytest.raises(ValueError, match="unknown vertex ID field 'id'"):
            bms.MeshDataSource(vertices=[[0, 0]], cells=[[10]], vertex_id_field="id", invalid_references=policy)

    @pytest.mark.parametrize("attr", ["vertices", "cells"])
    def test_children_are_readonly(self, attr) -> None:
        with pytest.raises(RuntimeError, match=f"MeshDataSource.{attr} is a readonly property"):
            setattr(bms.MeshDataSource(), attr, bms.ColumnDataSource())

    def test_unknown_reference_policy(self) -> None:
        with pytest.raises(ValueError, match="invalid_references"):
            bms.MeshDataSource(invalid_references="skip")

    @pytest.mark.parametrize("own_selection", [False, True])
    @pytest.mark.parametrize("own_policy", [False, True])
    def test_selection_defaults_can_be_overridden_independently(self, own_selection, own_policy) -> None:
        cells = bms.ColumnDataSource(dict(vertices=[]))
        overrides = {}
        if own_selection:
            overrides["selected"] = Selection()
        if own_policy:
            overrides["selection_policy"] = IntersectRenderers()
        mesh = bms.MeshDataSource(cells=cells, **overrides)
        assert mesh.selected is overrides.get("selected", cells.selected)
        assert mesh.selection_policy is overrides.get("selection_policy", cells.selection_policy)

    @pytest.mark.parametrize("id_field", [None, "id"])
    @pytest.mark.parametrize("vertices", [None, []])
    def test_empty_custom_fields(self, vertices, id_field) -> None:
        mesh = bms.MeshDataSource(vertices=vertices, vertex_id_field=id_field, x_field="u", y_field="v", connectivity_field="faces")
        assert mesh.cells.data == dict(faces=[])
        data = dict(u=[1], v=[2])
        if id_field is not None:
            data["id"] = [10]
        mesh.vertices.stream(data)
        assert mesh.vertices.data == data

    @pytest.mark.parametrize("dimension", [2, 3])
    @pytest.mark.parametrize("id_field", [None, "id"])
    def test_stream_into_empty_shaped_vertices(self, dimension, id_field) -> None:
        mesh = bms.MeshDataSource(vertices=np.empty((0, dimension)), vertex_id_field=id_field)
        data = dict(x=[0], y=[1])
        if dimension == 3:
            data["z"] = [2]
        if id_field is not None:
            data["id"] = [10]
        assert mesh.vertices.data.keys() == data.keys()
        mesh.vertices.stream(data)
        mesh.cells.stream(dict(vertices=[[0 if id_field is None else 10]]))
        assert mesh.length == 1

    @pytest.mark.parametrize(("id_field", "ids"), [
        (None, [2, 0, 1]),
        ("node_id", [100, -7, 42]),
        ("node_id", ["left", "right", "center"]),
        ("node_id", [1, "1", "__proto__"]),
    ])
    def test_preserves_connectivity_and_column_sources(self, id_field, ids) -> None:
        vertices = bms.ColumnDataSource(dict(node_id=ids, x=[0, 2, 1], y=[0, 0, 1]))
        cells = bms.ColumnDataSource(dict(nodes=[ids], value=[10]))
        mesh = bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field=id_field, connectivity_field="nodes")
        assert mesh.vertices is vertices
        assert mesh.cells is cells
        assert mesh.cells.data["nodes"] == [ids]
        assert check_integrity([mesh]).error == []

    @pytest.mark.parametrize("id_field", [None, "id"])
    @pytest.mark.parametrize("vertex_type", [bms.ColumnDataSource, bms.RecordDataSource, _StorageNeutralSource])
    @pytest.mark.parametrize("cell_type", [bms.ColumnDataSource, bms.RecordDataSource, _StorageNeutralSource])
    def test_reference_resolution_with_indexed_children(self, vertex_type, cell_type, id_field) -> None:
        def source(cls, row):
            if cls is bms.ColumnDataSource:
                return cls(data={name: [value] for name, value in row.items()})
            if cls is bms.RecordDataSource:
                return cls(records=[row])
            return cls()

        vertices = source(vertex_type, dict(x=0, y=0, id=10))
        cells = source(cell_type, dict(vertices=[99]))
        if vertex_type is bms.ColumnDataSource and cell_type is bms.ColumnDataSource:
            message = "index 99 is out of bounds" if id_field is None else "unknown mesh vertex ID 99"
            with pytest.raises(ValueError, match=message):
                bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field=id_field)
            return

        # Python defers reference resolution when either child has no columns.
        mesh = bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field=id_field)
        assert mesh.vertices is vertices
        assert mesh.cells is cells
        assert check_integrity([mesh]).error == []

    def test_length_tracks_record_cells(self) -> None:
        cells = bms.RecordDataSource(records=[dict(vertices=[0]), dict(vertices=[1])])
        mesh = bms.MeshDataSource(vertices=[[0, 0], [1, 1]], cells=cells)
        assert mesh.length == 2
        cells.records = []
        assert mesh.length == 0


class TestMeshDataFrames:
    @pytest.mark.parametrize("by_id", [False, True])
    def test_custom_fields_and_attributes(self, by_id) -> None:
        pd = pytest.importorskip("pandas")
        vertices = pd.DataFrame({
            "Node Index": [10, 20, 30, 40], "X": [0., 1., 1., 0.], "Y": [0., 0., 1., 1.],
            "temperature": [12., 13., 15., 14.],
        })
        cells = pd.DataFrame({
            "Element Index": [100, 200], "material": ["steel", "aluminum"],
            "Node Indices": [[10, 20, 30], [10, 30, 40]] if by_id else [[0, 1, 2], [0, 2, 3]],
        })
        mesh = bms.MeshDataSource(vertices=vertices, cells=cells, x_field="X", y_field="Y",
                                  connectivity_field="Node Indices", vertex_id_field="Node Index" if by_id else None)
        assert {k: list(mesh.vertices.data[k]) for k in vertices} == vertices.to_dict("list")
        assert {k: list(mesh.cells.data[k]) for k in cells} == cells.to_dict("list")
        assert mesh.length == 2

    def test_named_index_as_vertex_ids(self) -> None:
        pd = pytest.importorskip("pandas")
        vertices = pd.DataFrame({"X": [0, 2, 1], "Y": [0, 0, 1]}, index=pd.Index([10, 20, 30], name="Node Index"))
        mesh = bms.MeshDataSource(
            vertices=vertices, cells=[[30, 10, 20]], vertex_id_field="Node Index", x_field="X", y_field="Y",
        )
        assert list(mesh.vertices.data["Node Index"]) == [10, 20, 30]
        assert mesh.cells.data["vertices"] == [[30, 10, 20]]


class TestMeshValidation:
    def test_populate_vertices_before_validation(self) -> None:
        vertices = bms.ColumnDataSource()
        mesh = bms.MeshDataSource(vertices=vertices, cells=[[0]])
        [error] = check_integrity([mesh]).error
        assert error.extra == "unknown mesh coordinate field 'x'"
        vertices.data = dict(x=[1], y=[2])
        assert not check_integrity([mesh]).error

    @pytest.mark.parametrize(("data", "id_field"), [({}, None), (dict(id=[], x=[], y=[]), "id")])
    def test_web_vertices_can_load_in_the_browser(self, data, id_field) -> None:
        vertices = bms.AjaxDataSource(data_url="/nodes", data=data)
        mesh = bms.MeshDataSource(vertices=vertices, cells=[[0]], vertex_id_field=id_field, invalid_references="omit")
        assert not check_integrity([mesh]).error

    def test_web_vertices_require_a_configured_id_column(self) -> None:
        vertices = bms.AjaxDataSource(data_url="/nodes")
        with pytest.raises(ValueError, match="unknown vertex ID field 'id'"):
            bms.MeshDataSource(vertices=vertices, cells=[[10]], vertex_id_field="id", invalid_references="omit")

    @pytest.mark.parametrize("vertices", [
        {}, bms.ColumnDataSource(dict(y=[])), bms.AjaxDataSource(data_url="/nodes", data=dict(y=[])),
    ])
    def test_incomplete_vertex_columns(self, vertices) -> None:
        with pytest.raises(ValueError, match="unknown mesh coordinate field 'x'"):
            bms.MeshDataSource(vertices=vertices)

    @pytest.mark.parametrize("policy", ["error", "omit"])
    @pytest.mark.parametrize("field", ["x_field", "y_field"])
    def test_missing_coordinate_field(self, field, policy) -> None:
        with pytest.raises(ValueError, match="unknown mesh coordinate field 'missing'"):
            bms.MeshDataSource(vertices=dict(x=[0], y=[0]), invalid_references=policy, **{field: "missing"})

    @pytest.mark.parametrize("field", ["x_field", "y_field"])
    def test_revalidate_coordinate_field(self, field) -> None:
        mesh = bms.MeshDataSource(vertices=[[0, 0]], cells=[[0]])
        setattr(mesh, field, "missing")
        [error] = check_integrity([mesh]).error
        assert error.code == MALFORMED_MESH_SOURCE.code
        assert error.extra == "unknown mesh coordinate field 'missing'"

    def test_missing_dataframe_coordinate(self) -> None:
        pd = pytest.importorskip("pandas")
        with pytest.raises(ValueError, match="unknown mesh coordinate field 'Y'"):
            bms.MeshDataSource(vertices=pd.DataFrame({"X": [0], "y": [0]}), x_field="X", y_field="Y")

    @pytest.mark.parametrize("field", ["geometry", "xs", "ys", "zs"])
    def test_shadowed_cell_column(self, field) -> None:
        mesh = bms.MeshDataSource(vertices=[[0, 0]], cells={"vertices": [[0]], field: [17]})
        [warning] = check_integrity([mesh]).warning
        assert warning.code == SHADOWED_MESH_FIELDS.code
        assert warning.extra == f"{mesh}: {field}"
        assert mesh.cells.data[field] == [17]

    def test_shadowed_geometry_attributes_only(self) -> None:
        cells = bms.GeometryDataSource(geometries=[None], data=dict(vertices=[[0]], xs=[1]))
        mesh = bms.MeshDataSource(vertices=[[0, 0]], cells=cells)
        [warning] = check_integrity([mesh]).warning
        assert warning.extra == f"{mesh}: xs"

    def test_shadowed_record_fields(self) -> None:
        cells = bms.RecordDataSource(records=[dict(vertices=[0]), dict(vertices=[1], ys=1, geometry=2)])
        mesh = bms.MeshDataSource(vertices=[[0, 0], [1, 1]], cells=cells)
        [warning] = check_integrity([mesh]).warning
        assert warning.extra == f"{mesh}: geometry, ys"

    def test_shadowing_tracks_cell_columns_only(self) -> None:
        mesh = bms.MeshDataSource(vertices=dict(x=[0], y=[0], xs=[1]), cells=[[0]])
        assert check_integrity([mesh]).warning == []
        mesh.cells.data["xs"] = [2]
        assert len(check_integrity([mesh]).warning) == 1
        del mesh.cells.data["xs"]
        assert check_integrity([mesh]).warning == []

    @pytest.mark.parametrize(("coordinates", "missing"), [([0, 1], True), ([0, 1, 0, 5], False)])
    @pytest.mark.parametrize("policy", ["error", "omit"])
    @pytest.mark.parametrize("id_field", [None, "id"])
    def test_misaligned_vertex_columns(self, coordinates, missing, policy, id_field) -> None:
        mesh = bms.MeshDataSource(vertices=dict(x=[0, 1, 0], y=[0, 0, 1], id=[10, 20, 30]),
                                  cells=[[0, 1, 2]] if id_field is None else [[10, 20, 30]],
                                  vertex_id_field=id_field, invalid_references=policy)
        with pytest.warns(UserWarning, match="columns must be of the same length"):
            mesh.vertices.data["x"] = coordinates
        errors = check_integrity([mesh]).error
        if missing and policy == "error":
            [error] = errors
            assert error.code == MALFORMED_MESH_SOURCE.code
            assert error.extra == "mesh connectivity index 2 is out of bounds"
        else:
            assert errors == []

    @pytest.fixture
    def mesh(self):
        return bms.MeshDataSource(vertices=dict(id=["a", "b", "c"], x=[0, 1, 0], y=[0, 0, 1]),
                                  cells=[["a", "b", "c"]], vertex_id_field="id")

    def test_validate_between_id_patches(self, mesh) -> None:
        mesh.vertices.patch(dict(id=[(0, "A")]))
        [error] = check_integrity([mesh]).error
        assert error.extra == "unknown mesh vertex ID 'a' in cell 0"
        mesh.cells.patch(dict(vertices=[(0, ["A", "b", "c"])]))
        assert check_integrity([mesh]).error == []

    def test_revalidate_id_field(self, mesh) -> None:
        mesh.vertex_id_field = "missing"
        [error] = check_integrity([mesh]).error
        assert error.extra == "unknown vertex ID field 'missing'"

    def test_revalidate_streamed_ids(self, mesh) -> None:
        mesh.vertices.stream(dict(id=["a"], x=[2], y=[2]))
        [error] = check_integrity([mesh]).error
        assert error.extra == "duplicate mesh vertex ID 'a' at row 3"

    @pytest.mark.parametrize(("field", "row"), [(None, [0, 99]), ("id", [10, 99])])
    def test_switch_from_omit_to_error(self, field, row) -> None:
        mesh = bms.MeshDataSource(vertices=dict(id=[10], x=[0], y=[0]), cells=[row],
                                  vertex_id_field=field, invalid_references="omit")
        assert mesh.cells.data["vertices"] == [row]
        assert check_integrity([mesh]).error == []
        mesh.invalid_references = "error"
        [error] = check_integrity([mesh]).error
        assert error.code == MALFORMED_MESH_SOURCE.code


class TestMeshDocument:
    @pytest.mark.parametrize(("policy", "id_field", "row"), [
        ("error", None, [2, 0, 1]), ("error", "node", [30, 10, 20]),
        ("omit", None, [3, 0, 1]), ("omit", "node", [40, 10, 20]),
    ])
    def test_round_trip(self, policy, id_field, row) -> None:
        mesh = bms.MeshDataSource(vertices=dict(node=[10, 20, 30], u=[0, 1, 0], v=[0, 0, 1], w=[1, 2, 3]),
                                  cells=[row], vertex_id_field=id_field, connectivity_field="faces", invalid_references=policy,
                                  x_field="u", y_field="v", z_field="w")
        doc = Document()
        doc.add_root(mesh)
        [other] = Document.from_json(doc.to_json()).roots
        assert isinstance(other, bms.MeshDataSource)
        assert (other.x_field, other.y_field, other.z_field) == ("u", "v", "w")
        assert (other.connectivity_field, other.vertex_id_field, other.invalid_references) == ("faces", id_field, policy)
        assert other.cells.data == dict(faces=[row])

    def test_linked_selection(self) -> None:
        mesh = bms.MeshDataSource()
        doc = Document()
        doc.add_root(mesh)
        [other] = Document.from_json(doc.to_json()).roots
        assert other.selected is other.cells.selected
        assert other.selection_policy is other.cells.selection_policy

    def test_patch_and_stream_both_children(self) -> None:
        mesh = bms.MeshDataSource(vertices=dict(id=[10, 20, 30], x=[0, 1, 0], y=[0, 0, 1]),
                                  cells=[[10, 20, 30]], vertex_id_field="id")
        plot = figure()
        plot.geometry(source=mesh)
        plot.scatter("x", "y", source=mesh.vertices)
        doc = Document()
        doc.add_root(plot)
        clone = Document.from_json(doc.to_json())
        other = clone.get_model_by_id(mesh.id)
        events = []
        doc.on_change(events.append)
        doc.hold()
        mesh.vertices.patch(dict(id=[(0, 100)], x=[(0, 0.25)]))
        mesh.cells.patch(dict(vertices=[(0, [100, 20, 30])]))
        mesh.vertices.stream(dict(id=[40], x=[1], y=[1]))
        mesh.cells.stream(dict(vertices=[[20, 40, 30]]))
        doc.unhold()
        apply_patch(patch_doc(events), clone)
        assert list(other.vertices.data["id"]) == [100, 20, 30, 40]
        assert list(other.vertices.data["x"]) == [0.25, 1, 0, 1]
        assert other.cells.data == dict(vertices=[[100, 20, 30], [20, 40, 30]])
        assert other.selected is other.cells.selected
