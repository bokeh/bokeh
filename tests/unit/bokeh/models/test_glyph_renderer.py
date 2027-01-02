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
from typing import Any, Literal, cast

import numpy as np
import pytest

from bokeh.core.property.vectorization import field
from bokeh.core.serialization import Deserializer
from bokeh.core.validation.check import ValidationIssue
from bokeh.document import Document
from bokeh.document.events import ModelChangedEvent
from bokeh.models import (
    ColorBar,
    ColumnDataSource,
    GeoJSONDataSource,
    GeometryDataSource,
    GraphDataSource,
    GraphRenderer,
    Image,
    ImageRGBA,
    ImageStack,
    IndexFilter,
    Line,
    MultiLine,
    MultiScatter,
    NormalHead,
    OpenHead,
    Patch,
    PathPlacement,
    PolarLine,
    PolarMultiLine,
    PolarPatch,
    PolarScatter,
    Scatter,
    ScatterMarking,
    Segment,
    Text,
    WebDataSource,
    WeightedStackColorMapper,
)
from bokeh.protocol import patch_doc
from bokeh.transform import linear_cmap, log_cmap

# Module under test
import bokeh.models.renderers as bmr # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


# Issue #16034
def test_multi_scatter_rejects_non_columnar_source() -> None:
    with pytest.raises(ValueError, match="MultiScatter requires a ColumnarDataSource"):
        bmr.GlyphRenderer(glyph=MultiScatter(), data_source=GeometryDataSource())


def test_multi_scatter_checks_source_during_deserialization() -> None:
    with pytest.raises(ValueError, match="MultiScatter requires a ColumnarDataSource"):
        Deserializer().decode({
            "$type": "GlyphRenderer", "$id": "renderer",
            "glyph": {"$type": "MultiScatter", "$id": "glyph"},
            "data_source": {"$type": "GeometryDataSource", "$id": "source"},
        })


@pytest.mark.parametrize("attr", ["selection_glyph", "nonselection_glyph", "hover_glyph", "muted_glyph"])
def test_multi_scatter_interaction_glyph_checks_source(attr: str) -> None:
    with pytest.raises(ValueError, match="MultiScatter requires a ColumnarDataSource"):
        bmr.GlyphRenderer(data_source=GeometryDataSource(), glyph=Scatter(), **{attr: MultiScatter()})


def test_multi_scatter_replacement_checks_source_before_assignment() -> None:
    glyph = Scatter()
    renderer = bmr.GlyphRenderer(glyph=glyph, data_source=GeometryDataSource())
    with pytest.raises(ValueError, match="MultiScatter requires a ColumnarDataSource"):
        renderer.glyph = MultiScatter()
    assert renderer.glyph is glyph


def test_data_source_is_readonly() -> None:
    source = ColumnDataSource()
    renderer = bmr.GlyphRenderer(glyph=Scatter(), data_source=source)
    with pytest.raises(RuntimeError, match="readonly property"):
        renderer.data_source = ColumnDataSource()
    with pytest.raises(RuntimeError, match="can only be set during initialization"):
        renderer.set_from_json("data_source", ColumnDataSource())
    renderer.set_from_json("data_source", source)
    assert renderer.data_source is source


def test_document_load_initializes_data_source_and_patch_cannot_replace_it() -> None:
    source = ColumnDataSource(dict(x=[1], y=[2]))
    document = Document()
    document.add_root(bmr.GlyphRenderer(glyph=Scatter(), data_source=source))

    decoded = Document.from_json(document.to_json())
    renderer = decoded.roots[0]
    assert isinstance(renderer, bmr.GlyphRenderer)
    decoded_source = renderer.data_source
    assert isinstance(decoded_source, ColumnDataSource)
    assert decoded_source.id == source.id
    assert decoded_source.data == source.data

    event = ModelChangedEvent(decoded, renderer, "data_source", ColumnDataSource())
    with pytest.raises(RuntimeError, match="can only be set during initialization"):
        decoded.apply_json_patch(patch_doc([event]).content)
    assert renderer.data_source is decoded_source


@pytest.mark.parametrize("node", ["start", "middle", "end"])
def test_add_arrowheads_named(node: Literal["start", "middle", "end"]) -> None:
    renderer = bmr.GlyphRenderer(glyph=Segment())
    path_marking = renderer.add_arrowheads(at=node)
    assert isinstance(path_marking, PathPlacement)
    assert path_marking.positions == node
    assert isinstance(path_marking.marking, OpenHead)
    assert path_marking.marking.inherit_visuals == ["line_color", "line_alpha", "line_width"]
    assert renderer.glyph.path_markings == [path_marking]


