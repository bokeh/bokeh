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
import re
from inspect import Parameter, signature

import pytest

from bokeh.core.property.singletons import Undefined
from bokeh.core.property.vectorization import Field
from bokeh.core.validation import check_integrity
from bokeh.geometry import point
from bokeh.models import (
    ColumnarDataSource,
    ColumnDataSource,
    GeometryDataSource,
    GlyphRenderer,
    IndexedDataSource,
    NormalHead,
    OpenHead,
    PathPlacement,
    TeeHead,
    glyphs,
)
from bokeh.plotting import figure, glyph_api_types
from bokeh.plotting.glyph_api import GlyphAPI, resolve_marker_shortcut

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_annular_wedge() -> None:
    p = figure()
    gr = p.annular_wedge()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.AnnularWedge)

def test_annulus() -> None:
    p = figure()
    gr = p.annulus()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Annulus)

def test_arrow() -> None:
    p = figure()
    gr = p.arrow(x_start=[0], y_start=[1], x_end=[2], y_end=[3])
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Segment)
    assert gr.level == "annotation"
    assert gr.glyph.x0 == "x0"
    assert gr.glyph.y0 == "y0"
    assert gr.glyph.x1 == "x1"
    assert gr.glyph.y1 == "y1"
    assert gr.data_source.data == dict(x0=[0], y0=[1], x1=[2], y1=[3])
    assert len(gr.glyph.path_markings) == 1
    assert gr.glyph.path_markings[0].positions == "end"
    assert isinstance(gr.glyph.path_markings[0].marking, OpenHead)

def test_arrow_with_both_heads_and_insets() -> None:
    p = figure()
    start = NormalHead(size=10)
    end = OpenHead(size=12)
    gr = p.arrow(
        x_start=10, y_start=20, x_end=1, y_end=2,
        start=start, end=end,
        start_inset=3, end_inset=4,
    )
    assert [(path_marking.positions, path_marking.marking, path_marking.inset) for path_marking in gr.glyph.path_markings] == [
        ("start", start, 3),
        ("end", end, 4),
    ]

def test_arrow_uses_legacy_field_names_with_a_source() -> None:
    source = ColumnDataSource(dict(x_start=[0], y_start=[1], x_end=[2], y_end=[3]))
    gr = figure().arrow(source=source)
    assert gr.data_source is source
    assert gr.glyph.x0 == "x_start"
    assert gr.glyph.y0 == "y_start"
    assert gr.glyph.x1 == "x_end"
    assert gr.glyph.y1 == "y_end"

def test_arc() -> None:
    p = figure()
    gr = p.arc()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Arc)

def test_bezier() -> None:
    p = figure()
    gr = p.bezier()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Bezier)

def test_circle() -> None:
    p = figure()
    gr = p.circle()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Circle)

def test_block() -> None:
    p = figure()
    gr = p.block()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Block)

def test_harea() -> None:
    p = figure()
    gr = p.harea()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.HArea)

def test_harea_step() -> None:
    p = figure()
    gr = p.step()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Step)

def test_hbar() -> None:
    p = figure()
    gr = p.hbar()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.HBar)

def test_hspan() -> None:
    p = figure()
    gr = p.hspan()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.HSpan)

def test_hstrip() -> None:
    p = figure()
    gr = p.hstrip()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.HStrip)

def test_ellipse() -> None:
    p = figure()
    gr = p.ellipse()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Ellipse)

def test_hex_tile() -> None:
    p = figure()
    gr = p.hex_tile()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.HexTile)

def test_image() -> None:
    p = figure()
    gr = p.image()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Image)

def test_image_rgba() -> None:
    p = figure()
    gr = p.image_rgba()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.ImageRGBA)

def test_image_stack() -> None:
    p = figure()
    gr = p.image_stack()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.ImageStack)

def test_image_url() -> None:
    p = figure()
    gr = p.image_url()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.ImageURL)

def test_line() -> None:
    p = figure()
    gr = p.line()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Line)

def test_multi_line() -> None:
    p = figure()
    gr = p.multi_line()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.MultiLine)

def test_geometry() -> None:
    p = figure()
    gr = p.geometry()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Geometry)

def test_multi_polygons() -> None:
    p = figure()
    gr = p.multi_polygons()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.MultiPolygons)

def test_patch() -> None:
    p = figure()
    gr = p.patch()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Patch)

def test_patches() -> None:
    p = figure()
    gr = p.patches()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Patches)

def test_quad() -> None:
    p = figure()
    gr = p.quad()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Quad)

def test_quadratic() -> None:
    p = figure()
    gr = p.quadratic()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Quadratic)

