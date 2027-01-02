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
from typing import TYPE_CHECKING

import numpy as np
import pytest

from bokeh.core.properties import value
from bokeh.document import Document
from bokeh.models import (
    ContourLabels,
    ContourRenderer,
    Geometry,
    GlyphRenderer,
    PrintfTickFormatter,
    ScatterMarking,
)
from bokeh.plotting import figure
from bokeh.plotting.contour import (
    ContourData,
    FillData,
    LineData,
    contour_data,
    from_contour,
)

if TYPE_CHECKING:
    # The following type annotation is to make the fixture typing simpler.
    # The X, Y, Z and Levels are simple valid data passed to the contouring
    # functions to allow testing of visual properties.
    type XYZ_Levels = tuple[list[float], list[float], list[list[float]], list[float]]

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Test_contour_data:
    @pytest.mark.parametrize("xy_dim", [0, 1, 2])
    def test_xy_dim(self, xyz_levels: XYZ_Levels, xy_dim: int) -> None:
        x, y, z, levels = xyz_levels
        if xy_dim == 0:
            x = y = None
        elif xy_dim == 2:
            x, y = np.meshgrid(x, y)

        data = contour_data(x, y, z, levels)
        fill, line = data.fill_data, data.line_data

        assert isinstance(fill, FillData)
        assert np.allclose(fill.lower_levels, [-0.5, 1.5])
        assert np.allclose(fill.upper_levels, [1.5, 3.5])
        assert len(fill.xs) == 2
        assert len(fill.ys) == 2
        assert np.allclose(fill.xs[0], [0, 1, 1.5, 1, 0.5, 0, 0])
        assert np.allclose(fill.ys[0], [0, 0, 0, 0.5, 1, 1, 0])
        assert np.allclose(fill.xs[1], [0.5, 1, 1.5, 2, 2, 1, 0.5])
        assert np.allclose(fill.ys[1], [1, 0.5, 0, 0, 1, 1, 1])

        assert isinstance(line, LineData)
        assert np.allclose(line.levels, [-0.5, 1.5, 3.5])
        assert len(line.xs) == 3
        assert len(line.ys) == 3
        assert np.allclose(line.xs[0], [])
        assert np.allclose(line.ys[0], [])
        assert np.allclose(line.xs[1], [0.5, 1, 1.5])
        assert np.allclose(line.ys[1], [1, 0.5, 0])
        assert np.allclose(line.xs[2], [])
        assert np.allclose(line.ys[2], [])

    @pytest.mark.parametrize("want_fill,want_line", [(True, True), (True, False), (False, True)])
    def test_fill_line(self, xyz_levels: XYZ_Levels, want_fill: bool, want_line: bool) -> None:
        x, y, z, levels = xyz_levels

        data = contour_data(x, y, z, levels, want_fill=want_fill, want_line=want_line)
        fill, line = data.fill_data, data.line_data

        if want_fill:
            assert isinstance(fill, FillData)
        else:
            assert fill is None

        if want_line:
            assert isinstance(line, LineData)
        else:
            assert line is None

    def test_neither(self, xyz_levels: XYZ_Levels) -> None:
        _, _, z, levels = xyz_levels
        with pytest.raises(ValueError, match="Neither fill nor line requested in contour_data"):
            contour_data(z=z, levels=levels, want_fill=False, want_line=False)

    def test_invalid_args(self) -> None:
        with pytest.raises(ValueError, match="No contour levels specified"):
            contour_data(z=[[0, 1], [2, 3]])

        with pytest.raises(ValueError, match="Contour levels must be increasing"):
            contour_data(z=[[0, 1], [2, 3]], levels=[2, 1, 0])

        with pytest.raises(ValueError, match="Contour levels must be increasing"):
            contour_data(z=[[0, 1], [2, 3]], levels=[0, 1, 1])

        with pytest.raises(TypeError):  # No z, not matching exception string as originates in ContourPy
            contour_data(levels=[1])

