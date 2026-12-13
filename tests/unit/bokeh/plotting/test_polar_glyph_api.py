#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

from inspect import Parameter, signature

import pytest

from bokeh.core.property.vectorization import Field
from bokeh.core.validation import check_integrity
from bokeh.models import (
    ColumnDataSource,
    FactorRange,
    GlyphAxisLabel,
    IndexedDataSource,
    PolarLine,
    PolarMultiLine,
    PolarPatch,
    PolarScatter,
    PolarSector,
    PolarText,
)
from bokeh.plotting import polar_figure

import bokeh.plotting.polar_glyph_api as bpga  # isort:skip


class Test_PolarGlyphAPI:
    @pytest.mark.parametrize("name, glyph", (
        ("scatter", PolarScatter), ("text", PolarText), ("line", PolarLine),
        ("patch", PolarPatch), ("multi_line", PolarMultiLine), ("polar_sector", PolarSector),
    ))
    def test_typed_signature_matches_glyph(self, name, glyph) -> None:
        # Typed declarations must agree with the glyph metadata used at runtime.
        method = getattr(bpga.PolarGlyphAPI, name).__wrapped__
        sig = signature(method)
        source_type, = method.__type_params__
        assert source_type.__bound__ is IndexedDataSource
        assert source_type.__default__ is ColumnDataSource
        *params, source = list(sig.parameters.values())[1:-1]
        assert source.name == "source"
        assert source.kind == Parameter.KEYWORD_ONLY
        assert source.default is None
        assert all(param.kind == Parameter.POSITIONAL_OR_KEYWORD for param in params)
        assert tuple(param.name for param in params) == glyph._args
        for param, (native, _, _) in zip(params, glyph.parameters()):
            expected = native.default
            if isinstance(expected, Field):
                expected = expected.field
            assert param.default == expected, param.name

    def test_scatter_marker_shortcut(self) -> None:
        renderer = polar_figure().scatter([1], [90], 8, 0.5, "o")
        assert isinstance(renderer.glyph, PolarScatter)
        assert (renderer.glyph.radius, renderer.glyph.theta) == ("radius", "theta")
        assert renderer.glyph.marker == "circle"
        assert renderer.glyph.angle == 0.5
        assert renderer.glyph.size == 8

    def test_line(self) -> None:
        renderer = polar_figure().line([1, 2], [0, 90])
        assert isinstance(renderer.glyph, PolarLine)
        assert (renderer.glyph.radius, renderer.glyph.theta) == ("radius", "theta")
        assert renderer.data_source.data == dict(radius=[1, 2], theta=[0, 90])

    def test_patch(self) -> None:
        renderer = polar_figure().patch([1, 2], [0, 90])
        assert isinstance(renderer.glyph, PolarPatch)
        assert (renderer.glyph.radius, renderer.glyph.theta) == ("radius", "theta")
        assert renderer.data_source.data == dict(radius=[1, 2], theta=[0, 90])

    def test_text(self) -> None:
        renderer = polar_figure().text([1], [90], ["N"], 0.25, 4, 6)
        assert isinstance(renderer.glyph, PolarText)
        assert (renderer.glyph.radius, renderer.glyph.theta, renderer.glyph.angle) == ("radius", "theta", 0.25)
        assert (renderer.glyph.x_offset, renderer.glyph.y_offset) == (4, 6)
        assert renderer.data_source.data == dict(radius=[1], theta=[90], text=["N"])

    def test_multi_line(self) -> None:
        renderer = polar_figure().multi_line(radius=[[1, 2]], theta=[[0, 90]])
        assert isinstance(renderer.glyph, PolarMultiLine)
        assert (renderer.glyph.radius, renderer.glyph.theta) == ("radius", "theta")
        assert renderer.data_source.data == dict(radius=[[1, 2]], theta=[[0, 90]])

    def test_polar_sector(self) -> None:
        renderer = polar_figure().polar_sector([0], [2], [350], [370])
        assert isinstance(renderer.glyph, PolarSector)
        assert renderer.data_source.data == dict(inner_radius=[0], outer_radius=[2], start_angle=[350], end_angle=[370])

    def test_sector_requires_numeric_angles(self) -> None:
        p = polar_figure(angular_range=FactorRange(factors=["A", "B"]))
        p.polar_sector(0, 1, 0, 90)
        assert "numeric angular ranges" in p._check_coordinate_renderers()[0].extra

    def test_axis_labels_require_cartesian_coordinates(self) -> None:
        p = polar_figure()
        renderer = p.line([5, 8], [0, 90])
        with pytest.raises(ValueError, match="Cartesian coordinates"):
            renderer.add_axis_labels()
        assert renderer.attachments == []
        renderer.attachments.append(GlyphAxisLabel())
        assert "Cartesian coordinates" in p._check_coordinate_renderers()[0].extra

    def test_default_source_fields(self) -> None:
        renderer = polar_figure().multi_line(source=ColumnDataSource(dict(radius=[[1, 2]], theta=[[0, 90]])))
        assert (renderer.glyph.radius, renderer.glyph.theta) == (Field("radius"), Field("theta"))

    def test_source_errors_use_public_names(self) -> None:
        with pytest.raises(RuntimeError, match="Expected theta to reference fields"):
            polar_figure().line(radius="r", theta=[90], source=ColumnDataSource(dict(r=[1])))

    def test_public_signature(self) -> None:
        assert list(signature(polar_figure.text).parameters)[:4] == ["self", "radius", "theta", "text"]

    @pytest.mark.parametrize("kwargs", (
        dict(x=[1]), dict(y=[90]), dict(xs=[[1]]), dict(ys=[[90]]),
        dict(x=[1], y=[90], radius=[1], theta=[90]),
    ))
    def test_rejects_cartesian_keywords(self, kwargs) -> None:
        plot = polar_figure()
        renderers = list(plot.renderers)
        with pytest.raises(AttributeError, match="unexpected attribute"):
            plot.line(**kwargs)
        assert plot.renderers == renderers

    @pytest.mark.parametrize("name, field, other", (("radius", "distance", "theta"), ("theta", "bearing", "radius")))
    def test_single_coordinate_uses_other_default(self, name, field, other) -> None:
        source = ColumnDataSource(dict(radius=[1], theta=[90], distance=[2], bearing=[180]))
        renderer = polar_figure().line(source=source, **{name: field})
        assert getattr(renderer.glyph, name) == field
        assert getattr(renderer.glyph, other) == Field(other)


    @pytest.mark.parametrize("method, data", (
        ("line", [1, 2]),
        ("patch", [1, 2]),
        ("text", [1, 2]),
        ("multi_line", [[1, 2]]),
    ))
    def test_native_polar_missing_default_coordinate(self, method, data) -> None:
        plot = polar_figure()
        renderer = getattr(plot, method)(radius=data)
        issues = check_integrity([renderer]).error
        assert any(issue.name == "BAD_COLUMN_NAME" and "theta='theta'" in issue.extra for issue in issues)


    @pytest.mark.parametrize("method, kwargs, missing", (
        ("text", dict(radius=[2], theta=[0]), "text"),
        ("polar_sector", dict(outer_radius=[1], start_angle=[0]), "end_angle"),
    ))
    def test_missing_default_field(self, method, kwargs, missing) -> None:
        renderer = getattr(polar_figure(), method)(**kwargs)
        issues = check_integrity([renderer]).error
        assert any(issue.name == "BAD_COLUMN_NAME" and f"{missing}='{missing}'" in issue.extra for issue in issues)
