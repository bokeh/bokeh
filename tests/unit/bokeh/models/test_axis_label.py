#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

import numpy as np
import pytest

from bokeh.core.properties import field
from bokeh.core.validation import check_integrity
from bokeh.document import Document
from bokeh.models import (
    ColumnDataSource,
    CrosshairAxisLabel,
    CrosshairTool,
    GlyphAxisLabel,
    ScatterMarking,
)
from bokeh.plotting import figure


def test_renderer_axis_labels_round_trip() -> None:
    plot = figure()
    source = ColumnDataSource(dict(xs=[[0, 1], [1, 2]], ys=[[0, 1], [1, 2]], series=["A", "B"], fractions=[[0.25], [0.75]]))
    paths = plot.multi_line(xs="xs", ys="ys", source=source)
    end = paths.add_axis_labels(at="end", axis=plot.yaxis, template="@series: $value{0.0}", rows=[1])
    fractions = paths.add_axis_labels(at=field("fractions"), side="right", avoid_overlap=True,
                                      color=field("color"))
    assert paths.attachments == [end, fractions]
    assert end.rows == [1]
    assert fractions.at == field("fractions")
    assert fractions.avoid_overlap
    assert fractions.color == field("color")

    document = Document()
    document.add_root(plot)
    restored, = Document.from_json(document.to_json()).roots
    labels = restored.renderers[0].attachments
    assert [type(label) for label in labels] == [GlyphAxisLabel, GlyphAxisLabel]
    assert labels[0].axis is restored.yaxis
    assert labels[1].at == field("fractions")
    assert labels[1].color == field("color")


def test_renderer_fractional_placements_and_early_validation() -> None:
    paths = figure().multi_line(xs=[[0, 1]], ys=[[0, 1]])
    assert paths.add_axis_labels(at=[0.25, 0.75]).at == [0.25, 0.75]
    assert paths.add_axis_labels(at=(0.25, 0.75)).at == [0.25, 0.75]
    assert paths.add_axis_labels(at=np.array([0.5])).at == [0.5]
    assert paths.add_axis_labels(at=0.5).at == 0.5
    direct = GlyphAxisLabel(at=0.5)
    assert direct.at == 0.5
    direct.at = 0.75
    assert direct.at == 0.75
    prior = list(paths.attachments)
    with pytest.raises(ValueError, match="mutually exclusive"):
        paths.add_axis_labels(axis=figure().yaxis, side="right")
    with pytest.raises(ValueError):
        paths.add_axis_labels(at=[1.1])
    with pytest.raises(ValueError, match="one-dimensional"):
        paths.add_axis_labels(at=np.array([[0.5]]))
    assert paths.attachments == prior
    points = figure().scatter([0], [0])
    with pytest.raises(ValueError, match="does not support at"):
        points.add_axis_labels(at="end")
    with pytest.raises(ValueError, match="does not support at"):
        points.add_axis_labels(at=[0.5])
    assert points.attachments == []


@pytest.mark.parametrize("kind", ["wedge", "annular_wedge"])
def test_wedge_axis_labels_accept_fractional_placements(kind: str) -> None:
    plot = figure()
    common = dict(x=[0], y=[0], start_angle=0, end_angle=1)
    renderer = (plot.wedge(**common, radius=1) if kind == "wedge" else
                plot.annular_wedge(**common, inner_radius=0.5, outer_radius=1))

    assert renderer.add_axis_labels(at="middle").at == "middle"
    assert renderer.add_axis_labels(at=0.5).at == 0.5
    assert renderer.add_axis_labels(at=[0.25, 0.75]).at == [0.25, 0.75]
    assert renderer.add_axis_labels(at=field("fractions")).at == field("fractions")


def test_crosshair_axis_labels_validate_before_attach() -> None:
    plot = figure()
    tool = CrosshairTool()
    readout = tool.add_axis_labels(axis=plot.xaxis, template="$value{%F}", formatters={"$value": "datetime"})
    assert tool.axis_labels == [readout]
    assert isinstance(readout, CrosshairAxisLabel)
    assert readout.formatters == {"$value": "datetime"}
    for options in [dict(at="end"), dict(rows=[0]), dict(color=field("color")),
                    dict(template="@name"), dict(template="@{field name}")]:
        with pytest.raises(ValueError):
            tool.add_axis_labels(**options)
    assert tool.axis_labels == [readout]
    assert tool.add_axis_labels(template=r"\@literal \$value").template == r"\@literal \$value"

    plot.add_tools(tool)
    document = Document()
    document.add_root(plot)
    restored, = Document.from_json(document.to_json()).roots
    restored_tool = next(item for item in restored.tools if isinstance(item, CrosshairTool))
    assert isinstance(restored_tool.axis_labels[0], CrosshairAxisLabel)
    assert restored_tool.axis_labels[0].axis is restored.xaxis


def test_single_line_midpoint_accepts_marking_attached_label_and_axis_label() -> None:
    plot = figure(x_range=(0, 2), y_range=(0, 4))
    source = ColumnDataSource(dict(x=[0, 1, 2], y=[0, 2, 0], name=["A", "B", "C"]))
    line = plot.line(x="x", y="y", source=source)
    line.add_path_marking(ScatterMarking(marker="circle"), at=0.5)
    line.add_labels("name", at=0.5)
    label = line.add_axis_labels(at=0.5, axis=plot.yaxis, template="@name: $value{0.0}", rows=[1])
    assert label.at == 0.5
    assert len(line.attachments) == 2
    assert line.add_axis_labels(side="right").at == "end"
    with pytest.raises(ValueError, match="fixed path placement"):
        line.add_axis_labels(at=field("fractions"))


def test_later_axis_label_changes_are_validated() -> None:
    plot = figure()
    label = GlyphAxisLabel(axis=plot.yaxis)
    label.side = "right"
    assert any(issue.name == "INVALID_PROPERTY_VALUE" for issue in check_integrity([label]).error)

    readout = CrosshairAxisLabel()
    readout.axis = plot.yaxis
    readout.side = "right"
    assert any(issue.name == "INVALID_PROPERTY_VALUE" for issue in check_integrity([readout]).error)
    readout.side = None
    readout.template = "@name"
    assert any(issue.name == "INVALID_PROPERTY_VALUE" for issue in check_integrity([readout]).error)
