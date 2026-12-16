import numpy as np
import pytest

import bokeh.models.sources as bms


class _StorageNeutralSource(bms.IndexedDataSource):
    """Exercise non-columnar children without registering a public model."""


class TestMeshDataSource:
    @pytest.mark.parametrize("coordinates", [[0, 1], [0, 1, 0, 5]])
    @pytest.mark.parametrize("policy", ["error", "omit"])
    @pytest.mark.parametrize("id_field", [None, "id"])
    def test_validates_temporarily_misaligned_vertex_columns(self, coordinates, policy, id_field) -> None:
        from bokeh.core.validation import check_integrity

        mesh = bms.MeshDataSource(vertices=dict(x=[0, 1, 0], y=[0, 0, 1], id=[10, 20, 30]),
                                  cells=[[0, 1, 2]] if id_field is None else [[10, 20, 30]],
                                  vertex_id_field=id_field, invalid_references=policy)
        with pytest.warns(UserWarning, match="columns must be of the same length"):
            mesh.vertices.data["x"] = coordinates
        errors = check_integrity([mesh]).error
        if len(coordinates) < 3 and policy == "error":
            assert len(errors) == 1
            assert errors[0].name == "MALFORMED_MESH_SOURCE"
            assert "out of bounds" in errors[0].extra
        else:
            assert errors == []

    @pytest.mark.parametrize("by_id", [False, True])
    def test_accepts_flat_numpy_connectivity(self, by_id: bool) -> None:
        cells = np.array([10, 20, 30] if by_id else [0, 1, 2])
        source = bms.MeshDataSource(
            vertices=dict(id=[10, 20, 30], x=[0, 1, 0], y=[0, 0, 1]),
            cells=cells, vertex_id_field="id" if by_id else None,
        )
        assert source.length == 1
        np.testing.assert_array_equal(source.cells.data["vertices"][0], cells)

    def test_accepts_empty_flat_numpy_connectivity(self) -> None:
        source = bms.MeshDataSource(cells=np.array([], dtype=np.int32))
        assert source.length == 0

    def test_validates_current_vertex_ids_without_blocking_multi_source_updates(self) -> None:
        from bokeh.core.validation.check import check_integrity

        mesh = bms.MeshDataSource(
            vertices=dict(id=["a", "b", "c"], x=[0, 1, 0], y=[0, 0, 1]),
            cells=[["a", "b", "c"]], vertex_id_field="id",
        )
        mesh.vertices.patch(dict(id=[(0, "A")]))
        assert "unknown mesh vertex ID" in check_integrity([mesh]).error[0].extra
        mesh.cells.patch(dict(vertices=[(0, ["A", "b", "c"])]))
        assert check_integrity([mesh]).error == []
        mesh.vertex_id_field = "missing"
        assert "unknown vertex ID field" in check_integrity([mesh]).error[0].extra
        mesh.vertex_id_field = "id"
        mesh.vertices.stream(dict(id=["A"], x=[2], y=[2]))
        assert "duplicate mesh vertex ID" in check_integrity([mesh]).error[0].extra

    def test_accepts_empty_id_based_mesh(self) -> None:
        source = bms.MeshDataSource(vertex_id_field="id")
        assert source.vertices.data == dict(x=[], y=[], id=[])
        assert source.cells.data == dict(vertices=[])

    def test_default_sources_define_coordinate_and_connectivity_fields(self) -> None:
        source = bms.MeshDataSource()

        assert source.vertices.data == dict(x=[], y=[])
        assert source.cells.data == dict(vertices=[])
        assert source.selected is source.cells.selected
        assert source.selection_policy is source.cells.selection_policy
        assert source.length == 0

    def test_accepts_explicit_empty_data_and_custom_connectivity_field(self) -> None:
        source = bms.MeshDataSource(vertices=[], cells=[], connectivity_field="faces")

        assert source.vertices.data == dict(x=[], y=[])
        assert source.cells.data == dict(faces=[])

        single = bms.MeshDataSource(vertices=[[0, 0], [1, 0], [0, 1]], cells=[0, 1, 2])
        assert single.cells.data == dict(vertices=[[0, 1, 2]])

    def test_accepts_dense_vertices_and_connectivity(self) -> None:
        source = bms.MeshDataSource(
            vertices=np.array([[0, 0, 1], [2, 0, 2], [1, 1, 3]], dtype=np.float32),
            cells=np.array([[0, 1, 2]], dtype=np.int32),
        )

        assert np.array_equal(source.vertices.data["x"], [0, 2, 1])
        assert np.array_equal(source.vertices.data["y"], [0, 0, 1])
        assert np.array_equal(source.vertices.data["z"], [1, 2, 3])
        assert np.array_equal(source.cells.data["vertices"], [[0, 1, 2]])
        assert source.length == 1

    def test_accepts_ragged_cells_and_cell_attributes(self) -> None:
        source = bms.MeshDataSource(
            vertices={"x": [0, 1, 1, 0], "y": [0, 0, 1, 1]},
            cells={"vertices": [[0, 1, 2], [0, 2, 3]], "value": [10, 20]},
        )

        assert source.cells.data == {
            "vertices": [[0, 1, 2], [0, 2, 3]],
            "value": [10, 20],
        }
        assert source.length == 2

    @pytest.mark.parametrize("by_id", [False, True])
    def test_accepts_dataframes_with_custom_field_names(self, by_id: bool) -> None:
        pd = pytest.importorskip("pandas")
        vertices = pd.DataFrame({
            "Node Index": [10, 20, 30, 40],
            "X": [0.0, 1.0, 1.0, 0.0],
            "Y": [0.0, 0.0, 1.0, 1.0],
            "temperature": [12.0, 13.0, 15.0, 14.0],
        })
        cells = pd.DataFrame({
            "Element Index": [100, 200],
            "Node Indices": [[10, 20, 30], [10, 30, 40]] if by_id else [[0, 1, 2], [0, 2, 3]],
            "material": ["steel", "aluminum"],
        })

        source = bms.MeshDataSource(
            vertices=vertices,
            cells=cells,
            x_field="X",
            y_field="Y",
            connectivity_field="Node Indices",
            vertex_id_field="Node Index" if by_id else None,
        )

        assert list(source.vertices.data["Node Index"]) == [10, 20, 30, 40]
        assert list(source.vertices.data["X"]) == [0.0, 1.0, 1.0, 0.0]
        assert list(source.vertices.data["Y"]) == [0.0, 0.0, 1.0, 1.0]
        assert list(source.vertices.data["temperature"]) == [12.0, 13.0, 15.0, 14.0]
        assert list(source.cells.data["Element Index"]) == [100, 200]
        assert list(source.cells.data["Node Indices"]) == list(cells["Node Indices"])
        assert list(source.cells.data["material"]) == ["steel", "aluminum"]
        assert source.length == 2

    @pytest.mark.parametrize("ids", [[100, -7, 42], ["left", "right", "center"], [1, "1", "__proto__"]])
    def test_preserves_id_connectivity_and_child_sources(self, ids) -> None:
        vertices = bms.ColumnDataSource(dict(node_id=ids, x=[0, 2, 1], y=[0, 0, 1]))
        cells = bms.ColumnDataSource(dict(nodes=[ids], value=[10]))
        mesh = bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field="node_id", connectivity_field="nodes")
        assert mesh.vertices is vertices
        assert mesh.cells is cells
        assert mesh.vertex_id_field == "node_id"
        assert mesh.cells.data["nodes"] == [ids]

    def test_accepts_id_connectivity_arrays_and_cell_records(self) -> None:
        vertices = dict(id=np.array([10, 20, 30]), x=[0, 2, 1], y=[0, 0, 1])
        for cells in (np.array([[10, 20, 30]]), [([10, 20, 30], {"value": 1})], [{"vertices": np.array([10, 20, 30])}]):
            mesh = bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field="id")
            assert list(mesh.cells.data["vertices"][0]) == [10, 20, 30]
        mesh = bms.MeshDataSource(
            vertices=dict(id=["a", "b", "c"], x=[0, 2, 1], y=[0, 0, 1]),
            cells=["a", "b", "c"], vertex_id_field="id",
        )
        assert mesh.cells.data["vertices"] == [["a", "b", "c"]]

    @pytest.mark.parametrize("by_id", [False, True])
    @pytest.mark.parametrize("mixed", [False, True])
    def test_accepts_numpy_connectivity_rows(self, by_id: bool, mixed: bool) -> None:
        ids = [10, 20, 30, 40] if by_id else [0, 1, 2, 3]
        first = [ids[0], ids[1], ids[2]]
        second = [ids[0], ids[2], ids[3]]
        cells = [first if mixed else np.array(first), np.array(second)]
        mesh = bms.MeshDataSource(
            vertices=dict(id=ids, x=[0, 1, 1, 0], y=[0, 0, 1, 1]),
            cells=cells, vertex_id_field="id" if by_id else None,
        )
        assert mesh.cells.data["vertices"] == [first, second]

    def test_accepts_ragged_numpy_connectivity_rows(self) -> None:
        mesh = bms.MeshDataSource(
            vertices=[[0, 0], [1, 0], [1, 1], [0, 1]],
            cells=[np.array([0, 1, 2]), np.array([0, 1, 2, 3])],
        )
        assert mesh.cells.data["vertices"] == [[0, 1, 2], [0, 1, 2, 3]]

    @pytest.mark.parametrize("cell", [np.array([[0, 1, 2]]), np.array([0.5, 1, 2])])
    def test_rejects_invalid_numpy_connectivity_rows(self, cell: np.ndarray) -> None:
        with pytest.raises(ValueError, match="mesh connectivity"):
            bms.MeshDataSource(vertices=[[0, 0], [1, 0], [0, 1]], cells=[cell])

    def test_uses_named_dataframe_index_as_vertex_ids(self) -> None:
        pd = pytest.importorskip("pandas")
        vertices = pd.DataFrame({"X": [0, 2, 1], "Y": [0, 0, 1]}, index=pd.Index([10, 20, 30], name="Node Index"))
        mesh = bms.MeshDataSource(
            vertices=vertices, cells=[[30, 10, 20]], vertex_id_field="Node Index", x_field="X", y_field="Y",
        )
        assert list(mesh.vertices.data["Node Index"]) == [10, 20, 30]
        assert mesh.cells.data["vertices"] == [[30, 10, 20]]

    @pytest.mark.parametrize(("vertices", "cells", "message"), [
        ({"x": [0], "y": [0]}, [[10]], "unknown vertex ID field"),
        ({"id": [10, 10], "x": [0, 1], "y": [0, 0]}, [[10]], "duplicate mesh vertex ID"),
        ({"id": [10], "x": [0], "y": [0]}, [[20]], "unknown mesh vertex ID"),
        ({"id": [10], "x": [0], "y": [0]}, {"other": [[10]]}, "unknown connectivity field"),
        ({"id": [10], "x": [0], "y": [0]}, {"vertices": [10]}, "sequences of vertex IDs"),
    ])
    def test_rejects_invalid_id_connectivity(self, vertices, cells, message) -> None:
        with pytest.raises(ValueError, match=message):
            bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field="id")

    @pytest.mark.parametrize("vertex_id", [None, True, np.nan, np.inf, 0.5, 2**53, [1, 2]])
    def test_rejects_invalid_vertex_ids(self, vertex_id) -> None:
        with pytest.raises(ValueError, match="mesh vertex IDs must be strings or integers"):
            bms.MeshDataSource(vertices=dict(id=[vertex_id], x=[0], y=[0]), cells=[], vertex_id_field="id")

    def test_defers_id_resolution_for_storage_neutral_sources(self) -> None:
        vertices = _StorageNeutralSource()
        cells = _StorageNeutralSource()
        mesh = bms.MeshDataSource(vertices=vertices, cells=cells, vertex_id_field="id")
        assert mesh.vertices is vertices
        assert mesh.cells is cells

    def test_accepts_cell_records(self) -> None:
        source = bms.MeshDataSource(
            vertices=[[0, 0], [1, 0], [1, 1], [0, 1]],
            cells=[
                ([0, 1, 2], {"material": "a", "value": 10}),
                {"vertices": [0, 2, 3], "material": "b", "value": 20},
            ],
        )

        assert source.cells.data == {
            "vertices": [[0, 1, 2], [0, 2, 3]],
            "material": ["a", "b"],
            "value": [10, 20],
        }

    def test_rejects_reserved_connectivity_in_cell_attributes(self) -> None:
        with pytest.raises(ValueError, match="reserved 'faces' field"):
            bms.MeshDataSource(
                vertices=[[0, 0], [1, 0], [0, 1]],
                cells=[([0, 1, 2], {"faces": [2, 1, 0]})],
                connectivity_field="faces",
            )

    def test_accepts_storage_neutral_child_sources(self) -> None:
        vertices = _StorageNeutralSource()
        cells = _StorageNeutralSource()
        source = bms.MeshDataSource(vertices=vertices, cells=cells)

        assert source.vertices is vertices
        assert source.cells is cells

    def test_rejects_invalid_connectivity(self) -> None:
        with pytest.raises(ValueError, match="indices must be integers"):
            bms.MeshDataSource(vertices=[[0, 0]], cells=[[0.5]])

    def test_length_tracks_record_cells(self) -> None:
        cells = bms.RecordDataSource(records=[dict(vertices=[0]), dict(vertices=[1])])
        mesh = bms.MeshDataSource(vertices=[[0, 0], [1, 1]], cells=cells)
        assert mesh.length == 2
        cells.records = []
        assert mesh.length == 0

    def test_rejects_invalid_vertices(self) -> None:
        with pytest.raises(ValueError, match=r"mesh vertices must be an \(n, 2\) or \(n, 3\) array"):
            bms.MeshDataSource(vertices=[0, 1], cells=[])

    @pytest.mark.parametrize(("cells", "message"), [
        (np.array([[[0, 1, 2]]]), "one- or two-dimensional array"),
        (np.array([[0.5]]), "indices must be integers"),
        ([([0, 1, 2], {"value": 1}), [0, 1, 2]], "cannot mix"),
        ([{"value": 1}], "must define the 'vertices'"),
        ([{"vertices": np.array([0.5])}], "indices must be integers"),
        ([{"vertices": 0}], "must contain sequences"),
        ([{"vertices": [0.5]}], "indices must be integers"),
    ])
    def test_rejects_invalid_cell_shapes(self, cells, message) -> None:
        with pytest.raises(ValueError, match=message):
            bms.MeshDataSource(vertices=[[0, 0]], cells=cells)