def test_add_path_marking_with_scatter_marker() -> None:
    renderer = bmr.GlyphRenderer(glyph=Segment())
    marker = ScatterMarking(marker="diamond", size=12)
    named = renderer.add_path_marking(marker, at="end")
    fractional = renderer.add_path_marking(marker, at=1.0)
    field_backed = renderer.add_path_marking(marker, at=field("positions"))
    assert isinstance(named, PathPlacement)
    assert isinstance(fractional, PathPlacement)
    assert named.positions == "end"
    assert fractional.positions == [1.0]
    assert field_backed.positions == field("positions")
    assert named.marking is fractional.marking is field_backed.marking is marker


@pytest.mark.parametrize("at", ["end", 0.5])
def test_add_arrowheads_forwards_placement_angle(at: Any) -> None:
    renderer = bmr.GlyphRenderer(glyph=MultiLine())
    rotation = field("rotation", units="deg")
    marking = renderer.add_arrowheads(at=at, angle=rotation, angle_reference="left")
    assert marking.angle == rotation
    assert marking.angle_reference == "left"


def test_add_arrowheads_default_and_fractional_end() -> None:
    renderer = bmr.GlyphRenderer(glyph=Segment())
    head = NormalHead(size=12)
    end = renderer.add_arrowheads()
    fractional = renderer.add_arrowheads(at=1.0, head=head)
    repeated = renderer.add_arrowheads(at=(0.25, 0.75))
    assert isinstance(end, PathPlacement)
    assert end.positions == "end"
    assert isinstance(fractional, PathPlacement)
    assert fractional.positions == [1.0]
    assert fractional.marking is head
    assert repeated.positions == [0.25, 0.75]
    assert renderer.glyph.path_markings == [end, fractional, repeated]


@pytest.mark.parametrize("at", [field("positions"), {"field": "positions"}])
def test_add_arrowheads_field(at: Any) -> None:
    source = ColumnDataSource(dict(xs=[[0, 1], [0, 1]], ys=[[0, 0], [1, 1]], positions=[[0.2, 0.8], []]))
    renderer = bmr.GlyphRenderer(glyph=MultiLine(), data_source=source)
    markings = renderer.add_arrowheads(at=at)
    assert isinstance(markings, PathPlacement)
    assert markings.positions == field("positions")
    assert renderer.glyph.path_markings == [markings]


@pytest.mark.parametrize("at", [field(cast(Any, 3)), {"field": 3}, {"field": "positions", "value": [0.5]}])
def test_add_arrowheads_rejects_malformed_field(at: Any) -> None:
    renderer = bmr.GlyphRenderer(glyph=MultiLine())
    with pytest.raises(ValueError):
        renderer.add_arrowheads(at=at)
    assert renderer.glyph.path_markings == []


@pytest.mark.parametrize("at", [-0.1, 1.1, float("nan"), float("inf"), [0.5, -0.1], [True]])
def test_add_arrowheads_rejects_invalid_fractions(at: Any) -> None:
    renderer = bmr.GlyphRenderer(glyph=Segment())
    with pytest.raises(ValueError):
        renderer.add_arrowheads(at=at)
    assert renderer.glyph.path_markings == []


@pytest.mark.parametrize("fractions", [[0, 1], [0.25, 0.75]])
def test_add_arrowheads_accepts_numpy_array(fractions: list[float]) -> None:
    renderer = bmr.GlyphRenderer(glyph=Segment())
    markings = renderer.add_arrowheads(at=np.asarray(fractions))
    assert markings.positions == fractions
    assert renderer.glyph.path_markings == [markings]


@pytest.mark.parametrize("at", [np.array(0.5), np.array([[0.25, 0.75]])])
def test_add_arrowheads_rejects_arrays_of_wrong_rank(at: Any) -> None:
    renderer = bmr.GlyphRenderer(glyph=Segment())
    with pytest.raises(ValueError, match="one-dimensional"):
        renderer.add_arrowheads(at=at)
    assert renderer.glyph.path_markings == []


