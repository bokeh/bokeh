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
import pytest

from bokeh.core.validation import check_integrity
from bokeh.document import Document
from bokeh.models import (
    AngularAxis,
    ColumnDataSource,
    CoordinateMapping,
    GlyphRenderer,
    GraphRenderer,
    Label,
    Node,
    PlotMapping,
    PolarGrid,
    PolarMapping,
    PolarMarker,
    PolarMultiLine,
    PolarPlot,
    PolarScatter,
    RadialAxis,
    Range1d,
    Scatter,
)
from bokeh.plotting import figure

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_polar_plot_ranges_and_mapping() -> None:
    plot = PolarPlot(radial_range=Range1d(0, 10))
    assert plot.radial_range.end == 10
    assert plot.angular_range.end == 360
    assert isinstance(plot.coordinate_system, PolarMapping)
    assert not {"x_range", "y_range", "x_scale", "y_scale"} & set(plot.properties())
    assert not {"radial_range", "angular_range"} & set(plot.coordinate_system.properties())
    assert not check_integrity(plot.references()).error


def test_mapping_compatibility_helpers() -> None:
    polar = PolarMapping()
    cartesian = figure().coordinate_system
    assert not polar.is_separable
    assert cartesian.is_separable
    assert CoordinateMapping().get_mapping(polar) is polar


def test_glyph_coordinate_policy() -> None:
    polar = PolarMapping()
    cartesian = figure().coordinate_system
    assert PolarScatter().coordinate_error(polar) is None
    assert PolarScatter().coordinate_error(cartesian) == "PolarScatter requires PolarMapping"
    assert Scatter().coordinate_error(polar) == "Scatter is not supported by PolarMapping"

    class CustomPolarMarker(PolarMarker):
        pass

    assert CustomPolarMarker().coordinate_error(polar) is None
    assert CustomPolarMarker().coordinate_error(cartesian) == "CustomPolarMarker requires PolarMapping"


def test_data_renderer_coordinate_policy() -> None:
    assert GraphRenderer().coordinate_error(PolarMapping()) == "GraphRenderer is not supported by PolarMapping"


@pytest.mark.parametrize("plot_type, glyph_type, problem", (
    (PolarPlot, Scatter, "Scatter is not supported by PolarMapping"),
    (figure, PolarScatter, "PolarScatter requires PolarMapping"),
    (figure, PolarMultiLine, "PolarMultiLine requires PolarMapping"),
))
def test_add_glyph_rejects_incompatible_mapping(plot_type, glyph_type, problem) -> None:
    plot = plot_type()
    source = ColumnDataSource(data=dict(x=[1], y=[2], radius=[1], theta=[90]))
    before = list(plot.renderers)
    with pytest.raises(ValueError, match=problem):
        plot.add_glyph(source, glyph_type())
    assert list(plot.renderers) == before


def test_polar_plot_rejects_cartesian_scatter_coordinate_bridge() -> None:
    plot = PolarPlot()
    source = ColumnDataSource(data=dict(radius=[1], theta=[90]))
    with pytest.raises(ValueError, match="Scatter is not supported by PolarMapping"):
        plot.add_glyph(source, Scatter(x="radius", y="theta"))


@pytest.mark.parametrize("plot_type, glyph_type", [(PolarPlot, PolarScatter), (figure, Scatter)])
def test_add_glyph_accepts_matching_mapping(plot_type, glyph_type) -> None:
    plot = plot_type()
    source = ColumnDataSource(data=dict(x=[1], y=[2], radius=[1], theta=[90]))
    renderer = plot.add_glyph(source, glyph_type())
    assert renderer in plot.renderers
    assert not check_integrity([plot]).error


def test_add_glyph_checks_explicit_state_glyph() -> None:
    plot = PolarPlot()
    source = ColumnDataSource(data=dict(x=[1], y=[2], radius=[1], theta=[90]))
    with pytest.raises(ValueError, match="hover_glyph: Scatter is not supported by PolarMapping"):
        plot.add_glyph(source, PolarScatter(), hover_glyph=Scatter())
    assert not plot.renderers


def test_custom_glyph_coordinate_policy_is_used() -> None:
    class CustomScatter(Scatter):
        def coordinate_error(self, mapping: PlotMapping) -> str | None:
            return None

    plot = PolarPlot()
    source = ColumnDataSource(data=dict(x=[1], y=[2]))
    renderer = plot.add_glyph(source, CustomScatter())
    assert renderer in plot.renderers
    assert not check_integrity([plot]).error


@pytest.mark.parametrize("state", ["selection_glyph", "nonselection_glyph", "hover_glyph", "muted_glyph"])
def test_polar_plot_validates_explicit_state_glyphs(state: str) -> None:
    source = ColumnDataSource(data=dict(x=[1], y=[2], radius=[1], theta=[90]))
    renderer = GlyphRenderer(data_source=source, glyph=PolarScatter(), **{state: Scatter()})
    plot = PolarPlot(renderers=[renderer])
    issues = check_integrity([plot]).error
    assert len(issues) == 1
    assert state in issues[0].extra
    assert "Scatter is not supported by PolarMapping" in issues[0].extra


