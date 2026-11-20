from __future__ import annotations

import pytest

from bokeh.core.validation import check_integrity
from bokeh.document import Document
from bokeh.models import (
    CoordinateMapping,
    CustomJS,
    GlyphRenderer,
    Line,
    MultiLine,
    Patch,
    PolarAxis,
    PolarMapping,
    PolarSector,
    PolarSubplot,
    Range1d,
    Rect,
)
from bokeh.plotting import figure, polar_figure


@pytest.mark.parametrize("method, glyph", [("line", Line), ("patch", Patch)])
def test_native_paths_aliases_and_roundtrip(method, glyph) -> None:
    plot = polar_figure(radial_range=(0, 10))
    renderer = getattr(plot, method)(radius=[2, 4, 6], angle=[350, 360, 370], hover_line_color="red")
    assert isinstance(renderer.glyph, glyph)
    assert renderer.data_source.data == dict(x=[2, 4, 6], y=[350, 360, 370])
    assert not plot._check_polar_renderers()
    with pytest.raises(ValueError, match="radius and angle together"):
        getattr(plot, method)(radius=[2])
    document = Document()
    document.add_root(plot)
    restored = Document.from_json(document.to_json()).roots[0]
    assert type(restored.renderers[-1].glyph) is glyph
    assert restored.radial_range is not plot.radial_range
    assert not hasattr(restored.coordinate_system, "radial_range")


@pytest.mark.parametrize("method, kwargs, glyph", [
    ("multi_line", dict(xs=[[2, 4], [3, 5]], ys=[[350, 370], [0, 90]]), MultiLine),
    ("polar_sector", dict(inner_radius=[0, 2], outer_radius=[2, 4], start_angle=[350, 0], end_angle=[370, 90]), PolarSector),
])
def test_polar_sectors_and_trajectories(method, kwargs, glyph) -> None:
    plot = polar_figure(radial_range=(0, 10))
    renderer = getattr(plot, method)(**kwargs)
    assert isinstance(renderer.glyph, glyph)
    assert not plot._check_polar_renderers()
    doc = Document()
    doc.add_root(plot)
    restored = Document.from_json(doc.to_json()).roots[0]
    assert restored.renderers[-1].data_source.data == renderer.data_source.data


def test_sector_requires_polar_context() -> None:
    plot = figure()
    with pytest.raises(ValueError, match="PolarSector requires"):
        plot.add_glyph(PolarSector())
    plot.renderers.append(GlyphRenderer(glyph=PolarSector()))
    assert "PolarSector requires" in plot._check_polar_renderers()[0].extra


def test_polar_subplot_has_real_owned_properties_and_small_api() -> None:
    parent = figure()
    api = parent.polar_subplot(radial_range=(0, 10), x_target=Range1d(0, 1), y_target=Range1d(0, 1))
    context = api.coordinates
    assert isinstance(context, PolarSubplot)
    assert not isinstance(context, CoordinateMapping)
    assert {"radial_range", "angular_range", "coordinate_system", "x_target", "y_target"} <= set(context.properties())
    assert not {"x_source", "y_source", "x_scale", "y_scale", "canvas", "toolbar"} & set(context.properties())
    assert "radial_range" not in context.coordinate_system.properties()
    renderer = api.line(radius=[2, 4], angle=[0, 90])
    api.polar_sector(0, 4, 350, 370)
    assert renderer.coordinates is context
    assert all(axis.coordinates is context for axis in parent.select(PolarAxis))
    assert not hasattr(api, "rect")
    assert not parent._check_polar_renderers()
    document = Document()
    document.add_root(parent)
    restored = Document.from_json(document.to_json()).roots[0]
    assert isinstance(restored.renderers[-1].coordinates, PolarSubplot)
    assert restored.renderers[-1].coordinates.radial_range.end == 10