@pytest.mark.parametrize("connectivity", [[[-1]], [[3]], [[True]], [[0.5]], [0]])
def test_validates_column_connectivity(connectivity) -> None:
    with pytest.raises(ValueError, match="mesh connectivity"):
        bms.MeshDataSource(vertices=[[0, 0]], cells={"vertices": connectivity})


@pytest.mark.parametrize("indices", [np.array([[0, -1]]), np.array([[0, 1]], dtype=np.uint32)])
def test_dense_connectivity_bounds(indices) -> None:
    with pytest.raises(ValueError, match=f"index {indices[0, 1]} is out of bounds"):
        bms.MeshDataSource(vertices=[[0, 0]], cells=indices)
    mesh = bms.MeshDataSource(vertices=[[0, 0]], cells=indices, invalid_references="omit")
    np.testing.assert_array_equal(mesh.cells.data["vertices"], indices)


def test_mesh_document_protocol() -> None:
    from bokeh.document import Document
    from bokeh.plotting import figure
    from bokeh.protocol import apply_patch, patch_doc
    from bokeh.transform import gather

    mesh = bms.MeshDataSource(vertices=dict(id=[10, 20, 30], x=[0, 1, 0], y=[0, 0, 1]),
                             cells=[[10, 20, 30]], vertex_id_field="id")
    plot = figure()
    renderer = plot.geometry(source=mesh)
    assert renderer.glyph.geometry == "geometry"
    assert gather(mesh.vertices, "x", indices="vertices").expr.indices == "vertices"
    plot.scatter("x", "y", source=mesh.vertices)
    doc = Document()
    doc.add_root(plot)
    clone = Document.from_json(doc.to_json())
    other = clone.get_model_by_id(mesh.id)
    assert isinstance(other, bms.MeshDataSource)
    assert "geometry" not in mesh.cells.data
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
    assert other.cells.data["vertices"] == [[100, 20, 30], [20, 40, 30]]
    assert other.selected is other.cells.selected


