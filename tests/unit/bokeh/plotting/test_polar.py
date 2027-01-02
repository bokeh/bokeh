#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

import pytest

from bokeh.core.property.vectorization import field
from bokeh.core.validation import check_integrity
from bokeh.document import Document
from bokeh.geometry import point
from bokeh.models import (
    AngularAxis,
    CategoricalTicker,
    CategoricalTickFormatter,
    ColumnDataSource,
    FactorRange,
    GeometryDataSource,
    GlyphRenderer,
    HoverTool,
    PolarAxis,
    PolarGrid,
    PolarPlot,
    PolarScatter,
    RadialAxis,
)
from bokeh.plotting import polar_figure


def test_polar_ranges_and_guides() -> None:
    plot = polar_figure(radial_range=(0, 10))
    assert isinstance(plot, PolarPlot)
    assert plot.radial_range.start == 0
    assert plot.radial_range.end == 10
    assert plot.angular_range.end == 360
    assert not {"x_range", "y_range", "x_scale", "y_scale"} & set(plot.properties())
    assert not {"radial_range", "angular_range"} & set(plot.coordinate_system.properties())
    assert plot.coordinate_system.angle_units == "deg"
    assert plot.coordinate_system.zero_angle == "east"
    assert plot.coordinate_system.direction == "anticlock"
    axes = list(plot.select(PolarAxis))
    grids = list(plot.select(PolarGrid))
    assert {type(axis) for axis in axes} == {RadialAxis, AngularAxis}
    assert {grid.axis for grid in grids} == set(axes)
    assert set(plot.axes) == set(axes)
    assert set(plot.grids) == set(grids)
    assert plot.axis in axes
    assert plot.grid in grids
    plot.grids.grid_line_alpha = 0.25
    assert all(grid.grid_line_alpha == 0.25 for grid in grids)
    assert not plot.below and not plot.left
    assert plot.select_one(HoverTool).tooltips == [("radius", "$radius"), ("theta", "$theta")]
    assert not check_integrity(plot.references()).error


def test_categorical_angular_range() -> None:
    plot = polar_figure(radial_range=(0, 10), angular_range=FactorRange(factors=["N", "E", "S", "W"]))
    renderer = plot.scatter(radius=[2, 4], theta=["N", "S"])
    assert renderer.data_source.data == dict(radius=[2, 4], theta=["N", "S"])
    assert isinstance(plot.angular_axis.ticker, CategoricalTicker)
    assert isinstance(plot.angular_axis.formatter, CategoricalTickFormatter)
    assert not check_integrity(plot.references()).error
    document = Document()
    document.add_root(plot)
    restored = Document.from_json(document.to_json()).roots[0]
    assert isinstance(restored.angular_range, FactorRange)
    assert restored.angular_range.factors == ["N", "E", "S", "W"]


def test_categorical_angular_range_rejects_grouped_factors() -> None:
    plot = polar_figure(angular_range=FactorRange(factors=[("N", "first"), ("S", "second")]))
    assert any("flat" in issue.extra for issue in check_integrity(plot.references()).error)


def test_polar_scatter_and_serialization() -> None:
    plot = polar_figure(radial_range=(0, 10))
    renderer = plot.scatter(radius=[1, 2], theta=[0, 90], angle=0.5)
    assert isinstance(renderer.glyph, PolarScatter)
    assert renderer.glyph.angle == 0.5
    assert renderer.data_source.data == dict(radius=[1, 2], theta=[0, 90])
    axis = plot.select_one(AngularAxis)
    axis.major_label_overrides = {0: "N", 90: "E"}
    plot.coordinate_system.zero_angle = 22.5
    document = Document()
    document.add_root(plot)
    restored = Document.from_json(document.to_json()).roots[0]
    restored_glyph = restored.renderers[-1].glyph
    assert isinstance(restored_glyph, PolarScatter)
    assert (restored_glyph.radius, restored_glyph.theta) == (field("radius"), field("theta"))
    assert isinstance(restored, polar_figure)
    assert restored.radial_range.end == 10
    assert restored.coordinate_system.zero_angle == 22.5
    assert len(list(restored.select(PolarAxis))) == 2
    restored_axis = restored.select_one(AngularAxis)
    assert restored_axis.major_label_overrides == {0: "N", 90: "E"}
    assert not {"radial_range", "angular_range"} & set(restored.coordinate_system.properties())
    restored_glyph = next(r.glyph for r in restored.renderers if isinstance(r, GlyphRenderer))
    assert isinstance(restored_glyph, PolarScatter)
    assert restored_glyph.radius == field("radius")
    assert restored_glyph.theta == field("theta")
    assert not {"x", "y"} & set(restored_glyph.properties())


@pytest.mark.parametrize("coordinates, missing", [
    (dict(radius=[1, 2]), "theta"),
    (dict(theta=[0, 90]), "radius"),
])
def test_polar_scatter_reports_missing_default_coordinate(coordinates, missing) -> None:
    plot = polar_figure()
    plot.scatter(**coordinates)
    issues = check_integrity(plot.references()).error
    assert any(issue.name == "BAD_COLUMN_NAME" and f"{missing}='{missing}'" in issue.extra for issue in issues)


# Issue #16034
@pytest.mark.parametrize("data, missing", [
    (dict(radius=[2]), "theta"),
    (dict(theta=[90]), "radius"),
])
def test_polar_scatter_checks_implicit_geometry_fields(data, missing) -> None:
    source = GeometryDataSource(geometries=[point([1, 2])], data=data)
    renderer = polar_figure().scatter(source=source)
    [error] = check_integrity([renderer]).error
    assert error.name == "BAD_COLUMN_NAME"
    assert f"{missing}='{missing}'" in error.extra


