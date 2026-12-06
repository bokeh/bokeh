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
    PolarGrid,
    PolarMapping,
    PolarPlot,
    RadialAxis,
    Range1d,
)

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


@pytest.mark.parametrize("radial, angular", [
    ((-1, 10), (0, 360)),
    ((10, 0), (0, 360)),
    ((0, 10), (0, 400)),
    ((0, 10), (10, 10)),
])
def test_polar_plot_invalid_ranges(radial: tuple[int, int], angular: tuple[int, int]) -> None:
    plot = PolarPlot(radial_range=Range1d(*radial), angular_range=Range1d(*angular))
    assert any("PolarPlot" in issue.extra for issue in check_integrity(plot.references()).error)