@pytest.mark.parametrize("by_id", [False, True])
def test_rejects_extra_connectivity_dimensions(by_id: bool) -> None:
    with pytest.raises(ValueError, match="mesh connectivity"):
        bms.MeshDataSource(vertices=dict(id=[0], x=[0], y=[0]),
                           cells={"vertices": np.empty((1, 0, 3), dtype=int)},
                           vertex_id_field="id" if by_id else None)


def test_explicit_empty_id_mesh() -> None:
    mesh = bms.MeshDataSource(vertices=[], cells=[], vertex_id_field="id")
    assert mesh.vertices.data == dict(x=[], y=[], id=[])


@pytest.mark.parametrize("vertices", [None, []])
def test_custom_empty_vertex_fields(vertices) -> None:
    mesh = bms.MeshDataSource(vertices=vertices, x_field="u", y_field="v")
    mesh.vertices.stream(dict(u=[1], v=[2]))
    assert mesh.vertices.data == dict(u=[1], v=[2])


@pytest.mark.parametrize("vertices", [[[1, 2, 3]], np.array([[1, 2, 3]])])
def test_custom_vertex_fields(vertices) -> None:
    mesh = bms.MeshDataSource(vertices=vertices, x_field="u", y_field="v", z_field="elev")
    assert {name: list(column) for name, column in mesh.vertices.data.items()} == dict(u=[1], v=[2], elev=[3])