@pytest.mark.parametrize(("at", "message"), [
    ("edn", "Did you mean 'end'"),
    ("arrow_positions", r"Use field\('arrow_positions'\)"),
])
def test_add_arrowheads_rejects_unknown_placement_names(at: Any, message: str) -> None:
    renderer = bmr.GlyphRenderer(glyph=Segment())
    with pytest.raises(ValueError, match=message):
        renderer.add_arrowheads(at=at)
    assert renderer.glyph.path_markings == []


@pytest.mark.parametrize("at", ["end", 1.0])
def test_add_arrowheads_uses_path_validation_on_unsupported_glyphs(at: Any) -> None:
    renderer = cast(Any, bmr.GlyphRenderer(glyph=Scatter()))
    with pytest.raises(ValueError, match=r"add_path_marking\(\) does not support Scatter"):
        renderer.add_arrowheads(at=at)
    assert "path_markings" not in renderer.glyph.properties()


def test_add_path_marking_accepts_vectorized_inset_and_state_markings() -> None:
    glyph = MultiLine()
    selection_glyph = MultiLine()
    nonselection_glyph = MultiLine()
    renderer = bmr.GlyphRenderer(
        data_source=ColumnDataSource(data=dict(inset=[12])),
        glyph=glyph,
        selection_glyph=selection_glyph,
        nonselection_glyph=nonselection_glyph,
    )
    marking = NormalHead(fill_color="gray")
    selection_marking = NormalHead(fill_color="orange")

    path_marking = renderer.add_path_marking(marking, at="end",
        inset="inset",
        selection_marking=selection_marking,
        nonselection_marking=None,
    )

    assert path_marking.marking is marking
    assert path_marking.inset == "inset"
    assert glyph.path_markings == [path_marking]
    assert selection_glyph.path_markings[0].marking is selection_marking
    assert selection_glyph.path_markings[0].inset == "inset"
    assert nonselection_glyph.path_markings == []