class Test_contour_labels:
    def test_line_attachments(self, xyz_levels: XYZ_Levels) -> None:
        plot = figure()
        contours = plot.contour(*xyz_levels, line_color="black")
        line = contours.line_renderer
        dot = line.add_path_marking(ScatterMarking(), at=0.25)
        head = line.add_arrowheads()
        label = line.add_labels("levels", at=0.6)
        axis = line.add_axis_labels(at="end", side="right")
        gap = contours.add_labels(inline_gap=True)

        doc = Document()
        doc.add_root(plot)
        restored = Document.from_json(doc.to_json())
        renderer = restored.get_model_by_id(line.id)
        assert isinstance(renderer, GlyphRenderer)
        assert isinstance(renderer.glyph, Geometry)
        assert renderer.glyph.geometry_types == ["line"]
        assert [item.id for item in renderer.glyph.path_markings] == [dot.id, head.id]
        assert [item.id for item in renderer.attachments] == [label.id, axis.id, gap.id]
        assert contours.fill_renderer.glyph.path_markings == []
        assert contours.fill_renderer.attachments == []

    def test_roundtrip(self, xyz_levels: XYZ_Levels) -> None:
        x, y, z, levels = xyz_levels
        plot = figure()
        contours = plot.contour(x, y, z, levels, line_color="black")
        automatic = contours.add_labels()
        formatter = PrintfTickFormatter(format="%.2g")
        custom = contours.add_labels(value("summit"), formatter=formatter, positions=[0.25, 0.75],
                                     inline_gap=True, label_all_paths=True, text_color="red", background_fill_color="yellow",
                                     background_fill_alpha=0.5)
        gap = contours.add_labels(inline_gap=True)
        transparent = contours.add_labels(background_fill_color=None)
        assert contours.line_renderer.attachments == [automatic, custom, gap, transparent]
        assert contours.fill_renderer.attachments == []
        assert isinstance(custom, ContourLabels)
        assert automatic.text is None
        assert automatic.label_all_paths is False
        assert custom.label_all_paths is True
        assert isinstance(automatic.formatter, PrintfTickFormatter)
        assert automatic.formatter.format == "%.3g"
        assert automatic.formatter is not gap.formatter
        assert custom.formatter is formatter
        assert automatic.background_fill_color == "white"
        assert custom.background_fill_color == "yellow"
        assert custom.background_fill_alpha == 0.5
        assert gap.background_fill_color is None
        assert transparent.background_fill_color is None

        doc = Document()
        doc.add_root(plot)
        decoded = Document.from_json(doc.to_json())
        decoded_custom = decoded.get_model_by_id(custom.id)
        assert isinstance(decoded_custom, ContourLabels)
        assert decoded_custom.formatter is decoded.get_model_by_id(formatter.id)
        assert isinstance(decoded_custom.formatter, PrintfTickFormatter)
        assert decoded_custom.formatter.format == "%.2g"
        decoded_properties = decoded_custom.properties_with_values()
        custom_properties = custom.properties_with_values()
        del decoded_properties["formatter"], custom_properties["formatter"]
        assert decoded_properties == custom_properties

