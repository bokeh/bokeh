#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

import io
import sys

import pytest

from bokeh.core.diagnostics import (
    DiagnosticsError,
    collecting,
    render,
    report,
    strict,
)
from bokeh.core.properties import Int, String
from bokeh.core.property.exceptions import UnknownPropertyError, ValidationError
from bokeh.document import Document
from bokeh.model import Model
from bokeh.models import Row
from bokeh.plotting import figure


class _Diag(Model):
    value = Int(default=7)
    label = String(default="a")


def test_source_site_of_created_model() -> None:
    line = sys._getframe().f_lineno + 1
    obj = _Diag()
    site = obj._source_site
    assert site is not None
    assert site.filename == __file__
    assert site.span().line == line


def test_source_site_of_set_property() -> None:
    obj = _Diag()
    line = sys._getframe().f_lineno + 1
    obj.value = 10
    assert obj._property_sites is not None
    assert obj._property_sites["value"].span().line == line


def test_raise_mode_adds_note() -> None:
    line = sys._getframe().f_lineno + 2
    with pytest.raises(ValidationError) as excinfo:
        _Diag(label="ok", value="bad")

    [note] = excinfo.value.__notes__
    assert note.splitlines() == [
        "error[invalid-property-value]: invalid value for _Diag.value",
        f"  --> {_display(__file__)}:{line}:27-37",
        "   |",
        f"{line - 1} |     with pytest.raises(ValidationError) as excinfo:",
        f'{line} |         _Diag(label="ok", value="bad")',
        "   |                           ^^^^^^^^^^^",
        "   |",
        "   = expected: a value of type Integral",
        "   = got: 'bad'",
    ]


def test_raise_mode_unknown_property() -> None:
    with pytest.raises(AttributeError) as excinfo:
        _Diag(valeu=1)
    assert isinstance(excinfo.value, UnknownPropertyError)
    assert excinfo.value.suggestions == ["value"]
    assert "= help: did you mean 'value'?" in excinfo.value.__notes__[0]


def test_collect_mode_skips_assignment() -> None:
    with collecting() as diagnostics:
        obj = _Diag(value="bad", label="b")
        obj.label = 10
        obj.valeu = 1

    assert obj.value == 7 # default
    assert obj.label == "b" # previous value
    assert [d.code for d in diagnostics] == ["invalid-property-value", "invalid-property-value", "unknown-property"]
    assert diagnostics[0].labels[0].focus == "value"


def test_collect_mode_deduplicates() -> None:
    with collecting() as diagnostics:
        p = figure()
        p.line([1, 2], [3, 4], line_widht=2) # applied to glyph, nonselection_glyph, muted_glyph, ...
    assert len(diagnostics) == 1


def test_collect_mode_narrows_to_keyword() -> None:
    with collecting() as diagnostics:
        line = sys._getframe().f_lineno + 3
        figure(
            title="t",
            width="wide",
        )
    [diagnostic] = diagnostics
    pad = " " * len(str(line + 1))
    assert render(diagnostic, context=1, width=60).splitlines() == [
        "error[invalid-property-value]: invalid value for figure.width",
        f"{pad}--> {_display(__file__)}:{line}:13-24",
        f"{pad} |",
        f'{line - 1} |             title="t",',
        f'{line} |             width="wide",',
        f"{pad} |             ^^^^^^^^^^^^",
        f"{line + 1} |         )",
        f"{pad} |",
        f"{pad} = expected: either None or a value of type",
        f"{pad}             NonNegative(Int)",
        f"{pad} = got: 'wide'",
    ]


def test_render_without_context() -> None:
    with collecting() as diagnostics:
        line = sys._getframe().f_lineno + 1
        _Diag(value="bad")
    [diagnostic] = diagnostics
    pad = " " * len(str(line))
    assert render(diagnostic, context=0).splitlines()[2:5] == [
        f"{pad} |",
        f'{line} |         _Diag(value="bad")',
        f"{pad} |               ^^^^^^^^^^^",
    ]


def test_strict_raises_in_collect_mode() -> None:
    with collecting() as diagnostics:
        with strict(), pytest.raises(ValidationError):
            _Diag(value="bad")
    assert diagnostics == []


def test_report_raises_group() -> None:
    stream = io.StringIO()
    with collecting():
        _Diag(value="bad")
        with pytest.raises(DiagnosticsError) as excinfo:
            report(stream=stream)
    [exc] = excinfo.value.exceptions
    assert isinstance(exc, ValidationError)
    assert stream.getvalue().endswith("Found 1 error.\n")


def test_validation_issues_are_collected() -> None:
    doc = Document()
    with collecting(hold=True) as diagnostics:
        line = sys._getframe().f_lineno + 1
        doc.add_root(Row())
        doc.validate()
    [diagnostic] = diagnostics
    assert diagnostic.severity == "warning"
    assert diagnostic.code == "W-1002 EMPTY_LAYOUT"
    assert diagnostic.labels[0].site.span().line == line


def test_hold_defers_report() -> None:
    with collecting(hold=True) as diagnostics:
        _Diag(value="bad")
        report() # does nothing
    assert len(diagnostics) == 1


def _display(path: str) -> str:
    from bokeh.core.diagnostics import _display_path
    return _display_path(path)