@pytest.mark.parametrize("data, specs", [
    (dict(radius=[2], theta=[90]), {}),
    (dict(radius=[2]), dict(theta=90)),
    ({}, dict(radius="x", theta=field("y"))),
])
def test_polar_scatter_accepts_geometry_coordinates(data, specs) -> None:
    source = GeometryDataSource(geometries=[point([1, 2])], data=data)
    renderer = polar_figure().scatter(source=source, **specs)
    assert check_integrity([renderer]).error == []


def test_polar_scatter_defers_empty_geometry_fields() -> None:
    renderer = polar_figure().scatter(source=GeometryDataSource())
    assert check_integrity([renderer]).error == []


def test_polar_scatter_uses_default_coordinate_fields_from_source() -> None:
    source = ColumnDataSource(data=dict(radius=[1, 2], theta=[0, 90]))
    plot = polar_figure()
    plot.scatter(radius="radius", source=source)
    assert not check_integrity(plot.references()).error


@pytest.mark.parametrize("name", ("segment", "graph", "contour", "add_tile", "subplot"))
def test_polar_api_only_exposes_supported_methods(name) -> None:
    assert not hasattr(polar_figure(), name)


@pytest.mark.parametrize("kwargs", (
    dict(x_range=(0, 10)), dict(y_range=(0, 360)), dict(x_axis_type="log"),
    dict(x_scale=None), dict(x_axis_label="x"), dict(y_minor_ticks=3),
))
def test_polar_rejects_cartesian_options(kwargs) -> None:
    with pytest.raises(AttributeError):
        polar_figure(**kwargs)


@pytest.mark.parametrize("radial, angular", (((-1, 10), (0, 360)), ((10, 0), (0, 360)), ((0, 10), (0, 400)), ((0, 10), (10, 10))))
def test_polar_validates_invalid_ranges(radial, angular) -> None:
    plot = polar_figure(radial_range=radial, angular_range=angular)
    assert any("PolarPlot" in issue.extra for issue in check_integrity(plot.references()).error)


@pytest.mark.parametrize("kwargs", [dict(x=[1], y=[90]), dict(radius=[1], theta=[90], x=[1])])
def test_polar_rejects_cartesian_coordinates(kwargs) -> None:
    with pytest.raises(AttributeError, match="unexpected attribute 'x' to PolarScatter"):
        polar_figure().scatter(**kwargs)


def test_polar_marker_rotation() -> None:
    plot = polar_figure()
    assert plot.scatter([1], [90], angle=0.5).glyph.angle == 0.5


@pytest.mark.parametrize("args, kwargs", [
    ((), dict(radius=[1], theta=[90], marker="^")),
    (([1], [90], 4, 0, "^"), {}),
])
def test_polar_marker_shortcut(args, kwargs) -> None:
    assert polar_figure().scatter(*args, **kwargs).glyph.marker == "triangle"


def test_polar_marker_rotation_array_is_distinct_from_theta() -> None:
    renderer = polar_figure().scatter(radius=[1, 2], theta=[0, 90], angle=[0.25, 0.5])
    assert renderer.data_source.data == dict(radius=[1, 2], theta=[0, 90], angle=[0.25, 0.5])
    assert renderer.glyph.angle == "angle"


def test_dimension_specific_axis_accessors() -> None:
    plot = polar_figure()
    assert isinstance(plot.radial_axis, RadialAxis)
    assert isinstance(plot.angular_axis, AngularAxis)
    assert list(plot.radial_axes) == [plot.radial_axis]
    assert list(plot.angular_axes) == [plot.angular_axis]
    assert plot.radial_grid.axis is plot.radial_axis
    assert plot.angular_grid.axis is plot.angular_axis


def test_polar_hover_tool_configuration() -> None:
    explicit = HoverTool(tooltips=[("custom", "@value")])
    plot = polar_figure(tools=[explicit, "hover"])
    assert explicit.tooltips == [("custom", "@value")]
    generated, = [tool for tool in plot.select(HoverTool) if tool is not explicit]
    assert generated.tooltips == [("radius", "$radius"), ("theta", "$theta")]
    assert polar_figure(tools="hover", tooltips=[("custom", "@value")]).select_one(HoverTool).tooltips == [("custom", "@value")]


@pytest.mark.parametrize("tools", (None, "hover", "explicit"))
def test_polar_configured_tooltips_override_defaults(tools) -> None:
    if tools == "explicit":
        tools = [HoverTool(tooltips=[("original", "@original")])]
    tooltips = [("custom", "@value")]
    plot = polar_figure(tools=tools, tooltips=tooltips)
    assert plot.select_one(HoverTool).tooltips == tooltips


@pytest.mark.parametrize("tools", (None, "", "pan"))
def test_polar_explicit_tools_do_not_add_hover(tools) -> None:
    assert not list(polar_figure(tools=tools).select(HoverTool))


def test_polar_active_tools() -> None:
    plot = polar_figure(tools="pan,wheel_zoom", active_drag="pan", active_scroll="wheel_zoom", active_inspect=None)
    assert plot.toolbar.active_drag is plot.tools[0]
    assert plot.toolbar.active_scroll is plot.tools[1]
    assert plot.toolbar.active_inspect is None
    hover = HoverTool()
    plot = polar_figure(tools=[hover], active_inspect=(hover,))
    assert list(plot.toolbar.active_inspect) == [hover]
    with pytest.raises(ValueError, match="Got unknown '' for 'active_inspect'"):
        polar_figure(active_inspect="")