def test_invalid_vertex_coordinates() -> None:
    with pytest.raises(ValueError, match="coordinates must be numbers"):
        bms.MeshDataSource(vertices=[["0", "1"]])
    with pytest.raises(ValueError, match="distinct"):
        bms.MeshDataSource(vertices=[[0, 1, 2]], z_field="x")


@pytest.mark.parametrize("field", ["x_field", "y_field"])
def test_missing_coordinate_field_validation(field) -> None:
    from bokeh.core.validation import check_integrity
    mesh = bms.MeshDataSource(vertices=dict(x=[0], y=[0]), cells=[[0]], **{field: "missing"})
    errors = check_integrity([mesh]).error
    assert len(errors) == 1
    assert errors[0].extra == "unknown mesh coordinate field 'missing'"


@pytest.mark.parametrize("by_id", [False, True])
def test_omit_policy_preserves_invalid_connectivity(by_id: bool) -> None:
    from bokeh.core.validation import check_integrity
    mesh = bms.MeshDataSource(vertices=dict(id=[10], x=[0], y=[0]),
                             cells=[[10, 99]] if by_id else [[0, 99]],
                             vertex_id_field="id" if by_id else None, invalid_references="omit")
    assert check_integrity([mesh]).error == []
    assert mesh.cells.data["vertices"] == ([[10, 99]] if by_id else [[0, 99]])
    from bokeh.document import Document
    doc = Document()
    doc.add_root(mesh)
    other = Document.from_json(doc.to_json()).get_model_by_id(mesh.id)
    assert other.invalid_references == "omit"
    mesh.invalid_references = "error"
    assert len(check_integrity([mesh]).error) == 1