def test_ray() -> None:
    p = figure()
    gr = p.ray()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Ray)

def test_rect() -> None:
    p = figure()
    gr = p.rect()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Rect)

def test_step() -> None:
    p = figure()
    gr = p.step()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Step)

def test_segment() -> None:
    p = figure()
    gr = p.segment()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Segment)

def test_text() -> None:
    p = figure()
    gr = p.text()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Text)

def test_varea() -> None:
    p = figure()
    gr = p.varea()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.VArea)

def test_varea_step() -> None:
    p = figure()
    gr = p.varea_step()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.VAreaStep)

def test_vbar() -> None:
    p = figure()
    gr = p.vbar()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.VBar)

def test_vspan() -> None:
    p = figure()
    gr = p.vspan()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.VSpan)

def test_vstrip() -> None:
    p = figure()
    gr = p.vstrip()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.VStrip)

def test_wedge() -> None:
    p = figure()
    gr = p.wedge()
    assert isinstance(gr, GlyphRenderer)
    assert isinstance(gr.glyph, glyphs.Wedge)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------


def test_whisker_with_categorical_base() -> None:
    p = figure(x_range=["a", "b"])
    source = ColumnDataSource(dict(base=["a", "b"], lower=[-2, 1], upper=[-1, 3], width=[8, 10]))
    renderer = p.whisker(source=source, cap_size="width", line_color="red")
    assert renderer in p.renderers
    assert renderer.data_source is source
    assert renderer.level == "underlay"
    assert isinstance(renderer.glyph, glyphs.Segment)
    assert renderer.glyph.path_markings[0].angle == 0
    assert (renderer.glyph.x0, renderer.glyph.y0, renderer.glyph.x1, renderer.glyph.y1) == ("base", "lower", "base", "upper")
    assert [path_marking.positions for path_marking in renderer.glyph.path_markings] == ["start", "end"]
    for path_marking in renderer.glyph.path_markings:
        assert isinstance(path_marking, PathPlacement)
        assert isinstance(path_marking.marking, TeeHead)
        assert path_marking.marking.size == "width"
        assert path_marking.marking.inherit_visuals == ["line_color", "line_alpha", "line_width"]


def test_horizontal_whisker() -> None:
    from math import pi

    p = figure(y_range=["a"])
    renderer = p.whisker(["a"], [-1.5], [-0.5], dimension="width", level="annotation")
    assert renderer.level == "annotation"
    assert renderer.glyph.path_markings[0].angle == -pi/2
    assert renderer.data_source.data == dict(x0=[-1.5], y0=["a"], x1=[-0.5])
    assert renderer.glyph.y0 == renderer.glyph.y1 == "y0"
    assert renderer.glyph.path_markings[0].marking.size == 10


def test_whisker_rejects_invalid_dimension() -> None:
    p = figure()
    with pytest.raises(ValueError, match="dimension"):
        p.whisker(dimension="horizontal")  # type: ignore[arg-type]
    assert p.renderers == []


GLYPH_METHODS = sorted(name for name, member in vars(GlyphAPI).items() if hasattr(member, "__wrapped__"))

def _glyph_class(name: str) -> type[glyphs.Glyph]:
    sig = signature(getattr(GlyphAPI, name).__wrapped__)
    match = re.fullmatch(r"GlyphRenderer\[glyphs\.(\w+), SourceType\]", sig.return_annotation)
    assert match is not None
    return getattr(glyphs, match.group(1))

@pytest.mark.parametrize("name", GLYPH_METHODS)
def test_glyph_method_signature_matches_glyph(name: str) -> None:
    # The typed signatures in glyph_api.py are not used at runtime, so verify
    # that they agree with the glyph classes they create renderers for.
    method = getattr(GlyphAPI, name).__wrapped__
    sig = signature(method)
    glyphclass = _glyph_class(name)

    source_type, = method.__type_params__
    assert source_type.__bound__ is (ColumnarDataSource if name == "multi_scatter" else IndexedDataSource)
    if name == "geometry":
        assert source_type.__default__ == ColumnDataSource | GeometryDataSource
    else:
        assert source_type.__default__ is ColumnDataSource
    assert sig.parameters["source"].kind == Parameter.KEYWORD_ONLY
    assert sig.parameters["source"].default is None

    params = [param for param in list(sig.parameters.values())[1:] if param.kind == Parameter.POSITIONAL_OR_KEYWORD]
    assert tuple(param.name for param in params) == glyphclass._args[:len(params)]

    defaults = {param.name: param.default for param, *_ in glyphclass.parameters()}
    for param in params:
        default = defaults[param.name]
        if isinstance(default, Field):
            expected = default.field
        elif default is Undefined or default is Parameter.empty:
            expected = param.name
        else:
            expected = default
        if name == "geometry" and param.name == "geometry":
            assert param.default == "geometry"
        else:
            assert param.default == expected, param.name

