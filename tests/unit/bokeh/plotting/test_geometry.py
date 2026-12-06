import runpy
from inspect import signature
from pathlib import Path

import numpy as np
import pytest

from bokeh.core.properties import value
from bokeh.core.validation import check_integrity
from bokeh.models import (
    ColumnDataSource,
    CustomJSTransform,
    Geometry,
    GeometryDataSource,
    GraphDataSource,
)
from bokeh.plotting import figure


def test_geometry_default_signature_and_docstring() -> None:
    method = figure().geometry
    assert signature(method).parameters["geometry"].default == "geometry"
    assert "(default: 'geometry')" in method.__doc__


def test_geometry_spec_forms_and_literal_source_conflict() -> None:
    shape = dict(type="Point", coordinates=[1, 2])
    source = ColumnDataSource(dict(shape=[shape]))
    assert figure().geometry({"field": "shape"}, source=source).glyph.geometry.field == "shape"
    transform = CustomJSTransform(v_func="return xs")
    transformed = figure().geometry({"field": "shape", "transform": transform}, source=source)
    assert transformed.glyph.geometry.transform is transform
    assert figure().geometry({"value": shape}).glyph.geometry == value(shape)
    assert figure().geometry(value(shape)).glyph.geometry == value(shape)
    with pytest.raises(ValueError, match="provide either literal geometry or a source"):
        figure().geometry(shape, source=source)


@pytest.mark.parametrize("source_type", [ColumnDataSource, GeometryDataSource])
def test_geometry_invalid_positional_input_errors(source_type) -> None:
    shape = dict(type="Point", coordinates=[1, 2])
    source = source_type([shape]) if source_type is GeometryDataSource else source_type(dict(geometry=[shape]))
    with pytest.raises(ValueError, match=r"pass it using source="):
        figure().geometry(source)
    with pytest.raises(ValueError, match="expected a GeoJSON geometry, feature, or sequence of features"):
        figure().geometry(42)


def test_geometry_invalid_input_does_not_hide_iterator_error() -> None:
    def broken_geometry():
        yield dict(type="Point", coordinates=[1, 2])
        raise TypeError("geometry generation failed")

    with pytest.raises(TypeError, match="geometry generation failed"):
        figure().geometry(broken_geometry())
    with pytest.raises(ValueError, match="expected a GeoJSON geometry"):
        figure().geometry(GraphDataSource())


def test_literal_geo_input_keeps_crs() -> None:
    class GeoObject:
        __geo_interface__ = dict(type="Point", coordinates=[1, 2])
        crs = "EPSG:4326"

    geographic = GeoObject()
    assert figure().geometry(geographic).data_source.crs == GeometryDataSource(geographic).crs == "EPSG:4326"


def test_explicit_polygon_geometry_field() -> None:
    source = ColumnDataSource(dict(shape=[dict(type="Polygon", coordinates=[[[0, 0], [1, 0], [0, 1]]])]))
    renderer = figure().geometry("shape", source=source)
    assert renderer.glyph.geometry == "shape"
    assert check_integrity([renderer]).error == []


def test_geometry_reference_example_binds_geometry(monkeypatch) -> None:
    plots = []
    monkeypatch.setattr("bokeh.plotting.show", plots.append)
    repo = Path(__file__).resolve().parents[4]
    runpy.run_path(str(repo / "examples/reference/models/Geometry.py"))
    [plot] = plots
    [renderer] = plot.renderers
    assert renderer.glyph.geometry == "geometry"
    assert isinstance(renderer.data_source, GeometryDataSource)
    assert {geometry["type"] for geometry in renderer.data_source.geometries} == {
        "Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection",
    }
    assert check_integrity([renderer]).error == []


def test_cartopy_polygon_geometries_keep_holes_colors_and_borders() -> None:
    crs = pytest.importorskip("cartopy.crs")
    feature = pytest.importorskip("cartopy.feature")
    shapely = pytest.importorskip("shapely.geometry")
    from bokeh.models import MultiLine
    from bokeh.plotting._geo_feature import add_polygon_geometries

    exterior = [(0, 0), (4, 0), (4, 4), (0, 4), (0, 0)]
    hole = [(1, 1), (1, 3), (3, 3), (3, 1), (1, 1)]
    projection = crs.PlateCarree()
    features = feature.ShapelyFeature([shapely.Polygon(exterior, [hole])], projection)
    plot = figure()
    add_polygon_geometries(plot, projection, features, color=["red"], draw_polygon_border=True)

    fill, border = plot.renderers
    assert isinstance(fill.glyph, Geometry)
    assert isinstance(fill.data_source, GeometryDataSource)
    assert len(fill.data_source.geometries) == 1
    geometry = fill.data_source.geometries[0]
    assert geometry["type"] == "MultiPolygon"
    assert np.allclose(geometry["coordinates"][0][0], exterior)
    assert np.allclose(geometry["coordinates"][0][1], hole)
    assert fill.data_source.data[fill.glyph.fill_color] == ["red"]
    assert isinstance(border.glyph, MultiLine)
    assert list(border.data_source.data[border.glyph.xs][0]) == [x for x, _ in exterior]


def test_literal_geometry_uses_geometry_source_with_visual_columns() -> None:
    shape = dict(type="Polygon", coordinates=[[[0, 0], [1, 0], [0, 1]]])
    renderer = figure().geometry([shape, shape], fill_color=["red", "blue"], hover_fill_color=["black", "gray"])
    source = renderer.data_source
    assert isinstance(source, GeometryDataSource)
    assert source.geometries == [shape, shape]
    assert list(source.data["fill_color"]) == ["red", "blue"]
    assert list(source.data["hover_fill_color"]) == ["black", "gray"]
    assert renderer.glyph.geometry == "geometry"
    assert check_integrity([renderer]).error == []


