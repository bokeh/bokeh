#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import runpy
from inspect import signature
from pathlib import Path

import numpy as np
import pytest

from bokeh.core.properties import expr, field, value
from bokeh.core.validation import check_integrity
from bokeh.models import (
    ColumnDataSource,
    CustomJSExpr,
    CustomJSTransform,
    Geometry,
    GeometryDataSource,
    GraphDataSource,
)
from bokeh.plotting import figure

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


def test_geometry_default_signature_and_docstring() -> None:
    method = figure().geometry
    assert signature(method).parameters["geometry"].default == "geometry"
    assert "(default: 'geometry')" in method.__doc__


def test_empty_geometry_has_a_writable_default_field() -> None:
    renderer = figure().geometry()
    source = renderer.data_source
    assert isinstance(source, ColumnDataSource)
    assert source.data == {"geometry": []}
    assert check_integrity([renderer]).error == []
    source.stream(dict(geometry=[dict(type="Point", coordinates=[1, 2])]))
    assert source.data["geometry"][0]["coordinates"] == [1, 2]


def test_geometry_validates_fields_after_deferred_input() -> None:
    source = GeometryDataSource()
    renderer = figure().geometry("geometries", source=source)
    assert check_integrity([renderer]).error == []
    point = dict(type="Point", coordinates=[1, 2])
    source.replace([point])
    error, = check_integrity([renderer]).error
    assert error.name == "BAD_COLUMN_NAME"
    assert "geometry='geometries' [closest match: 'geometry']" in error.extra
    assert source.data == {}
    source.add([point], "geometries")
    assert check_integrity([renderer]).error == []


def test_geometry_validates_virtual_fields_and_specs() -> None:
    point = dict(type="Point", coordinates=[1, 2])
    source = GeometryDataSource(geometries=[point], data={"shape": [point], "^": ["square"]})
    plot = figure()
    for spec in ("geometry", field("shape"), value(point), expr(CustomJSExpr(code="return this.geometries"))):
        renderer = plot.geometry(spec, source=source, marker="^")
        assert renderer.glyph.marker == "triangle"
        assert check_integrity([renderer]).error == []
    assert plot.geometry(source=source, marker=field("^")).glyph.marker == field("^")
    for name in ("x", "y", "z", "xs", "ys", "zs"):
        assert check_integrity([plot.geometry(source=source, size=name)]).error == []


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


def test_geographic_object_supplied_as_source() -> None:
    class GeoObject:
        __geo_interface__ = dict(type="FeatureCollection", features=[dict(
            type="Feature", geometry=dict(type="Point", coordinates=[1, 2]), properties=dict(name="A"),
        )])
        crs = "EPSG:4326"

    geographic = GeoObject()
    renderer = figure().geometry(source=geographic, fill_color="red")
    source = renderer.data_source
    assert isinstance(source, GeometryDataSource)
    assert source.crs == "EPSG:4326"
    assert source.geometries == [dict(type="Point", coordinates=[1, 2])]
    assert source.data["name"] == ["A"]
    assert check_integrity([renderer]).error == []


def test_geopandas_frame_supplied_as_source() -> None:
    geopandas = pytest.importorskip("geopandas")
    shapely = pytest.importorskip("shapely.geometry")

    frame = geopandas.GeoDataFrame({"name": ["A", "B"]}, geometry=[shapely.Point(1, 2), shapely.Point(3, 4)], crs="EPSG:4326")
    renderer = figure().geometry(source=frame)
    source = renderer.data_source
    assert isinstance(source, GeometryDataSource)
    assert source.crs == "EPSG:4326"
    assert source.data["name"] == ["A", "B"]
    assert source.geometries == [dict(type="Point", coordinates=(1.0, 2.0)), dict(type="Point", coordinates=(3.0, 4.0))]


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
    [renderer, _labels] = plot.renderers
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


def test_cartopy_polygon_geometries_group_legend_by_color() -> None:
    crs = pytest.importorskip("cartopy.crs")
    feature = pytest.importorskip("cartopy.feature")
    shapely = pytest.importorskip("shapely.geometry")
    from bokeh.models import MultiLine
    from bokeh.plotting._geo_feature import add_polygon_geometries

    projection = crs.PlateCarree()
    polygons = [shapely.box(x, 0, x + 1, 1) for x in range(3)]
    features = feature.ShapelyFeature(polygons, projection)
    plot = figure()
    add_polygon_geometries(plot, projection, features, color=["red", "blue", "red"],
                           legend_group="fill_color", draw_polygon_border=True)

    fill, border = plot.renderers
    assert [item.label for item in plot.legend.items] == [value("blue"), value("red")]
    assert [item.index for item in plot.legend.items] == [1, 0]
    assert all(item.renderers == [fill] for item in plot.legend.items)
    assert isinstance(border.glyph, MultiLine)