@pytest.mark.parametrize("ids, cells", [([10, 10], [[10]]), ([True], [[True]]), ([10], [[0.5]])])
def test_omit_policy_still_rejects_invalid_ids(ids, cells) -> None:
    with pytest.raises(ValueError):
        bms.MeshDataSource(vertices=dict(id=ids, x=[0]*len(ids), y=[0]*len(ids)),
                           cells=cells, vertex_id_field="id", invalid_references="omit")


@pytest.mark.parametrize("dimension", [2, 3])
def test_empty_shaped_vertices_in_id_mode(dimension: int) -> None:
    mesh = bms.MeshDataSource(vertices=np.empty((0, dimension)), vertex_id_field="id")
    assert list(mesh.vertices.data["id"]) == []
    assert mesh.length == 0
    assert ("z" in mesh.vertices.data) == (dimension == 3)
    data = dict(x=[0], y=[1], id=[10])
    if dimension == 3:
        data["z"] = [2]
    mesh.vertices.stream(data)
    mesh.cells.stream(dict(vertices=[[10]]))
    assert mesh.length == 1


def test_empty_shaped_vertices_still_validate_dimensions() -> None:
    with pytest.raises(ValueError, match="mesh vertices"):
        bms.MeshDataSource(vertices=np.empty((0, 4)), vertex_id_field="id")
