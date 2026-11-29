#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

# NOTE:
#
# This file is meant only for type-checking with mypy. Thus "test" functions
# are prefixed with `mypy_test_` instead of the regular `test_`. Attempting
# to run this test file with pytest with `mypy_` removed will result in
# inevitable errors, e.g.:
#
#   TypeError: type 'GlyphRenderer' is not subscriptable
#
# This may get resolved as typing in Python matures. However, there is no
# need to value test anything in this file, because that's already done
# elsewhere.

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations # isort:skip

import pytest ; pytest

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Literal, assert_type

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt
    import pandas as pd

# Bokeh imports
from bokeh.core.properties import field
from bokeh.document import Document
from bokeh.io import curdoc
from bokeh.models import FactorRange
from bokeh.models.annotations import LegendItem
from bokeh.plotting import figure

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def mypy_test_curdoc() -> None:
    assert_type(curdoc(), Document)

def mypy_test_glyph_coordinates(labels: npt.NDArray[np.str_]) -> None:
    p = figure(x_range=FactorRange(factors=["A", "B"]))
    p.segment(x0=["A", "B"], y0=[1, 2], x1=["A", "B"], y1=[3, 4])
    p.scatter(x=labels, y=[1, 2])
    p.multi_line(xs=[labels], ys=[[1, 2]])

    pairs = [("2025", "Q1"), ("2025", "Q2")]
    triples = [("2025", "Q1", "Jan"), ("2025", "Q1", "Feb")]
    p = figure(x_range=FactorRange(factors=pairs), y_range=FactorRange(factors=triples))
    p.scatter(x=pairs, y=triples)
    p.square(x=pairs, y=triples)
    p.segment(x0=pairs, y0=triples, x1=pairs, y1=triples)
    p.multi_line(xs=[pairs], ys=[triples])
    p.patches(xs=[pairs], ys=[triples])

    p = figure()
    p.scatter(x=[datetime(2025, 1, 1)], y=[timedelta(hours=1)])
    p.scatter(x="x", y=field("y"), source={"x": [1], "y": [2]})

    # Strict mypy reports unused ignores if these invalid arguments start passing.
    four_levels = [("a", "b", "c", "d")]
    p.scatter(x=four_levels, y=[1])  # type: ignore[arg-type]
    p.hex_tile(q=[0, 1], r=[0, 1], scale=pairs)  # type: ignore[arg-type]
    p.text(x="x", y="y", text="labels", text_line_height=triples)  # type: ignore[arg-type]

def mypy_test_figure_list_attr_splat() -> None:
    p = figure()
    p.scatter([1, 2, 3], [1, 2, 3], legend_label="scatter")

    assert_type(p.axis.dimension, Literal[0, 1, "auto"])
    assert_type(p.xaxis.dimension, Literal[0, 1, "auto"])
    assert_type(p.yaxis.dimension, Literal[0, 1, "auto"])

    assert_type(p.grid.dimension, Literal[0, 1])
    assert_type(p.xgrid.dimension, Literal[0, 1])
    assert_type(p.ygrid.dimension, Literal[0, 1])

    assert_type(p.legend.items, list[LegendItem])
    assert_type(p.hover.show_arrow, bool)

def mypy_test_stack_methods(
    array_stackers: npt.NDArray[np.str_],
    index_stackers: pd.Index[str],
) -> None:
    p = figure()
    p.harea_stack(array_stackers)
    p.varea_stack(index_stackers)
    p.hbar_stack(array_stackers)
    p.vbar_stack(index_stackers)
    p.hline_stack(array_stackers)
    p.vline_stack(index_stackers)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