# Keyword arguments handled by glyph initializers rather than properties.
_GLYPH_INIT_KWARGS = dict(Image={"palette"})

@pytest.mark.parametrize("name", GLYPH_METHODS)
def test_glyph_method_kwargs_are_known(name: str) -> None:
    # TypedDict keys aren't checked against the glyph classes by type checkers,
    # so catch misspelled or stale keys here.
    sig = signature(getattr(GlyphAPI, name).__wrapped__)
    args_match = re.fullmatch(r"Unpack\[(\w+)\]", sig.parameters["kwargs"].annotation)
    assert args_match is not None
    glyphclass = _glyph_class(name)
    args = getattr(glyph_api_types, args_match.group(1))

    def keys(typed_dict: type) -> set[str]:
        return {key for cls in typed_dict.__mro__ for key in getattr(cls, "__annotations__", {})}

    known = (
        set(glyphclass.properties())
        | keys(glyph_api_types.AuxGlyphArgs)
        | keys(glyph_api_types.AuxVisuals)
        | _GLYPH_INIT_KWARGS.get(glyphclass.__name__, set())
    )
    unknown = {
        key for key in keys(args) - known
        if not re.match(r"(selection|nonselection|hover|muted)_", key)
    }
    assert unknown == set()

@pytest.mark.parametrize("name", GLYPH_METHODS)
def test_glyph_method_rejects_extra_positional_args(name: str) -> None:
    n = len(_glyph_class(name)._args)
    p = figure()
    with pytest.raises(TypeError, match=rf"^{name} takes {n} positional argument but {n + 1} were given$"):
        getattr(p, name)(*range(n + 1))
    assert p.renderers == []

@pytest.mark.parametrize("args, kwargs", [
    ((), dict(marker="^")),
    (([1], [2], 4, 0, "^"), {}),
])
def test_scatter_marker_shortcut(args, kwargs) -> None:
    p = figure()
    renderer = p.scatter(*args, **kwargs)
    assert renderer.glyph.marker == "triangle"


def test_resolve_marker_shortcut() -> None:
    attrs = {"marker": "^"}
    resolve_marker_shortcut(attrs)
    assert attrs == {"marker": "triangle"}


def test_multi_scatter() -> None:
    p = figure()
    source = ColumnDataSource(dict(xs=[[1, 3]], ys=[[2, 4]], color=["red"]))
    renderer = p.multi_scatter(xs="xs", ys="ys", source=source, fill_color="color")
    assert isinstance(renderer.glyph, glyphs.MultiScatter)
    assert renderer.data_source is source
    assert renderer.glyph.fill_color == "color"
    positional = p.multi_scatter([[0, 1]], [[1, 0]], 12, 0.25, "square")
    assert positional.glyph.size == 12
    assert positional.glyph.angle == 0.25
    assert positional.glyph.marker == "square"
    shortcut = p.multi_scatter([[0, 1]], [[1, 0]], marker="^")
    assert shortcut.glyph.marker == "triangle"


def test_multi_scatter_rejects_geometry_source() -> None:
    p = figure()
    source = GeometryDataSource(geometries=[{"type": "Point", "coordinates": [1, 2]}])
    with pytest.raises(ValueError, match="requires a ColumnarDataSource"):
        p.multi_scatter(source=source)
    assert p.renderers == []


# Issue #16034
def test_add_glyph_rejects_multi_scatter_geometry_source() -> None:
    p = figure()
    source = GeometryDataSource([point([1, 2])])
    with pytest.raises(ValueError, match="MultiScatter requires a ColumnarDataSource"):
        p.add_glyph(source, glyphs.MultiScatter())
    assert p.renderers == []


@pytest.mark.parametrize("coordinates, missing", [
    (dict(xs=[[1, 2]]), "ys"),
    (dict(ys=[[1, 2]]), "xs"),
])
def test_multi_scatter_reports_missing_default_coordinate(coordinates, missing) -> None:
    p = figure()
    p.multi_scatter(**coordinates)
    issue, = check_integrity(p.references()).error
    assert issue.name == "BAD_COLUMN_NAME"
    assert f"{missing}='{missing}'" in issue.extra


def test_multi_scatter_uses_explicit_coordinate_fields() -> None:
    p = figure()
    p.multi_scatter(xs="left", ys="top", source=dict(left=[[1, 2]], top=[[3, 4]]))
    assert not check_integrity(p.references()).error