class TestGlyphRenderer_construct_color_bar:

    @pytest.mark.parametrize("mapper", (linear_cmap, log_cmap))
    def test_fill_good(self, mapper):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = Scatter(fill_color=linear_cmap("foo", "Viridis256", 0, 100))
        cb = renderer.construct_color_bar(title="Title")
        assert isinstance(cb, ColorBar)
        assert cb.color_mapper is renderer.glyph.fill_color.transform
        assert cb.title == "Title"

    def test_fill_missing_transform(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = Scatter()

        msg = "expected fill_color to be a field with a ColorMapper transform"
        with pytest.raises(ValueError, match=msg):
            renderer.construct_color_bar()

    @pytest.mark.parametrize("mapper", (linear_cmap, log_cmap))
    def test_line_good(self, mapper):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = MultiLine(line_color=linear_cmap("foo", "Viridis256", 0, 100))
        cb = renderer.construct_color_bar(title="Title")
        assert isinstance(cb, ColorBar)
        assert cb.color_mapper is renderer.glyph.line_color.transform
        assert cb.title == "Title"

    def test_line_missing_transform(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = MultiLine()

        msg = "expected line_color to be a field with a ColorMapper transform"
        with pytest.raises(ValueError, match=msg):
            renderer.construct_color_bar()

    @pytest.mark.parametrize("mapper", (linear_cmap, log_cmap))
    def test_text_good(self, mapper):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = Text(text_color=linear_cmap("foo", "Viridis256", 0, 100))
        cb = renderer.construct_color_bar(title="Title")
        assert isinstance(cb, ColorBar)
        assert cb.color_mapper is renderer.glyph.text_color.transform
        assert cb.title == "Title"

    def test_text_missing_transform(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = Text()

        msg = "expected text_color to be a field with a ColorMapper transform"
        with pytest.raises(ValueError, match=msg):
            renderer.construct_color_bar()

    @pytest.mark.parametrize("mapper", (linear_cmap, log_cmap))
    def test_image_good(self, mapper):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = Image(color_mapper=linear_cmap("foo", "Viridis256", 0, 100).transform)
        cb = renderer.construct_color_bar(title="Title")
        assert isinstance(cb, ColorBar)
        assert cb.color_mapper is renderer.glyph.color_mapper
        assert cb.title == "Title"

    def test_image_stack_good(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = ImageStack(color_mapper=WeightedStackColorMapper())
        cb = renderer.construct_color_bar(title="Title")
        assert isinstance(cb, ColorBar)
        assert cb.color_mapper is renderer.glyph.color_mapper
        assert cb.title == "Title"

    def test_unknown_glyph_type(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = ImageRGBA()

        msg = f"construct_color_bar does not handle glyph type {type(renderer.glyph).__name__}"
        with pytest.raises(ValueError, match=msg):
            renderer.construct_color_bar()

class TestGlyphRenderer_check_bad_column_name:

    @pytest.mark.parametrize("glyph_type, data, missing", (
        (Scatter, dict(x=[1]), "y"),
        (Scatter, dict(y=[2]), "x"),
        (PolarScatter, dict(radius=[1]), "theta"),
        (PolarScatter, dict(theta=[90]), "radius"),
        (PolarMultiLine, dict(radius=[[1, 2]]), "theta"),
        (PolarMultiLine, dict(theta=[[0, 90]]), "radius"),
    ))
    def test_missing_default_coordinate_field(self, glyph_type, data, missing) -> None:
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=data), glyph=glyph_type())
        issues = renderer._check_bad_column_name()
        assert len(issues) == 1
        assert issues[0].name == "BAD_COLUMN_NAME"
        assert f"{missing}='{missing}'" in issues[0].extra

    @pytest.mark.parametrize("glyph_type, data", (
        (Scatter, dict(x=[1], y=[2])),
        (MultiScatter, dict(xs=[[1, 2]], ys=[[3, 4]])),
        (PolarScatter, dict(radius=[1], theta=[90])),
        (PolarMultiLine, dict(radius=[[1, 2]], theta=[[0, 90]])),
    ))
    def test_default_coordinate_fields_present(self, glyph_type, data) -> None:
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=data), glyph=glyph_type())
        assert renderer._check_bad_column_name() == []

    def test_missing_default_coordinate_field_is_deferred_for_empty_source(self) -> None:
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(radius=[])), glyph=PolarScatter())
        assert renderer._check_bad_column_name() == []

    @pytest.mark.parametrize("source", [
        ColumnDataSource(dict(xs=[])),
        WebDataSource(data_url="data.json", data=dict(xs=[[1]])),
        GeoJSONDataSource(geojson='{"type": "FeatureCollection", "features": []}'),
    ])
    def test_multi_scatter_defers_missing_coordinates(self, source) -> None:
        renderer = bmr.GlyphRenderer(data_source=source, glyph=MultiScatter())
        assert renderer._check_bad_column_name() == []

    def test_constant_coordinate_does_not_require_a_source_field(self) -> None:
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(radius=[1])), glyph=PolarScatter(theta=90))
        assert renderer._check_bad_column_name() == []

    def test_graph_edge_coordinates_come_from_layout(self) -> None:
        source = GraphDataSource(nodes=dict(index=[0, 1]), edges=dict(start=[0], end=[1]))
        graph = GraphRenderer(data_source=source)
        assert graph.edge_renderer._check_bad_column_name() == []

    def test_web_data_source(self) -> None:
        renderer = bmr.GlyphRenderer(data_source=WebDataSource())

        assert renderer._check_bad_column_name() == []

    def test_non_cds_data_source(self) -> None:
        renderer = bmr.GlyphRenderer(data_source=GeoJSONDataSource())

        assert renderer._check_bad_column_name() == []

    def test_empty(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
        renderer.glyph = Scatter()

        assert renderer._check_bad_column_name() == []

    def test_good(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(x=[], y=[])))
        renderer.glyph = Scatter(x="x", y="y")

        assert renderer._check_bad_column_name() ==  []

    def test_bad_with_matches(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(x=[], y=[])))
        renderer.glyph = Scatter(x="xx", y="yy")

        check = renderer._check_bad_column_name()

        assert len(check) == 1
        assert check[0] == ValidationIssue(
            code=1001,
            name='BAD_COLUMN_NAME',
            text='Glyph refers to nonexistent column name. This could either be due to a misspelling or typo, or due to an expected column being missing. ',
            extra=f"x='xx' [closest match: 'x'], y='yy' [closest match: 'y'] {{renderer: {renderer}}}",
        )

    def test_bad_with_no_matches(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(x=[], y=[])))
        renderer.glyph = Scatter(x="foo", y="bar")

        check = renderer._check_bad_column_name()

        assert len(check) == 1
        assert check[0] == ValidationIssue(
            code=1001,
            name='BAD_COLUMN_NAME',
            text='Glyph refers to nonexistent column name. This could either be due to a misspelling or typo, or due to an expected column being missing. ',
            extra=f"x='foo' [no close matches], y='bar' [no close matches] {{renderer: {renderer}}}",
        )

    def test_bad_with_mixed_matches(self):
        renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(x=[], y=[])))
        renderer.glyph = Scatter(x="xx", y="bar")

        check = renderer._check_bad_column_name()

        assert len(check) == 1
        assert check[0] == ValidationIssue(
            code=1001,
            name='BAD_COLUMN_NAME',
            text='Glyph refers to nonexistent column name. This could either be due to a misspelling or typo, or due to an expected column being missing. ',
            extra=f"x='xx' [closest match: 'x'], y='bar' [no close matches] {{renderer: {renderer}}}",
        )

