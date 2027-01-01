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
from inspect import Parameter, signature
from unittest import mock

import pytest

from bokeh.models import (
    GlyphRenderer,
    IndexedSubset,
    Marker,
    PolarLine,
    PolarMultiLine,
    PolarSector,
    PolarText,
)
from bokeh.plotting import figure
from bokeh.plotting._docstring import generate_docstring
from bokeh.plotting._renderer import RENDERER_ARGS

# Module under test
import bokeh.plotting._decorators as bpd # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------


# TODO: ideally, the list of arguments should be received directly from
# GlyphRenderer, but such case requires a system that would be able to generate
# acceptable values for parameters
_renderer_args_values = dict(
    name=[None, "", "test name"],
    theme_role=[None, "forecast"],
    coordinates=[None, None],
    x_range_name=[None, "", "x range"],
    y_range_name=[None, "", "y range"],
    level=[None, "overlay"],
    view=[None, IndexedSubset()],
    visible=[None, False, True],
    muted=[None, False, True],
)
@pytest.mark.parametrize('arg,values', [(arg, _renderer_args_values[arg]) for arg in RENDERER_ARGS])
def test__glyph_receives_renderer_arg(arg, values) -> None:
    for value in values:
        with mock.patch('bokeh.plotting._renderer.GlyphRenderer', autospec=True) as gr_mock:
            def foo(**kw): pass
            fn = bpd.glyph_method(Marker)(foo)
            fn(figure(), x=0, y=0, **{arg: value})
            _, kwargs = gr_mock.call_args
            assert arg in kwargs and kwargs[arg] == value


class Test_glyph_method:
    @pytest.mark.parametrize("glyphclass", (Marker, PolarLine))
    def test_keeps_metadata(self, glyphclass) -> None:
        def foo(**kw) -> GlyphRenderer:
            """Extra glyph documentation."""

        fn = bpd.glyph_method(glyphclass)(foo)
        expected_doc = generate_docstring(glyphclass, glyphclass.parameters(), foo.__doc__)
        assert fn.__name__ == foo.__name__
        assert fn.__doc__ == expected_doc
        assert signature(fn).return_annotation == signature(foo).return_annotation
        params = signature(fn).parameters.values()
        assert tuple(p.name for p in params if p.name != "self" and p.kind == Parameter.POSITIONAL_OR_KEYWORD) == glyphclass._args

    @pytest.mark.parametrize("glyphclass, args, expected", (
        (Marker, ([1], [2]), dict(x=[1], y=[2])),
        (PolarLine, ([1], [90]), dict(radius=[1], theta=[90])),
        (PolarMultiLine, ([[1]], [[90]]), dict(radius=[[1]], theta=[[90]])),
        (PolarSector, (0, 2, 350, 370), dict(inner_radius=0, outer_radius=2, start_angle=350, end_angle=370)),
    ))
    def test_positional_arguments(self, glyphclass, args, expected) -> None:
        def foo(**kwargs): pass
        fn = bpd.glyph_method(glyphclass)(foo)
        plot = figure()
        with mock.patch.object(bpd, "create_renderer") as create:
            result = fn(plot, *args, line_color="navy")
        create.assert_called_once_with(glyphclass, plot, implicit_source=None, **expected, line_color="navy")
        assert result is create.return_value

    @pytest.mark.parametrize("glyphclass, args, kwargs, name", (
        (Marker, ([1], [2]), dict(x=[3]), "x"),
        (Marker, ([1], [2]), dict(y=[3]), "y"),
        (Marker, ([1], [2], 8), dict(size=12), "size"),
        (PolarLine, ([1], [90]), dict(radius=[2]), "radius"),
        (PolarLine, ([1], [90]), dict(theta=[180]), "theta"),
        (PolarText, ([1], [90], ["A"]), dict(text=["B"]), "text"),
    ))
    def test_rejects_duplicate_arguments(self, glyphclass, args, kwargs, name) -> None:
        def foo(**kwargs): pass
        preprocess = mock.Mock()
        fn = bpd.glyph_method(glyphclass, preprocess=preprocess)(foo)
        with mock.patch.object(bpd, "create_renderer") as create:
            with pytest.raises(TypeError, match=f"multiple values for argument {name!r}"):
                fn(figure(), *args, **kwargs)
        preprocess.assert_not_called()
        create.assert_not_called()

    def test_preprocess(self) -> None:
        def foo(**kwargs): pass

        def preprocess(kwargs):
            assert kwargs == dict(radius=[1], theta=[90], color="navy")
            kwargs["line_color"] = kwargs.pop("color")

        fn = bpd.glyph_method(PolarLine, preprocess=preprocess)(foo)
        plot = figure()
        with mock.patch.object(bpd, "create_renderer") as create:
            fn(plot, [1], [90], color="navy")
        create.assert_called_once_with(PolarLine, plot, implicit_source=None, radius=[1], theta=[90], line_color="navy")


@pytest.mark.parametrize("doc", [
    "First paragraph.\n\nSecond paragraph.",
    "\n    First paragraph.\n\n    Second paragraph.\n",
])
def test_glyph_docstring_parameter_indentation(doc: str) -> None:
    param = Parameter("value", kind=Parameter.KEYWORD_ONLY)
    generated = generate_docstring(Marker, [(param, "str", doc)], None)

    assert """\
Keyword args:
    value (str):
        First paragraph.

        Second paragraph.
""" in generated


#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------
