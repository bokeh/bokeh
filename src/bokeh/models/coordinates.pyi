#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import Unpack

from ..core.enums import AngleUnitsType, CardinalDirectionType, DirectionType
from ..model.model import Model, _ModelInit
from .ranges import Range
from .scales import Scale

class PlotMapping(Model):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ModelInit]) -> None: ...

    @property
    @abstractmethod
    def is_separable(self) -> bool: ...

class CartesianMapping(PlotMapping):
    def __init__(self, **kwargs: Unpack[_ModelInit]) -> None: ...

    @property
    def is_separable(self) -> bool: ...

class _CoordinateMappingInit(_ModelInit, total=False):
    x_source: Range
    y_source: Range
    x_scale: Scale
    y_scale: Scale
    x_target: Range
    y_target: Range

class CoordinateMapping(Model):
    def __init__(self, **kwargs: Unpack[_CoordinateMappingInit]) -> None: ...

    def get_mapping(self, parent: PlotMapping) -> PlotMapping: ...

    x_source: Range = ...
    y_source: Range = ...
    x_scale: Scale = ...
    y_scale: Scale = ...
    x_target: Range = ...
    y_target: Range = ...

class _PolarMappingInit(_ModelInit, total=False):
    angle_units: AngleUnitsType
    zero_angle: CardinalDirectionType | float
    direction: DirectionType
    padding: float

class PolarMapping(PlotMapping):
    def __init__(self, **kwargs: Unpack[_PolarMappingInit]) -> None: ...

    @property
    def is_separable(self) -> bool: ...
    angle_units: AngleUnitsType = ...
    zero_angle: CardinalDirectionType | float = ...
    direction: DirectionType = ...
    padding: float = ...
