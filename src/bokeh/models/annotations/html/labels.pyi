#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Unpack

from ...._specs import AngleSpec, NullStringSpec, NumberSpec
from ...._types import (
    Angle,
    CoordinateLike,
)
from ....core.enums import (
    AngleUnitsType as AngleUnits,
    CoordinateUnitsType as CoordinateUnits,
)
from ....core.property_aliases import (
    BorderRadiusType as BorderRadius,
    PaddingType as Padding,
)
from ....core.property_mixins import (
    BackgroundFillProps,
    BorderLineProps,
    ScalarBackgroundFillProps,
    ScalarBackgroundHatchProps,
    ScalarBorderLineProps,
    ScalarTextProps,
    _BackgroundFillPropsInit,
    _BorderLinePropsInit,
    _ScalarBackgroundFillPropsInit,
    _ScalarBackgroundHatchPropsInit,
    _ScalarBorderLinePropsInit,
    _ScalarTextPropsInit,
)
from ..annotation import DataAnnotation, _DataAnnotationInit
from .html_annotation import HTMLAnnotation, _HTMLAnnotationInit

class _HTMLTextAnnotationInit(_HTMLAnnotationInit, _ScalarBackgroundFillPropsInit, _ScalarBackgroundHatchPropsInit, _ScalarBorderLinePropsInit, total=False):
    padding: Padding
    border_radius: BorderRadius

class HTMLTextAnnotation(HTMLAnnotation, ScalarBackgroundFillProps, ScalarBackgroundHatchProps, ScalarBorderLineProps):
    def __init__(self, **kwargs: Unpack[_HTMLTextAnnotationInit]) -> None: ...

    padding: Padding = ...
    border_radius: BorderRadius = ...

class _HTMLLabelInit(_HTMLTextAnnotationInit, _ScalarTextPropsInit, total=False):
    x: CoordinateLike
    x_units: CoordinateUnits
    y: CoordinateLike
    y_units: CoordinateUnits
    text: str
    angle: Angle
    angle_units: AngleUnits
    x_offset: float
    y_offset: float

class HTMLLabel(HTMLTextAnnotation, ScalarTextProps):
    def __init__(self, **kwargs: Unpack[_HTMLLabelInit]) -> None: ...

    x: CoordinateLike = ...
    x_units: CoordinateUnits = ...
    y: CoordinateLike = ...
    y_units: CoordinateUnits = ...
    text: str = ...
    angle: Angle = ...
    angle_units: AngleUnits = ...
    x_offset: float = ...
    y_offset: float = ...

class _HTMLLabelSetInit(_HTMLAnnotationInit, _DataAnnotationInit, _BackgroundFillPropsInit, _BorderLinePropsInit, total=False):
    x: NumberSpec
    x_units: CoordinateUnits
    y: NumberSpec
    y_units: CoordinateUnits
    text: NullStringSpec
    angle: AngleSpec
    x_offset: NumberSpec
    y_offset: NumberSpec

class HTMLLabelSet(HTMLAnnotation, DataAnnotation, BackgroundFillProps, BorderLineProps):
    def __init__(self, **kwargs: Unpack[_HTMLLabelSetInit]) -> None: ...

    x: NumberSpec = ...
    x_units: CoordinateUnits = ...
    y: NumberSpec = ...
    y_units: CoordinateUnits = ...
    text: NullStringSpec = ...
    angle: AngleSpec = ...
    x_offset: NumberSpec = ...
    y_offset: NumberSpec = ...