class Test_from_contour:
    @pytest.mark.parametrize("levels, serialized_levels", [
        ([-np.inf, 0, np.inf], [{"type": "number", "value": "-inf"}, 0, {"type": "number", "value": "+inf"}]),
        ([-2, 0, 2], [-2, 0, 2]),
    ])
    def test_filled_bands_with_open_ended_levels(self, levels: list[float], serialized_levels: list[object]) -> None:
        plot = figure()
        contours = plot.contour(z=np.array([[-1., 1.], [-1., 1.]]), levels=levels,
                                fill_color=["navy", "gold"], line_color=None)

        geometries = contours.fill_renderer.data_source.data["geometry"]
        assert len(geometries) == 2
        assert all(geometry["type"] == "MultiPolygon" and len(geometry["coordinates"]) > 0 for geometry in geometries)

        doc = Document()
        doc.add_root(plot)
        assert doc.to_json(deferred=False)["roots"][0]["renderers"][0]["levels"] == serialized_levels

        restored = Document.from_json(doc.to_json()).get_model_by_id(contours.id)
        assert isinstance(restored, ContourRenderer)
        assert restored.levels == levels

    @pytest.mark.parametrize("want_fill,want_line", [(True, True), (True, False), (False, True)])
    def test_fill_line(self, xyz_levels: XYZ_Levels, want_fill: bool, want_line: bool) -> None:
        x, y, z, levels = xyz_levels

        kwargs = {}
        if want_fill:
            kwargs["fill_color"] = "red"
        if want_line:
            kwargs["line_color"] = "green"

        cr = from_contour(x, y, z, levels, **kwargs)
        assert np.allclose(cr.levels, levels)

        fill_data = cr.fill_renderer.data_source.data
        assert list(fill_data.keys()) == ["lower_levels", "upper_levels", "geometry"]
        if want_fill:
            assert np.allclose(fill_data["lower_levels"], [-0.5, 1.5])
            assert np.allclose(fill_data["upper_levels"], [1.5, 3.5])
            assert len(fill_data["geometry"]) == 2
            geometry = fill_data["geometry"][0]
            assert geometry["type"] == "MultiPolygon"
            ring = geometry["coordinates"][0][0]
            assert isinstance(ring, np.ndarray)
            assert np.allclose(ring, [(0, 0), (1, 0), (1.5, 0), (1, 0.5), (0.5, 1), (0, 1), (0, 0)])
            assert np.allclose(fill_data["geometry"][1]["coordinates"][0][0], [
                (0.5, 1), (1, 0.5), (1.5, 0), (2, 0), (2, 1), (1, 1), (0.5, 1),
            ])

            glyph = cr.fill_renderer.glyph
            assert glyph.fill_color == "red"
            assert glyph.line_width == 0
        else:
            assert fill_data == dict(lower_levels=[], upper_levels=[], geometry=[])

        line_data = cr.line_renderer.data_source.data
        assert list(line_data.keys()) == ["levels", "geometry"]
        if want_line:
            assert np.allclose(line_data["levels"], [-0.5, 1.5, 3.5])
            assert len(line_data["geometry"]) == 3
            assert all(geometry["type"] == "MultiLineString" for geometry in line_data["geometry"])
            assert line_data["geometry"][0]["coordinates"] == []
            assert np.allclose(line_data["geometry"][1]["coordinates"][0], [(0.5, 1), (1, 0.5), (1.5, 0)])
            assert line_data["geometry"][2]["coordinates"] == []

            assert cr.line_renderer.glyph.line_color == "green"
        else:
            assert line_data == dict(levels=[], geometry=[])

    def test_neither(self, xyz_levels: XYZ_Levels) -> None:
        _, _, z, levels = xyz_levels
        with pytest.raises(ValueError, match="Neither fill nor line requested in contour_data"):
            from_contour(z=z, levels=levels)  # No fill_color or line_color specified

    def test_invalid_args(self, xyz_levels: XYZ_Levels) -> None:
        _, _, z, levels = xyz_levels
        with pytest.raises(ValueError, match="Unknown keyword arguments in 'from_contour': invalid_kwarg"):
            from_contour(z=z, levels=levels, fill_color="red", invalid_kwarg=23)

    def test_color_dict(self, xyz_levels: XYZ_Levels) -> None:
        # palette collection is dict[int, palette]
        x, y, z, levels = xyz_levels
        colors_dict = {3: ["red", "green", "blue"], 4: ["red", "yellow", "green", "blue"]}

        # Required length is in dict
        cr = from_contour(x, y, z, levels, line_color=colors_dict)
        assert cr.line_renderer.data_source.data["line_color"] == ["red", "green", "blue"]

        # Required length greater than max dict key
        cr = from_contour(x, y, z, [0, 1, 2, 3, 4], line_color=colors_dict)
        assert cr.line_renderer.data_source.data["line_color"] == ('#ff0000', '#ffbf00', '#7fbf00', '#00603f', '#0000ff')

        # Required length less than min dict key
        cr = from_contour(x, y, z, [1, 2], line_color=colors_dict)
        assert cr.line_renderer.data_source.data["line_color"] == ("#ff0000", "#0000ff")

    def test_line_and_vector_fill_hatch_columns(self, xyz_levels: XYZ_Levels) -> None:
        x, y, z, levels = xyz_levels
        cr = from_contour(x, y, z, levels, line_color="black", line_width=[1, 2, 3],
                          fill_color=["red", "blue"], hatch_pattern=["/", "x"])
        assert cr.fill_renderer.data_source.data["fill_color"] == ["red", "blue"]
        assert cr.fill_renderer.data_source.data["hatch_pattern"] == ["/", "x"]
        assert "fill_color" not in cr.line_renderer.data_source.data
        assert "hatch_pattern" not in cr.line_renderer.data_source.data
        assert cr.line_renderer.data_source.data["line_width"] == [1, 2, 3]

    def test_color_dict_empty(self, xyz_levels: XYZ_Levels) -> None:
        x, y, z, levels = xyz_levels
        colors_dict = {}
        with pytest.raises(ValueError, match="PaletteCollection is empty"):
            from_contour(x, y, z, levels, line_color=colors_dict)

    def test_color_dict_non_int_key(self, xyz_levels: XYZ_Levels) -> None:
        x, y, z, levels = xyz_levels
        colors_dict = {"key": ["red", "blue"]}
        with pytest.raises(ValueError, match="Unable to extract or interpolate palette of length 3 from PaletteCollection"):
            from_contour(x, y, z, levels, line_color=colors_dict)

    def test_color_longer_sequence(self, xyz_levels: XYZ_Levels) -> None:
        x, y, z, levels = xyz_levels
        colors = ["red", "yellow", "green", "purple", "blue"]
        cr = from_contour(x, y, z, levels, line_color=colors)
        assert cr.line_renderer.data_source.data["line_color"] == ("#ff0000", "#008000", "#0000ff")

    def test_color_shorter_sequence(self, xyz_levels) -> None:
        x, y, z, levels = xyz_levels
        colors = ["blue", "green"]
        cr = from_contour(x, y, z, levels, line_color=colors)
        assert cr.line_renderer.data_source.data["line_color"] == ("#0000ff", "#00407f", "#008000")

    def test_visuals_scalar(self, xyz_levels: XYZ_Levels) -> None:
        # Test every visual property as a scalar
        x, y, z, levels = xyz_levels
        kwargs = dict(
            fill_color="orange", fill_alpha=0.3,
            hatch_color="yellow", hatch_alpha=0.8, hatch_weight=2, hatch_scale=34, hatch_pattern="@",
            line_color="red", line_width=1.5, line_alpha=0.7, line_join="round", line_cap="square",
            line_dash="dotdash", line_dash_offset=3,
        )
        cr = from_contour(x, y, z, levels, **kwargs)
        fill = cr.fill_renderer.glyph
        assert fill.fill_color == "orange"
        assert fill.fill_alpha == 0.3
        assert fill.hatch_color == "yellow"
        assert fill.hatch_alpha == 0.8
        assert fill.hatch_weight == 2
        assert fill.hatch_scale == 34
        assert fill.hatch_pattern == "@"
        line = cr.line_renderer.glyph
        assert line.line_color == "red"
        assert line.line_width == 1.5
        assert line.line_alpha == 0.7
        assert line.line_join == "round"
        assert line.line_cap == "square"
        assert line.line_dash == "dotdash"
        assert line.line_dash_offset == 3

    @pytest.mark.parametrize("kwarg_none", ["line_color", "fill_color"])
    def test_ignore_kwarg_None(self, xyz_levels: XYZ_Levels, kwarg_none: str) -> None:
        x, y, z, levels = xyz_levels
        kwargs = dict(line_color="red", fill_color="blue")
        kwargs[kwarg_none] = None
        cr = from_contour(x, y, z, levels, **kwargs)

        # Identify empty CDS by checking length of levels for line contours and lower_levels or
        # upper_levels for filled contours, as xs and ys can be empty for other reasons (if there
        # are no contours at all).
        fill_len = len(cr.fill_renderer.data_source.data["lower_levels"])
        if kwarg_none == "fill_color":
            assert fill_len == 0
        else:
            assert fill_len > 0

        line_len = len(cr.line_renderer.data_source.data["levels"])
        if kwarg_none == "line_color":
            assert line_len == 0
        else:
            assert line_len > 0

