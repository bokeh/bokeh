# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------

# -----------------------------------------------------------------------------
# Boilerplate
# -----------------------------------------------------------------------------
from __future__ import annotations

# -----------------------------------------------------------------------------
# Imports
# -----------------------------------------------------------------------------
from math import inf, nan

import numpy as np
import pytest

from bokeh.document import Document

from _util_models import check_properties_existence

# Module under test
import bokeh.models.tickers as bmt  # isort:skip

# -----------------------------------------------------------------------------
# Setup
# -----------------------------------------------------------------------------

# -----------------------------------------------------------------------------
# General API
# -----------------------------------------------------------------------------


class Test_ContinousTicker:
    valid_tick_numbers = [0, 1, 5]
    invalid_tick_numbers = [-1, 1.0]

    def test_basic(self) -> None:
        t = bmt.ContinuousTicker()
        check_properties_existence(t, ["num_minor_ticks", "desired_num_ticks"])

    def test_init_with_no_argument(self) -> None:
        t = bmt.ContinuousTicker()
        assert t.num_minor_ticks == 5
        assert t.desired_num_ticks == 6

    def test_valid_num_minor_tick_number(self) -> None:
        for tick_number in self.valid_tick_numbers:
            t = bmt.ContinuousTicker(num_minor_ticks=tick_number)
            t.num_minor_ticks = tick_number + 1

    def test_valid_desired_tick_number(self) -> None:
        for tick_number in self.valid_tick_numbers:
            t = bmt.ContinuousTicker(desired_num_ticks=tick_number)
            t.desired_num_ticks = tick_number + 1

    def test_invalid_num_minor_tick_number(self) -> None:
        for tick_number in self.invalid_tick_numbers:
            with pytest.raises(ValueError):
                bmt.ContinuousTicker(num_minor_ticks=tick_number)

            t = bmt.ContinuousTicker()
            with pytest.raises(ValueError):
                t.num_minor_ticks = tick_number

    def test_invalid_desired_tick_number(self) -> None:
        for tick_number in self.invalid_tick_numbers:
            with pytest.raises(ValueError):
                bmt.ContinuousTicker(desired_num_ticks=tick_number)

            t = bmt.ContinuousTicker()
            with pytest.raises(ValueError):
                t.desired_num_ticks = tick_number


class Test_ScaledTicker:

    @pytest.mark.parametrize("value", [nan, inf, -inf])
    def test_nonfinite_scale_or_origin(self, value: float) -> None:
        with pytest.raises(ValueError):
            bmt.ScaledTicker(scale=value)
        with pytest.raises(ValueError):
            bmt.ScaledTicker(origin=value)

    def test_defaults(self) -> None:
        ticker = bmt.ScaledTicker()
        assert ticker.scale == 1.0
        assert ticker.origin == 0.0
        assert isinstance(ticker.ticker, bmt.BasicTicker)

    def test_default_ticker_is_not_shared(self) -> None:
        assert bmt.ScaledTicker().ticker is not bmt.ScaledTicker().ticker

    @pytest.mark.parametrize("scale", [0, 0.0, -1, -1.0])
    def test_invalid_scale(self, scale: float) -> None:
        with pytest.raises(ValueError):
            bmt.ScaledTicker(scale=scale)


class Test_SingleIntervalTicker:

    def test_rejects_nat_interval(self) -> None:
        with pytest.raises(ValueError, match="finite real number"):
            bmt.SingleIntervalTicker(interval=np.timedelta64("NaT", "ms"))

    @pytest.mark.parametrize("interval", [np.timedelta64(250, "ms"), 250.0])
    def test_finite_interval_roundtrip(self, interval: np.timedelta64 | float) -> None:
        doc = Document()
        doc.add_root(bmt.SingleIntervalTicker(interval=interval))

        assert doc.to_json().content["roots"][0]["interval"] == 250.0
        [restored] = Document.from_json(doc.to_json()).roots
        assert restored.interval == 250.0


# -----------------------------------------------------------------------------
# Dev API
# -----------------------------------------------------------------------------

# -----------------------------------------------------------------------------
# Private API
# -----------------------------------------------------------------------------

# -----------------------------------------------------------------------------
# Code
# -----------------------------------------------------------------------------
