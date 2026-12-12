#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

import datetime

import numpy as np
import pytest

from bokeh.core.properties import field, value
from bokeh.document import Document
from bokeh.models import AttachedLabels, ColumnDataSource
from bokeh.plotting import figure, polar_figure


@pytest.mark.parametrize("rows", [(0, 1), range(2), np.array([0, 1])])
def test_row_sequences_are_stored_as_lists(rows) -> None:
    bars = figure().vbar(x=[0, 1, 2], top=[1, 2, 3], width=0.5)
    labels = bars.add_labels("name", rows=rows)
    for attachment in [labels, AttachedLabels(rows=rows)]:
        assert isinstance(attachment.rows, list)
        assert attachment.rows == [0, 1]
        assert all(type(row) is int for row in attachment.rows)
    doc = Document()
    doc.add_root(bars)
    restored, = Document.from_json(doc.to_json()).roots
    assert [attachment.rows for attachment in restored.attachments] == [[0, 1]]


def test_labels_round_trip() -> None:
    plot = figure()
    source = ColumnDataSource(dict(x=[0, 1], top=[2, 5], total=["Two", "Five"]))
    bars = plot.vbar(x="x", top="top", width=0.5, source=source)
    labels = bars.add_labels("total", text_color="navy")
    literal = bars.add_labels(value("Peak"), rows=[1], at="top_right", x_offset=20, normal_offset=12)
    assert bars.attachments == [labels, literal]

    doc = Document()
    doc.add_root(bars)
    restored, = Document.from_json(doc.to_json()).roots
    labels, literal = restored.attachments
    assert isinstance(labels, AttachedLabels)
    assert labels.text == field("total")
    assert isinstance(literal, AttachedLabels)
    assert literal.text == value("Peak")
    assert literal.rows == [1]
    assert literal.at == "top_right"
    assert literal.normal_offset == value(12)


def test_explicit_coordinates_round_trip() -> None:
    segments = figure().segment(x0=[0], y0=[0], x1=[1], y1=[1])
    scalar = segments.add_labels(value("point"), x=2, y=3)
    source = ColumnDataSource(dict(x=[2], y=[3], label=["point"]))
    renderer = figure().scatter(x="x", y="y", source=source)
    backed = renderer.add_labels("label", x=field("x"), y=field("y"))
    doc = Document()
    doc.add_root(segments)
    doc.add_root(renderer)
    restored_segments, restored_points = Document.from_json(doc.to_json()).roots
    scalar, = restored_segments.attachments
    backed, = restored_points.attachments
    assert scalar.x == value(2)
    assert scalar.y == value(3)
    assert backed.x == field("x")
    assert backed.y == field("y")


@pytest.mark.parametrize("coordinates", [{"x": 1}, {"y": 2}])
def test_explicit_coordinates_must_be_supplied_together(coordinates) -> None:
    with pytest.raises(ValueError, match="x and y coordinates must be supplied together"):
        AttachedLabels(**coordinates)


@pytest.mark.parametrize(("coordinate", "expected"), [
    (datetime.datetime(2016, 5, 11), 1462924800000.0),
    (datetime.timedelta(days=3, seconds=54), 259254000.0),
])
def test_explicit_coordinate_specs_accept_datetime_and_timedelta(coordinate, expected) -> None:
    labels = AttachedLabels(x=coordinate, y=coordinate)
    assert labels.x == expected
    assert labels.y == expected


def test_explicit_coordinate_specs_accept_none() -> None:
    labels = AttachedLabels(x=None, y=None)
    assert labels.x is None
    assert labels.y is None


def test_unsupported_host_does_not_attach() -> None:
    spans = figure().hspan(y=[1])
    with pytest.raises(ValueError, match=r"add_labels\(\) does not support HSpan"):
        spans.add_labels("name")
    assert spans.attachments == []


def test_label_anchor_validation_preserves_existing_attachments() -> None:
    points = figure().scatter([0], [1])
    labels = points.add_labels("name", at="center_center")
    with pytest.raises(ValueError, match=r"add_labels\(\) does not support at='top_right' for Scatter"):
        points.add_labels("name", at="top_right")
    assert points.attachments == [labels]


def test_polar_scatter_labels() -> None:
    points = polar_figure().scatter(radius=[1], theta=[90])
    labels = points.add_labels(value("point"), at="center")
    assert points.attachments == [labels]
    with pytest.raises(ValueError, match=r"add_labels\(\) does not support at='top_right' for PolarScatter"):
        points.add_labels("name", at="top_right")


