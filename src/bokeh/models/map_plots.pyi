#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import Unpack

from .._types import JSON, Bytes
from ..core.enums import MapTypeType as MapType
from ..inits import ModelInit as _ModelInit
from ..model.model import Model
from .plots import XYPlot, _XYPlotInit

class _MapOptionsInit(_ModelInit, total=False):
    lat: float
    lng: float
    zoom: int

class MapOptions(Model):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_MapOptionsInit]) -> None: ...

    lat: float = ...
    lng: float = ...
    zoom: int = ...

class _MapPlotInit(_XYPlotInit, total=False):
    ...

class MapPlot(XYPlot):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_MapPlotInit]) -> None: ...

class _GMapOptionsInit(_MapOptionsInit, total=False):
    map_type: MapType
    scale_control: bool
    styles: JSON | None
    tilt: int

class GMapOptions(MapOptions):
    def __init__(self, **kwargs: Unpack[_GMapOptionsInit]) -> None: ...

    map_type: MapType = ...
    scale_control: bool = ...
    styles: JSON | None = ...
    tilt: int = ...

class _GMapPlotInit(_MapPlotInit, total=False):
    map_options: GMapOptions
    api_key: Bytes | str
    api_version: str

class GMapPlot(MapPlot):
    def __init__(self, **kwargs: Unpack[_GMapPlotInit]) -> None: ...

    map_options: GMapOptions = ...

    @property
    def api_key(self) -> Bytes: ...
    @api_key.setter
    def api_key(self, api_key: Bytes | str) -> None: ...

    api_version: str = ...
