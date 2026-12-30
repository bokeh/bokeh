#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

from math import inf, nan

import pytest

from bokeh.models.widgets.inputs import NumericInput, Spinner


@pytest.mark.parametrize("value", [nan, inf, -inf])
def test_numeric_input_rejects_nonfinite_values(value: float) -> None:
    for name in ("value", "low", "high"):
        with pytest.raises(ValueError):
            NumericInput(**{name: value})


@pytest.mark.parametrize("value", [nan, inf, -inf])
def test_spinner_rejects_nonfinite_settings(value: float) -> None:
    for name in ("step", "page_step_multiplier", "wheel_wait"):
        with pytest.raises(ValueError):
            Spinner(**{name: value})