def test_geometry_uses_geometry_source_from_xy() -> None:
    source = GeometryDataSource.from_xy([0, 1, 0], [0, 0, 1])
    renderer = figure().geometry(source=source)
    assert renderer.data_source is source
    assert renderer.glyph.geometry == "geometry"
    assert check_integrity([renderer]).error == []


@pytest.mark.parametrize("source_type", [ColumnDataSource, GeometryDataSource])
@pytest.mark.parametrize("visual", [
    "fill_color", "selection_fill_color", "nonselection_fill_color", "hover_fill_color", "muted_fill_color",
    "selection_color", "nonselection_color", "hover_alpha", "muted_color",
])
def test_supplied_source_is_unchanged(source_type, visual) -> None:
    shape = dict(type="Polygon", coordinates=[[[0, 0], [1, 0], [0, 1]]])
    source = (ColumnDataSource(dict(geometry=[shape], color=["red"])) if source_type is ColumnDataSource
              else GeometryDataSource(geometries=[shape], data=dict(color=["red"])))
    data = source.data
    changes = []
    source.on_change("data", lambda attr, old, new: changes.append(new))
    figure().geometry(source=source, fill_color="color", hover_fill_color="color")
    assert source.data is data
    assert changes == []
    with pytest.raises(RuntimeError, match=rf"\b{visual}\b.*source") as exc_info:
        figure().geometry(source=source, **{visual: ["blue"]})
    assert exc_info.value.args[0].count(visual) == 1
    assert source.data is data
    assert set(data) == ({"geometry", "color"} if source_type is ColumnDataSource else {"color"})
    assert changes == []


def test_literal_source_is_constructed_with_all_visual_columns(monkeypatch) -> None:
    initial_data = []
    changes = []
    original_init = GeometryDataSource.__init__

    def initialize(self, *args, **kwargs):
        initial_data.append(kwargs["data"].copy())
        original_init(self, *args, **kwargs)
        self.on_change("data", lambda attr, old, new: changes.append(new))

    monkeypatch.setattr(GeometryDataSource, "__init__", initialize)
    shape = dict(type="Polygon", coordinates=[[[0, 0], [1, 0], [0, 1]]])
    renderer = figure().geometry([shape], fill_color=["red"], hover_fill_color=["blue"])
    assert initial_data == [dict(fill_color=["red"], hover_fill_color=["blue"])]
    assert renderer.data_source.data == initial_data[0]
    assert changes == []


@pytest.mark.parametrize("form", ["mapping", "list", "feature", "features", "json", "record", "interface"])
def test_literal_collection_remains_one_feature(form: str) -> None:
    import json

    from bokeh.geometry import geometry_collection, line_string, point

    collection = geometry_collection([point([1, 1]), line_string([[1, 1], [2, 2]])])
    feature = dict(type="Feature", geometry=collection, properties=dict(name="station"))

    class GeoObject:
        __geo_interface__ = collection

    inputs = dict(mapping=collection, list=[collection], feature=feature,
                  features=dict(type="FeatureCollection", features=[feature]),
                  json=json.dumps(collection), record=[dict(geometry=collection, name="station")], interface=GeoObject())
    source = figure().geometry(inputs[form], fill_color=["red"]).data_source
    assert isinstance(source, GeometryDataSource)
    assert source.geometries == [collection]
    assert source.length == 1
    if form in ("feature", "features", "record"):
        assert source.data["name"] == ["station"]
    # The source's positional ingestion still expands collections by default.
    assert GeometryDataSource(collection).length == 2


def test_literal_visual_columns_preserve_geojson_attributes() -> None:
    feature = dict(type="Feature", geometry=dict(type="Point", coordinates=[1, 2]), properties=dict(
        size=5, size__1=7, hover_fill_color="habitat", hover_fill_color__1="protected",
    ))
    renderer = figure().geometry(feature, size=[10], hover_fill_color=["red"])
    data = renderer.data_source.data
    assert data["size"] == [5]
    assert data["size__1"] == [7]
    assert data["hover_fill_color"] == ["habitat"]
    assert data["hover_fill_color__1"] == ["protected"]
    assert renderer.glyph.size == "size__2"
    assert data[renderer.glyph.size] == [10]
    assert renderer.hover_glyph.fill_color == "hover_fill_color__2"
    assert data[renderer.hover_glyph.fill_color] == ["red"]
    assert feature["properties"]["size"] == 5


def test_literal_visual_reuses_the_same_attribute_array() -> None:
    sizes = [10]
    record = dict(geometries=[dict(type="Point", coordinates=[1, 2])], data=dict(size=sizes))
    renderer = figure().geometry(record, size=sizes)
    assert renderer.glyph.size == "size"
    assert list(renderer.data_source.data) == ["size"]
    assert renderer.data_source.data["size"] == sizes


def test_geometry_family_filter() -> None:
    from bokeh.core.enums import GeometryFamily
    from bokeh.geometry import geometry_collection, line_string, point

    shape = geometry_collection([point([1, 1]), line_string([[1, 1], [2, 2]])])
    renderer = figure().geometry([shape], geometry_types=[GeometryFamily.point, GeometryFamily.polygon])
    assert renderer.glyph.geometry_types == ["point", "polygon"]
    assert renderer.data_source.geometries == [shape]
    renderer.glyph.geometry_types = []
    assert renderer.data_source.length == 1
    with pytest.raises(ValueError):
        renderer.glyph.geometry_types = ["MultiPolygon"]