def test_plot_revalidates_changed_glyphs() -> None:
    source = ColumnDataSource(data=dict(x=[1], y=[2], radius=[1], theta=[90]))
    renderer = GlyphRenderer(data_source=source, glyph=PolarScatter())
    polar = PolarPlot(renderers=[renderer])
    assert not check_integrity([polar]).error
    renderer.hover_glyph = Scatter()
    assert "hover_glyph" in check_integrity([polar]).error[0].extra
    renderer.hover_glyph = None
    renderer.glyph = Scatter()
    assert "glyph: Scatter is not supported by PolarMapping" in check_integrity([polar]).error[0].extra

    cartesian = figure()
    cartesian.renderers.append(GlyphRenderer(data_source=source, glyph=PolarScatter()))
    assert "PolarScatter requires PolarMapping" in check_integrity([cartesian]).error[0].extra


def test_polar_plot_rejects_non_glyph_data_renderer() -> None:
    plot = PolarPlot(renderers=[GraphRenderer()])
    assert "GraphRenderer is not supported by PolarMapping" in check_integrity([plot]).error[0].extra


def test_polar_plot_guides_and_serialization() -> None:
    radial = RadialAxis()
    angular = AngularAxis(major_label_overrides={0: "N"})
    plot = PolarPlot(renderers=[PolarGrid(axis=radial), radial, PolarGrid(axis=angular), angular])
    assert plot.radial_axis is radial
    assert plot.angular_axis is angular
    assert plot.radial_grid.axis is radial
    assert plot.angular_grid.axis is angular
    assert list(plot.axes) == [radial, angular]
    assert len(plot.grids) == 2
    document = Document()
    document.add_root(plot)
    restored = Document.from_json(document.to_json()).roots[0]
    assert isinstance(restored, PolarPlot)
    assert restored.angular_axis.major_label_overrides == {0: "N"}
    assert len(restored.grids) == 2


def test_polar_mapping_is_fixed_after_initialization() -> None:
    mapping = PolarMapping()
    plot = PolarPlot(coordinate_system=mapping)
    with pytest.raises(RuntimeError, match="can only be set during initialization"):
        plot.set_from_json("coordinate_system", PolarMapping())
    with pytest.raises(RuntimeError, match=r"Cannot theme PolarPlot\.coordinate_system"):
        plot.apply_theme({"coordinate_system": PolarMapping()})
    assert plot.coordinate_system is mapping


def test_polar_grid_styles_are_independent() -> None:
    radial = PolarGrid(axis=RadialAxis())
    angular = PolarGrid(axis=AngularAxis())
    plot = PolarPlot(renderers=[radial, angular])
    plot.radial_grid.grid_line_color = "navy"
    plot.radial_grid.grid_line_dash = "dashed"
    plot.angular_grid.grid_line_color = "gray"
    plot.angular_grid.grid_line_alpha = 0.3
    assert radial.grid_line_color == "navy"
    assert radial.grid_line_dash == [6]
    assert radial.grid_line_alpha == 1
    assert angular.grid_line_color == "gray"
    assert angular.grid_line_dash == []
    assert angular.grid_line_alpha == 0.3


def test_polar_grid_collections_support_multiple_and_missing_grids() -> None:
    first = PolarGrid(axis=RadialAxis())
    second = PolarGrid(axis=first.axis)
    plot = PolarPlot(renderers=[first, second])
    assert plot.radial_grids == [first, second]
    assert plot.radial_grid is first
    third = PolarGrid(axis=first.axis)
    plot.add_layout(third)
    assert plot.radial_grids == [first, second, third]
    plot.radial_grids.grid_line_color = "navy"
    assert first.grid_line_color == second.grid_line_color == third.grid_line_color == "navy"
    assert plot.angular_grids == []
    with pytest.raises(LookupError, match="angular_grids"):
        plot.angular_grid
    plot.renderers = []
    plot.center = []
    assert plot.radial_grids == []
    with pytest.raises(LookupError, match="radial_grids"):
        plot.radial_grid


def test_radian_mapping_requires_explicit_angular_limits() -> None:
    plot = PolarPlot(coordinate_system=PolarMapping(angle_units="rad"))
    assert "Set angular_range explicitly" in check_integrity([plot]).error[0].extra


@pytest.mark.parametrize("radial, angular", (
    ((-1, 10), (0, 360)),
    ((10, 0), (0, 360)),
    ((0, 10), (0, 400)),
    ((0, 10), (10, 10)),
))
def test_polar_plot_invalid_ranges(radial: tuple[int, int], angular: tuple[int, int]) -> None:
    plot = PolarPlot(radial_range=Range1d(*radial), angular_range=Range1d(*angular))
    assert any("PolarPlot" in issue.extra for issue in check_integrity(plot.references()).error)


class Test_PolarPlot_coordinate_labels:
    def test_reject_mixed_data_and_screen_units(self) -> None:
        plot = PolarPlot()
        plot.add_layout(Label(x=1, y=1, x_units="data", y_units="screen"))
        assert "both x_units and y_units" in plot._check_coordinate_labels()[0].extra

    @pytest.mark.parametrize("dimension", ("x", "y"))
    def test_reject_coordinate_positions(self, dimension) -> None:
        plot = PolarPlot()
        label = Label(x=1, y=1)
        setattr(label, dimension, Node(target="frame", symbol="left"))
        plot.add_layout(label)
        assert "numeric radius and angle" in plot._check_coordinate_labels()[0].extra

    def test_unset_label_position(self) -> None:
        plot = PolarPlot()
        plot.add_layout(Label(text="new"))
        assert plot._check_coordinate_labels() == []

    def test_accept_data_unit_labels(self) -> None:
        plot = PolarPlot()
        plot.add_layout(Label(x=2, y=30))
        assert plot._check_coordinate_labels() == []