@pytest.mark.parametrize("glyph", (Line, Patch, PolarLine, PolarPatch))
def test_check_indexed_subset_filters_with_connected_error(glyph) -> None:
    renderer = bmr.GlyphRenderer(data_source=ColumnDataSource())
    renderer.glyph = glyph()

    assert renderer._check_indexed_subset_filters_with_connected() == []

    renderer.view.filter = IndexFilter()
    check = renderer._check_indexed_subset_filters_with_connected()
    assert len(check) == 1
    assert check[0] == ValidationIssue(
        code=1024,
        name='INDEXEDSUBSET_FILTERS_WITH_CONNECTED',
        text='IndexedSubset filters are not compatible with glyphs with connected topology such as Line or Patch',
        extra=str(renderer),
    )

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("fraction", [0, 0.25, 0.5, 0.75, 1])
def test_fractional_decoration(fraction: float) -> None:
    from bokeh.models import NormalHead, Segment

    renderer = bmr.GlyphRenderer(glyph=Segment())
    path_marking = renderer.add_path_marking(NormalHead(), at=[fraction])
    assert path_marking.positions == [fraction]
    assert renderer.glyph.path_markings == [path_marking]


@pytest.mark.parametrize("fraction", [-0.1, 1.1, float("nan"), float("inf")])
def test_invalid_decoration_fraction_is_atomic(fraction: float) -> None:
    from bokeh.models import NormalHead, Segment

    renderer = bmr.GlyphRenderer(glyph=Segment())
    with pytest.raises(ValueError):
        renderer.add_path_marking(NormalHead(), at=[fraction])
    assert renderer.glyph.path_markings == []


def test_unsupported_path_decoration_is_atomic() -> None:
    from bokeh.models import NormalHead, Rect, Segment

    for renderer in [bmr.GlyphRenderer(glyph=Rect()), bmr.GlyphRenderer(glyph=Segment(), selection_glyph=Rect())]:
        with pytest.raises(ValueError, match="does not support Rect"):
            renderer.add_path_marking(NormalHead(), at=[0.25])
        if isinstance(renderer.glyph, Segment):
            assert renderer.glyph.path_markings == []
        else:
            assert "path_markings" not in renderer.glyph.properties()


def test_arc_accepts_named_and_fractional_decorations() -> None:
    from bokeh.models import Arc, NormalHead

    renderer = bmr.GlyphRenderer(glyph=Arc())
    path_marking = renderer.add_path_marking(NormalHead(), at="middle")
    fractional = renderer.add_path_marking(NormalHead(), at=[0.5])
    assert renderer.glyph.path_markings == [path_marking, fractional]


@pytest.mark.parametrize("at", ["middle", 0.5, [0.5], field("positions")])
def test_add_path_marking_rejects_inset_away_from_endpoints(at: Any) -> None:
    renderer = bmr.GlyphRenderer(glyph=MultiLine())
    with pytest.raises(ValueError):
        renderer.add_path_marking(NormalHead(), at=at, inset=0)
    assert renderer.glyph.path_markings == []


def test_path_markings_field_and_state_markings() -> None:
    source = ColumnDataSource(dict(xs=[[0, 1], [0, 1]], ys=[[0, 0], [1, 1]],
                                  positions=[[0.2, 0.8], []]))
    selected = MultiLine()
    renderer = bmr.GlyphRenderer(glyph=MultiLine(), selection_glyph=selected, data_source=source)
    head = NormalHead()
    selection_head = NormalHead(fill_color="orange")
    markings = renderer.add_path_marking(head, at=field("positions"), selection_marking=selection_head)
    assert markings.positions == field("positions")
    assert selected.path_markings[0].positions == field("positions")
    assert selected.path_markings[0].marking is selection_head
    assert renderer.glyph.path_markings == [markings]