@pytest.mark.parametrize("name", ["geometry", "missing"])
def test_geometry_legend_group_rejects_non_attributes(name: str) -> None:
    plot = figure()
    source = GeometryDataSource.from_xy([0, 1, 0], [0, 0, 1])
    with pytest.raises(ValueError, match="Column to be grouped does not exist"):
        plot.geometry(source=source, legend_group=name)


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


def test_literal_geometry_treats_source_none_as_implicit() -> None:
    shape = dict(type="Point", coordinates=[1, 2])
    renderer = figure().geometry([shape], source=None, fill_color=["red"])
    source = renderer.data_source
    assert isinstance(source, GeometryDataSource)
    assert source.geometries == [shape]
    assert list(source.data["fill_color"]) == ["red"]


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
    with pytest.raises(RuntimeError, match="source") as exc_info:
        figure().geometry(source=source, **{visual: ["blue"]})
    if visual in ("selection_color", "nonselection_color", "hover_alpha", "muted_color"):
        prefix, trait = visual.split("_", 1)
        for feature in ("line", "fill", "hatch"):
            assert f"{prefix}_{feature}_{trait}" in exc_info.value.args[0]
    else:
        assert exc_info.value.args[0].count(visual) == 1
    assert source.data is data
    assert set(data) == ({"geometry", "color"} if source_type is ColumnDataSource else {"color"})
    assert changes == []


@pytest.mark.parametrize("form", ["mapping", "list", "feature", "features", "record", "interface"])
def test_literal_collection_members_remain_individually_selectable(form: str) -> None:
    from bokeh.geometry import geometry_collection, line_string, point

    collection = geometry_collection([point([1, 1]), line_string([[1, 1], [2, 2]])])
    feature = dict(type="Feature", geometry=collection, properties=dict(name="station"))

    class GeoObject:
        __geo_interface__ = collection

    inputs = dict(mapping=collection, list=[collection], feature=feature,
                  features=dict(type="FeatureCollection", features=[feature]),
                  record=[dict(geometry=collection, name="station")], interface=GeoObject())
    source = figure().geometry(inputs[form], fill_color=["red", "blue"]).data_source
    assert isinstance(source, GeometryDataSource)
    assert source.geometries == collection["geometries"]
    assert source.length == 2
    assert list(source.data["fill_color"]) == ["red", "blue"]
    if form in ("feature", "features", "record"):
        assert source.data["name"] == ["station", "station"]
    assert GeometryDataSource(collection).geometries == source.geometries


def test_json_text_belongs_to_geometry_source() -> None:
    import json

    shape = dict(type="Point", coordinates=[1, 2])
    text = json.dumps(shape)
    with pytest.raises(ValueError, match="pass JSON geometry text to GeometryDataSource"):
        figure().geometry(text)
    assert GeometryDataSource(text).geometries == [shape]


def test_literal_collection_selection_rows_survive_stream_and_replace() -> None:
    from bokeh.geometry import geometry_collection, point

    collection = geometry_collection([point([1, 2]), point([3, 4])])
    source = figure().geometry([collection]).data_source
    assert isinstance(source, GeometryDataSource)
    assert source.length == 2
    source.stream([collection])
    assert source.length == 4
    source.replace([collection])
    assert source.length == 2
    assert source.geometries == collection["geometries"]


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


def test_literal_visual_inherits_resolved_field_unless_overridden() -> None:
    feature = dict(type="Feature", geometry=dict(type="Point", coordinates=[1, 2]), properties=dict(fill_color="orange"))
    renderer = figure().geometry(feature, fill_color=["red"], selection_fill_color=["green"], hover_alpha=0.6)
    source = renderer.data_source
    assert source.data == dict(fill_color=["orange"], fill_color__1=["red"], selection_fill_color=["green"])
    source.data = dict(source.data, fill_color__1=["blue"])
    for glyph in (renderer.glyph, renderer.nonselection_glyph, renderer.hover_glyph, renderer.muted_glyph):
        assert source.data[glyph.fill_color] == ["blue"]
    assert source.data[renderer.selection_glyph.fill_color] == ["green"]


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
    assert renderer.data_source.geometries == shape["geometries"]
    renderer.glyph.geometry_types = []
    assert renderer.data_source.length == 2
    with pytest.raises(ValueError):
        renderer.glyph.geometry_types = ["MultiPolygon"]
