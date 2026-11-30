from __future__ import annotations

from bokeh.document import Document
from bokeh.models import (
    CartesianMapping,
    CoordinateMapping,
    CustomJS,
    LogScale,
    Range1d,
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
    scale = LogScale()
    subplot = plot.subplot(x_source=Range1d(1, 100), x_scale=scale, x_target=Range1d(0, 1), y_target=Range1d(0, 1))
    assert subplot.coordinates.x_scale is scale
    renderer = subplot.scatter([2], [3])
    assert isinstance(renderer.coordinates, CoordinateMapping)
    document = Document()
    document.add_root(plot)
    restored = Document.from_json(document.to_json()).roots[0]
    assert isinstance(restored.renderers[-1].coordinates, CoordinateMapping)


def test_guide_accessors_ignore_callback_references() -> None:
    plot, other = figure(), figure()
    axes, grids = list(plot.axes), list(plot.grids)
    plot.js_on_change("width", CustomJS(args=dict(other=other), code=""))
    assert list(plot.axes) == axes
    assert list(plot.grids) == grids
    assert plot.axis is axes[0]
    assert plot.grid is grids[0]
    plot.grids.grid_line_alpha = 0.25
    assert all(grid.grid_line_alpha == 1 for grid in other.grids)