def test_subplot_range_callbacks_links_and_mapping_identity() -> None:
    first = PolarSubplot(x_target=Range1d(0, 1), y_target=Range1d(0, 1))
    second = PolarSubplot(x_target=Range1d(1, 2), y_target=Range1d(0, 1))
    assert first.coordinate_system is not second.coordinate_system
    changes = []
    first.on_change("radial_range", lambda attr, old, new: changes.append((old, new)))
    previous = first.radial_range
    replacement = Range1d(0, 20)
    first.radial_range = replacement
    assert changes == [(previous, replacement)]
    first.js_on_change("radial_range", CustomJS(code="console.log(cb_obj.radial_range.end)"))
    first.js_link("radial_range", second, "radial_range")
    assert len(first._js_property_callbacks["change:radial_range"]) == 2
    with pytest.raises(RuntimeError, match="readonly"):
        first.coordinate_system = PolarMapping()
    with pytest.raises(RuntimeError, match="readonly"):
        first.set_from_json("coordinate_system", PolarMapping())
    with pytest.raises(RuntimeError, match="readonly"):
        first.apply_theme(dict(coordinate_system=PolarMapping()))
    first.coordinate_system.padding = 12
    assert first.coordinate_system.padding == 12


def test_subplot_validation_and_foreign_parent_guards() -> None:
    parent = figure()
    api = parent.polar_subplot(radial_range=(-1, 10), x_target=Range1d(0, 1), y_target=Range1d(0, 1))
    assert any("nonnegative" in issue.extra for issue in check_integrity([api.coordinates]).error)
    parent.renderers.append(GlyphRenderer(glyph=Rect(), coordinates=api.coordinates))
    assert "not supported" in parent._check_polar_renderers()[0].extra
    polar = polar_figure(radial_range=(0, 10))
    with pytest.raises(ValueError, match="Cartesian parent"):
        polar.add_glyph(Line(), coordinates=api.coordinates)


def test_polar_text_and_labels_roundtrip() -> None:
    from bokeh.models import ColumnDataSource, Label, LabelSet, Text

    source = ColumnDataSource(dict(radius=[2, 4], bearing=[30, 90], name=["A", "B"]))
    plot = polar_figure(radial_range=(0, 10))
    renderer = plot.text(radius="radius", angle="bearing", text="name", text_angle=0.25, source=source)
    assert isinstance(renderer.glyph, Text)
    assert renderer.glyph.x == "radius"
    assert renderer.glyph.y == "bearing"
    assert renderer.glyph.angle == 0.25
    plot.add_layout(Label(x=2, y=30, text="A", x_offset=8))
    plot.add_layout(LabelSet(x="radius", y="bearing", text="name", source=source))
    assert not plot._check_polar_renderers()
    doc = Document()
    doc.add_root(plot)
    restored = Document.from_json(doc.to_json()).roots[0]
    assert len(restored.select(dict(type=Label))) == 1
    assert len(restored.select(dict(type=LabelSet))) == 1
    assert not restored._check_polar_renderers()

    parent = figure()
    subplot = parent.polar_subplot(x_target=Range1d(0, 1), y_target=Range1d(0, 1))
    text = subplot.text([0.5], [90], ["local"])
    assert text.coordinates is subplot.coordinates
    assert not parent._check_polar_renderers()


@pytest.mark.parametrize("label_type", ["Label", "LabelSet"])
def test_polar_labels_reject_mixed_data_and_screen_units(label_type) -> None:
    from bokeh.models import Label, LabelSet

    cls = Label if label_type == "Label" else LabelSet
    plot = polar_figure()
    plot.add_layout(cls(x=1, y=1, x_units="data", y_units="screen"))
    assert "both x_units and y_units" in plot._check_polar_renderers()[0].extra


@pytest.mark.parametrize("dimension", ["x", "y"])
def test_polar_labels_reject_coordinate_positions(dimension) -> None:
    from bokeh.models import Label, Node

    plot = polar_figure()
    label = Label(x=1, y=1)
    setattr(label, dimension, Node(target="frame", symbol="left"))
    plot.add_layout(label)
    assert "numeric radius and angle" in plot._check_polar_renderers()[0].extra
