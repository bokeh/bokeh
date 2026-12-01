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
import pytest

from bokeh.core.validation.check import check_integrity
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
from bokeh.core.enums import CorrectionPolicyType

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_ticker_accepts_number_sequences() -> None:
    a = bma.Axis(ticker=[-10, 0, 10, 20.7])
    assert isinstance(a.ticker, FixedTicker)
    assert a.ticker.ticks == [-10, 0, 10, 20.7]

    a = bma.Axis()
    a.ticker = [-10, 0, 10, 20.7]
    assert isinstance(a.ticker, FixedTicker)
    assert a.ticker.ticks == [-10, 0, 10, 20.7]

@pytest.mark.parametrize("axis_type", [bma.RadialAxis, bma.AngularAxis])
def test_polar_ticker_accepts_number_sequences(axis_type) -> None:
    axis = axis_type(ticker=[0, 5, 10.5])
    assert isinstance(axis.ticker, FixedTicker)
    assert axis.ticker.ticks == [0, 5, 10.5]
    axis.ticker = (0, 15, 30)
    assert isinstance(axis.ticker, FixedTicker)
    assert axis.ticker.ticks == (0, 15, 30)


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

def test_label_box_visuals_are_disabled_by_default() -> None:
    a = bma.LinearAxis()
    for prefix in ["major_label_", "axis_label_"]:
        assert getattr(a, f"{prefix}padding") == 0
        assert getattr(a, f"{prefix}border_radius") == 0
        assert getattr(a, f"{prefix}background_fill_color") is None
        assert getattr(a, f"{prefix}background_hatch_pattern") is None
        assert getattr(a, f"{prefix}border_line_color") is None

def test_hover_visuals_are_disabled_by_default() -> None:
    a = bma.LinearAxis()
    for name in [
        "hover_axis_line_color",
        "hover_major_tick_line_color",
        "hover_minor_tick_line_color",
        "hover_major_label_text_color",
        "hover_major_label_background_fill_color",
        "hover_major_label_border_line_color",
        "hover_axis_label_text_color",
        "hover_axis_label_background_fill_color",
        "hover_axis_label_border_line_color",
        "hover_background_fill_color",
    ]:
        assert getattr(a, name) is None, name

def test_hover_label_text_defaults_match_regular_visuals() -> None:
    a = bma.LinearAxis()
    for prefix in ["major_label_", "axis_label_"]:
        for name in ["font_size", "font_style", "align", "baseline"]:
            hover = getattr(a, f"hover_{prefix}text_{name}")
            assert hover == getattr(a, f"{prefix}text_{name}"), f"{prefix}{name}"

@pytest.mark.parametrize("correction_policy",  ["auto", "always", "never"])
def test_axis_accepts_axis_label_correction_policy(correction_policy: CorrectionPolicyType) -> None:
    a = bma.Axis(axis_label_correction_policy=correction_policy)
    assert isinstance(a.axis_label_correction_policy, str)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("axis_type", [bma.RadialAxis, bma.AngularAxis])
def test_polar_axis_dimension_is_not_configurable(axis_type) -> None:
    with pytest.raises(AttributeError, match="dimension"):
        axis_type(dimension="radial")


def test_radial_axis_rejects_angular_configuration() -> None:
    with pytest.raises(AttributeError, match="wrap_labels"):
        bma.RadialAxis(wrap_labels=True)