def test_fractional_path_labels_and_graph_helper() -> None:
    from bokeh.models import Bezier, GlyphRenderer, GraphRenderer, Patches

    renderer = GlyphRenderer(glyph=Bezier())
    labels = renderer.add_labels("weight", at=0.25)
    assert labels.at == 0.25
    graph = GraphRenderer()
    labels = graph.add_edge_labels("weight", at=0.75, normal_offset="gap")
    assert graph.edge_renderer.attachments == [labels]
    assert labels.at == 0.75
    assert labels.normal_offset == "gap"
    graph.edge_renderer.glyph = Patches()
    with pytest.raises(ValueError, match="requires MultiLine"):
        graph.add_edge_labels("weight")
    for at in [-0.1, 1.1, float("nan")]:
        with pytest.raises(ValueError):
            renderer.add_labels("weight", at=at)
    with pytest.raises(ValueError):
        figure().scatter([0], [1]).add_labels("weight", at=0.5)


def test_graph_node_labels_use_node_renderer() -> None:
    from bokeh.models import GraphRenderer

    graph = GraphRenderer()
    labels = graph.add_node_labels("name", rows=[0], y_offset=18, text_color="navy")
    assert graph.node_renderer.attachments == [labels]
    assert graph.edge_renderer.attachments == []
    assert labels.text == "name"
    assert labels.rows == [0]
    assert labels.at == "auto"
    assert labels.y_offset == 18


@pytest.mark.parametrize("at", ["auto", "start", "middle", "end", 0, 0.25, 1])
def test_arc_label_placement(at) -> None:
    arcs = figure().arc(x=[0], y=[0], radius=1, start_angle=0, end_angle=1)
    labels = arcs.add_labels(value("angle"), at=at, orientation="path", normal_offset=8)
    assert arcs.attachments == [labels]
    assert labels.at == at
    assert labels.orientation == "path"
    assert labels.normal_offset == 8


@pytest.mark.parametrize("glyph", ["wedge", "annular_wedge"])
@pytest.mark.parametrize("at", ["start", "middle", "end", 0, 0.25, 1])
def test_wedge_boundary_label_placement(glyph, at) -> None:
    plot = figure()
    attrs = dict(x=[0], y=[0], start_angle=0, end_angle=1)
    renderer = (plot.wedge(radius=1, **attrs) if glyph == "wedge" else
                plot.annular_wedge(inner_radius=0.5, outer_radius=1, **attrs))
    labels = renderer.add_labels(value("angle"), at=at, orientation="path", normal_offset=8)
    assert renderer.attachments == [labels]
    assert labels.at == at


def test_source_backed_placement_round_trip() -> None:
    plot = figure()
    segments = plot.segment(x0=[0], y0=[0], x1=[1], y1=[1])
    labels = segments.add_labels(value("edge"), at=field("fraction"), orientation=field("direction"))
    assert labels.at == field("fraction")
    assert labels.orientation == field("direction")

    doc = Document()
    doc.add_root(segments)
    restored, = Document.from_json(doc.to_json()).roots
    restored_labels, = restored.attachments
    assert restored_labels.at == field("fraction")
    assert restored_labels.orientation == field("direction")


def test_source_backed_placement_rejects_unsupported_host() -> None:
    points = figure().scatter([0], [0])
    with pytest.raises(ValueError, match="does not support at="):
        points.add_labels(value("point"), at=field("fraction"))
    assert points.attachments == []


@pytest.mark.parametrize("options", [{"at": "fraction"}, {"orientation": "direction"}])
def test_source_backed_placement_requires_explicit_field(options) -> None:
    segments = figure().segment(x0=[0], y0=[0], x1=[1], y1=[1])
    with pytest.raises(ValueError):
        segments.add_labels(value("edge"), **options)


def test_signed_data_unit_offsets_round_trip() -> None:
    segments = figure().segment(x0=[0], y0=[0], x1=[1], y1=[1])
    labels = segments.add_labels(value("edge"), x_offset=-2, x_offset_units="data",
                                 y_offset={"value": -3, "units": "data"}, normal_offset=-4,
                                 normal_offset_units="data")
    assert labels.x_offset == -2
    assert labels.x_offset_units == "data"
    assert labels.y_offset == value(-3)
    assert labels.y_offset_units == "data"
    assert labels.normal_offset == -4
    assert labels.normal_offset_units == "data"

    doc = Document()
    doc.add_root(segments)
    restored, = Document.from_json(doc.to_json()).roots
    restored_labels, = restored.attachments
    assert restored_labels.x_offset == value(-2, units="data")
    assert restored_labels.y_offset == value(-3, units="data")
    assert restored_labels.normal_offset == value(-4, units="data")
