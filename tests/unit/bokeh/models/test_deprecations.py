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

# Standard library imports
import warnings
from contextlib import nullcontext

# Bokeh imports
from bokeh.models import Canvas, DataCube, Plot
from bokeh.util.warnings import BokehDeprecationWarning

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def plot_warning(model):
    if model is Plot:
        return pytest.warns(BokehDeprecationWarning, match="Direct Plot")
    return nullcontext()

@pytest.mark.parametrize("model", [Canvas, Plot])
def test_hidpi_default_does_not_warn(model) -> None:
    with warnings.catch_warnings():
        warnings.simplefilter("error", BokehDeprecationWarning)
        with plot_warning(model):
            model()

@pytest.mark.parametrize("model", [Canvas, Plot])
def test_hidpi_constructor_warns(model) -> None:
    with pytest.warns(BokehDeprecationWarning) as caught:
        model(hidpi=False)
    assert f"{model.__name__}.hidpi is deprecated" in str(caught[-1].message)
    if model is Plot:
        assert len(caught) == 2
        assert "Direct Plot" in str(caught[0].message)

@pytest.mark.parametrize("model", [Canvas, Plot])
def test_hidpi_assignment_warns(model) -> None:
    with plot_warning(model):
        obj = model()

    with pytest.warns(BokehDeprecationWarning, match=rf"{model.__name__}\.hidpi is deprecated"):
        obj.hidpi = False

def test_data_cube_deprecated() -> None:
    with pytest.warns(BokehDeprecationWarning, match="DataCube is deprecated and will be removed in Bokeh 4.0"):
        DataCube()

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