def test_update_contour_geometry(xyz_levels: XYZ_Levels) -> None:
    x, y, z, levels = xyz_levels
    cr = from_contour(x, y, z, levels, fill_color=["blue", "red"], line_color="black")
    source = cr.fill_renderer.data_source
    original = source.data["geometry"]
    original_lines = cr.line_renderer.data_source.data["geometry"]

    cr.set_data(contour_data(x, y, np.asarray(z) + 0.5, levels))

    assert source.data["geometry"] is not original
    assert not np.array_equal(source.data["geometry"][0]["coordinates"][0][0], original[0]["coordinates"][0][0])
    assert list(source.data["fill_color"]) == ["blue", "red"]
    assert list(source.data["lower_levels"]) == levels[:-1]
    lines = cr.line_renderer.data_source.data["geometry"]
    assert not np.array_equal(lines[1]["coordinates"][0], original_lines[1]["coordinates"][0])


@pytest.mark.parametrize("role", ["fill_renderer", "line_renderer"])
def test_contour_rejects_incompatible_source_before_update(xyz_levels: XYZ_Levels, role: str) -> None:
    x, y, z, levels = xyz_levels
    cr = from_contour(x, y, z, levels, fill_color="red", line_color="black")
    replacement = figure().geometry([], geometry_types=["line" if role == "line_renderer" else "polygon"])
    setattr(cr, role, replacement)
    fill = cr.fill_renderer.data_source.data
    line = cr.line_renderer.data_source.data

    with pytest.raises(ValueError, match=f"{role} requires a ColumnDataSource"):
        cr.set_data(contour_data(x, y, np.asarray(z) + 0.5, levels))

    assert cr.fill_renderer.data_source.data is fill
    assert cr.line_renderer.data_source.data is line


