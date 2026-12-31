#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations # isort:skip

import pytest ; pytest

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Bokeh imports
from bokeh.core.enums import CorrectionPolicyType
from bokeh.core.validation.check import check_integrity
from bokeh.document import Document
from bokeh.models import (
    BasicTicker,
    FixedTicker,
    MathText,
    PlainText,
    ScaledTickFormatter,
    TeX,
)

# Module under test
import bokeh.models.axes as bma # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("axis_type", [bma.LinearAxis, bma.LogAxis, bma.CategoricalAxis])
def test_axis_label_correction_default(axis_type: type[bma.Axis]) -> None:
    axis = axis_type()
    assert axis.axis_label_correction_policy == "always"
    with pytest.raises(ValueError, match="axis_label_correction_policy"):
        axis.update(axis_label_correction_policy="sometimes")

@pytest.mark.parametrize("policy", ["auto", "always", "never"])
def test_axis_label_correction_roundtrip(policy: CorrectionPolicyType) -> None:
    axis = bma.LinearAxis(axis_label_correction_policy=policy)
    doc = Document()
    doc.add_root(axis)
    data = doc.to_json(deferred=False)
    if policy != "always":
        assert data["roots"][0]["attributes"]["axis_label_correction_policy"] == policy
    [copy] = Document.from_json(data).roots
    assert isinstance(copy, bma.LinearAxis)
    assert copy.axis_label_correction_policy == policy

def test_ticker_accepts_number_sequences() -> None:
    a = bma.Axis(ticker=[-10, 0, 10, 20.7])
    assert isinstance(a.ticker, FixedTicker)
    assert a.ticker.ticks == [-10, 0, 10, 20.7]

    a = bma.Axis()
    a.ticker = [-10, 0, 10, 20.7]
    assert isinstance(a.ticker, FixedTicker)
    assert a.ticker.ticks == [-10, 0, 10, 20.7]

def test_scaled_tick_formatter_accepts_unscaled_axis_ticker() -> None:
    axis = bma.LinearAxis(ticker=BasicTicker(), formatter=ScaledTickFormatter(unit="u"))

    assert check_integrity([axis]).warning == []

def test_axis_label_with_delimiters_do_not_convert_to_math_text_model() -> None:
    a = bma.Axis(axis_label=r"$$\sin(x+1)$$")
    assert isinstance(a.axis_label, str)
    assert a.axis_label == r"$$\sin(x+1)$$"

def test_axis_label_accepts_math_text_with_declaration() -> None:
    a = bma.Axis(axis_label=TeX(text=r"\sin(x+2)"))
    assert isinstance(a.axis_label, MathText)
    assert a.axis_label.text == r"\sin(x+2)"

def test_axis_label_accepts_math_text_with_declaration_and_dollar_signs() -> None:
    a = bma.Axis(axis_label=TeX(text=r"$\sin(x+3)$"))
    assert isinstance(a.axis_label, MathText)
    assert a.axis_label.text == r"$\sin(x+3)$"

def test_axis_label_accepts_math_text_with_constructor_arg() -> None:
    a = bma.Axis(axis_label=TeX(r"\sin(x+4)"))
    assert isinstance(a.axis_label, MathText)
    assert a.axis_label.text == r"\sin(x+4)"

def test_axis_label_accepts_math_text_with_constructor_arg_and_dollar_signs() -> None:
    a = bma.Axis(axis_label=TeX(r"$\sin(x+4)$"))
    assert isinstance(a.axis_label, MathText)
    assert a.axis_label.text == r"$\sin(x+4)$"

def test_axis_label_accepts_string_with_dollar_signs() -> None:
    a = bma.Axis(axis_label=PlainText(r"$\sin(x+6)$"))
    assert isinstance(a.axis_label, PlainText)
    assert a.axis_label.text == r"$\sin(x+6)$"

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
