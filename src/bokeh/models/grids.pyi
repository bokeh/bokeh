#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Literal, Sequence, Unpack

from ..core.enums import AutoType as Auto
from ..core.property_mixins import (
    ScalarBandFillProps,
    ScalarBandHatchProps,
    ScalarGridLineProps,
    ScalarHoverBandFillProps,
    ScalarHoverBandHatchProps,
    ScalarHoverGridLineProps,
    ScalarHoverMinorGridLineProps,
    ScalarMinorGridLineProps,
    _ScalarBandFillPropsInit,
    _ScalarBandHatchPropsInit,
    _ScalarGridLinePropsInit,
    _ScalarHoverBandFillPropsInit,
    _ScalarHoverBandHatchPropsInit,
    _ScalarHoverGridLinePropsInit,
    _ScalarHoverMinorGridLinePropsInit,
    _ScalarMinorGridLinePropsInit,
)
from .axes import Axis, PolarAxis
from .renderers.renderer import GuideRenderer, _GuideRendererInit
from .tickers import Ticker

class _GridInit(_GuideRendererInit, _ScalarGridLinePropsInit, _ScalarMinorGridLinePropsInit, _ScalarBandFillPropsInit,
        _ScalarBandHatchPropsInit, _ScalarHoverGridLinePropsInit, _ScalarHoverMinorGridLinePropsInit,
        _ScalarHoverBandFillPropsInit, _ScalarHoverBandHatchPropsInit, total=False):
    dimension: Literal[0, 1]
    bounds: Auto | tuple[float, float]
    cross_bounds: Auto | tuple[float, float]
    axis: Axis | None
    ticker: Ticker | Sequence[float] | None

class Grid(GuideRenderer, ScalarGridLineProps, ScalarMinorGridLineProps, ScalarBandFillProps, ScalarBandHatchProps,
        ScalarHoverGridLineProps, ScalarHoverMinorGridLineProps, ScalarHoverBandFillProps, ScalarHoverBandHatchProps):
    def __init__(self, **kwargs: Unpack[_GridInit]) -> None: ...

    dimension: Literal[0, 1] = ...
    bounds: Auto | tuple[float, float] = ...
    cross_bounds: Auto | tuple[float, float] = ...
    axis: Axis | None = ...

    @property
    def ticker(self) -> Ticker | None: ...
    @ticker.setter
    def ticker(self, ticker: Ticker | Sequence[float] | None) -> None: ...

class _PolarGridInit(_GuideRendererInit, _ScalarGridLinePropsInit, total=False):
    axis: PolarAxis

class PolarGrid(GuideRenderer, ScalarGridLineProps):
    def __init__(self, **kwargs: Unpack[_PolarGridInit]) -> None: ...

    axis: PolarAxis = ...