def test_contour_rejects_shared_source_before_update(xyz_levels: XYZ_Levels) -> None:
    x, y, z, levels = xyz_levels
    cr = from_contour(x, y, z, levels, fill_color="red", line_color="black")
    source = cr.fill_renderer.data_source
    cr.line_renderer = cr.line_renderer.clone(data_source=source)
    original = source.data
    with pytest.raises(ValueError, match="separate fill and line sources"):
        cr.set_data(contour_data(x, y, np.asarray(z) + 0.5, levels))
    assert source.data is original


def test_contour_colorbar(xyz_levels: XYZ_Levels) -> None:
    x, y, z, levels = xyz_levels
    cr = from_contour(x, y, z, levels, fill_color="red", line_color="black")
    color_bar = cr.construct_color_bar()
    assert color_bar.levels == levels
    assert color_bar.fill_renderer == cr.fill_renderer
    assert color_bar.line_renderer == cr.line_renderer

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

@pytest.fixture
def xyz_levels() -> XYZ_Levels:
    return [0, 1, 2], [0, 1], [[0, 1, 2], [1, 2, 3]], [-0.5, 1.5, 3.5]


def test_contour_rejects_custom_geometry_field(xyz_levels: XYZ_Levels) -> None:
    x, y, z, levels = xyz_levels
    cr = from_contour(x, y, z, levels, fill_color="red", line_color="black")
    data = contour_data(x, y, z, levels)
    original_fill = cr.fill_renderer.data_source.data
    original_line = cr.line_renderer.data_source.data
    cr.line_renderer.glyph = Geometry(geometry="line_shape", geometry_types=["line"])
    with pytest.raises(ValueError, match="bound to the geometry field"):
        cr.add_labels()
    with pytest.raises(ValueError, match="bound to the geometry field"):
        cr.set_data(data)
    assert cr.fill_renderer.data_source.data is original_fill
    assert cr.line_renderer.data_source.data is original_line

    cr.line_renderer.glyph = Geometry(geometry="geometry", geometry_types=["line"])
    cr.fill_renderer.glyph = Geometry(geometry="shape")
    with pytest.raises(ValueError, match="bound to the geometry field"):
        cr.set_data(data)
    assert cr.fill_renderer.data_source.data is original_fill
    assert cr.line_renderer.data_source.data is original_line


