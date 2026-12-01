from __future__ import annotations

import pytest

from bokeh.core.validation import check_integrity
from bokeh.document import Document
from bokeh.models import (
    CartesianMapping,
    CoordinateMapping,
    CustomJS,
    GlyphRenderer,
    LogScale,
    PolarGrid,
    PolarMapping,
    PolarPlot,
    RadialAxis,
    Range1d,
    Rect,
    XYPlot,
)
from bokeh.plotting import figure


def test_cartesian_plot_owns_sources() -> None:
    mapping = CartesianMapping()
    x_range = Range1d(1, 100)
    scale = LogScale()
    plot = figure(coordinate_system=mapping, x_range=x_range, x_scale=scale, x_axis_type="log")
    assert plot.x_range is x_range
    assert isinstance(plot.x_scale, LogScale)
    assert not {"x_range", "x_scale"} & set(mapping.properties())
    plot.segment([1], [2], [3], [4])


def test_legacy_subplot_options_and_serialization() -> None:
    plot = figure()
    x_source, y_source = Range1d(1, 100), Range1d(1, 10)
    x_scale, y_scale = LogScale(), LogScale()
    subplot = plot.subplot(x_source=x_source, y_source=y_source, x_scale=x_scale, y_scale=y_scale,
                           x_target=Range1d(0, 1), y_target=Range1d(0, 1))
    assert subplot.coordinates.x_source is x_source
    assert subplot.coordinates.y_source is y_source
    assert subplot.coordinates.x_scale is x_scale
    assert subplot.coordinates.y_scale is y_scale
    renderer = subplot.scatter([2], [3])
    assert isinstance(renderer.coordinates, CoordinateMapping)
    document = Document()
    document.add_root(plot)
    restored = Document.from_json(document.to_json()).roots[0]
    assert isinstance(restored.renderers[-1].coordinates, CoordinateMapping)


def test_polar_range_errors_use_normal_validation() -> None:
    plot = PolarPlot(radial_range=Range1d(-1, 10))
    assert any("nonnegative" in issue.extra for issue in check_integrity(plot.references()).error)


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -float("inf")])
def test_polar_zero_direction_requires_finite_angles(value) -> None:
    mapping = PolarMapping(zero_direction=value)
    assert any("zero_direction must be finite" in issue.extra for issue in check_integrity([mapping]).error)


@pytest.mark.parametrize("kind", ["glyph", "guide"])
def test_renderer_coordinates_require_cartesian_parent(kind) -> None:
    plot = PolarPlot(radial_range=Range1d(0, 10))
    coordinates = CoordinateMapping(x_target=Range1d(0, 1), y_target=Range1d(0, 1))
    if kind == "glyph":
        renderer = GlyphRenderer(glyph=Rect(), coordinates=coordinates)
        plot.renderers.append(renderer)
        with pytest.raises(ValueError, match="require a Cartesian parent"):
            plot.add_glyph(Rect(), coordinates=coordinates)
    else:
        plot.add_layout(RadialAxis(coordinates=coordinates))
    assert "require a Cartesian parent" in plot._check_coordinate_renderers()[0].extra


@pytest.mark.parametrize("factory", [XYPlot, figure])
def test_cartesian_root_rejects_polar_mapping(factory) -> None:
    with pytest.raises(ValueError, match="coordinate_system"):
        factory(coordinate_system=PolarMapping())


@pytest.mark.parametrize("factory", [PolarPlot])
def test_polar_root_rejects_cartesian_mapping(factory) -> None:
    with pytest.raises(ValueError, match="coordinate_system"):
        factory(coordinate_system=CartesianMapping())


@pytest.mark.parametrize("factory", [figure, PolarPlot])
def test_guide_accessors_ignore_callback_references(factory) -> None:
    plot, other = factory(), factory()
    if factory is PolarPlot:
        for item in (plot, other):
            axis = RadialAxis()
            item.renderers.extend([PolarGrid(axis=axis), axis])
    axes, grids = list(plot.axes), list(plot.grids)
    plot.js_on_change("width", CustomJS(args=dict(other=other), code=""))
    assert list(plot.axes) == axes
    assert list(plot.grids) == grids
    assert plot.axis is axes[0]
    assert plot.grid is grids[0]
    plot.grids.grid_line_alpha = 0.25
    assert all(grid.grid_line_alpha == 1 for grid in other.grids)