def test_disconnected_contour_paths_roundtrip_in_one_level() -> None:
    plot = figure()
    cr = plot.contour(z=[[0, 1, 0, 1], [0, 1, 0, 1]], levels=[-1, 0.5, 2], line_color="black")
    cr.add_labels(label_all_paths=True)
    cr.line_renderer.data_source.selected.indices = [1]
    doc = Document()
    doc.add_root(plot)
    restored = Document.from_json(doc.to_json()).get_model_by_id(cr.line_renderer.id)
    assert restored.attachments[0].label_all_paths
    assert list(restored.data_source.selected.indices) == [1]
    data = restored.data_source.data
    assert list(data["levels"]) == [-1, 0.5, 2]
    below, middle, above = data["geometry"]
    assert below["coordinates"] == above["coordinates"] == []
    assert middle["type"] == "MultiLineString"
    paths = middle["coordinates"]
    assert len(paths) == 3
    for path, x in zip(paths, [0.5, 1.5, 2.5], strict=True):
        assert isinstance(path, np.ndarray)
        assert np.array_equal(path[:, 0], [x, x])
        assert sorted(path[:, 1]) == [0, 1]


def test_contour_line_geometry_skips_empty_parts() -> None:
    cr = from_contour(z=[[0, 1], [1, 2]], levels=[1, 2, 3], line_color="black")
    cr.set_data(ContourData(fill_data=None, line_data=LineData(
        xs=[np.array([np.nan, 0, 1, np.nan, 0, 2, 3, np.nan]), np.array([1e308, 1e308]), np.array([np.nan])],
        ys=[np.array([np.nan, 0, 1, 0, np.nan, 2, 3, np.nan]), np.array([1e308, 1e308]), np.array([np.nan])],
        levels=[1, 2, 3],
    )))
    split, large, empty = cr.line_renderer.data_source.data["geometry"]
    assert np.array_equal(split["coordinates"], [[(0, 0), (1, 1)], [(2, 2), (3, 3)]])
    assert np.array_equal(large["coordinates"][0], [(1e308, 1e308), (1e308, 1e308)])
    assert empty["coordinates"] == []


def test_contour_set_data_requires_geometry_glyphs(xyz_levels: XYZ_Levels) -> None:
    from bokeh.models import MultiLine, Patches

    x, y, z, levels = xyz_levels
    data = contour_data(x, y, z, levels)
    cr = from_contour(x, y, z, levels, fill_color="red", line_color="black")
    original_fill = cr.fill_renderer.data_source.data
    cr.line_renderer.glyph = MultiLine()
    with pytest.raises(ValueError, match=r"ContourRenderer\.line_renderer requires a Geometry glyph"):
        cr.add_labels()
    with pytest.raises(ValueError, match=r"ContourRenderer\.line_renderer requires a Geometry glyph"):
        cr.set_data(data)
    assert cr.fill_renderer.data_source.data is original_fill

    cr.fill_renderer.glyph = Patches()
    with pytest.raises(ValueError, match=r"ContourRenderer\.fill_renderer requires a Geometry glyph"):
        cr.set_data(data)
