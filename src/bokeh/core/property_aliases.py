#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Reusable common property type aliases.

"""

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import Literal, NotRequired, TypedDict

from . import enums
from .property.auto import Auto
from .property.container import Dict, List, Tuple
from .property.either import Either
from .property.enum import Enum
from .property.numeric import Int, NonNegative, Percent
from .property.serialized import NotSerialized
from .property.string import Regex, String
from .property.struct import Optional, Struct
from .property.visual import Image, ImageType

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "Anchor",
    "AngleUnits",
    "AutoAnchor",
    "BorderRadius",
    "CSSClass",
    "CSSVariable",
    "CoordinateUnits",
    "DataImage",
    "GridSpacing",
    "IconLike",
    "Padding",
    "Pixels",
    "SpatialUnits",
    "TextAnchor",
    "TracksSizing",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

type AutoType = Literal["auto"]
type PercentType = float

AngleUnits = NotSerialized(Enum(enums.AngleUnits), default="rad", help="""
The units used for the associated angle property.
""")

CoordinateUnits = NotSerialized(Enum(enums.CoordinateUnits), default="data", help="""
The units used for the associated coordinate property.
""")

SpatialUnits = NotSerialized(Enum(enums.SpatialUnits), default="data", help="""
The units used for the associated distance property.
""")

type CSSVariableType = str
CSSVariable = Regex(r"^--")

type CSSClassType = str
CSSClass = Regex(r"^\.")

type DataImageType = str
DataImage = Regex(r"^\data:image")

type IconLikeType = ImageType | enums.ToolIconType | CSSVariableType | CSSClassType | DataImageType
IconLike = Either(Image, Enum(enums.ToolIcon), CSSVariable, CSSClass, DataImage)

type PixelsType = int
Pixels = NonNegative(Int)

type HAnchorType = enums.AlignType | enums.HAlignType | PercentType
HAnchor = Either(Enum(enums.Align), Enum(enums.HAlign), Percent)

type VAnchorType = enums.AlignType | enums.VAlignType | PercentType
VAnchor = Either(Enum(enums.Align), Enum(enums.VAlign), Percent)

type AnchorType = enums.AnchorType | tuple[HAnchorType, VAnchorType]
Anchor = (
    Either(
        Enum(enums.Anchor),
        Tuple(HAnchor, VAnchor),
    )
)

type AutoAnchorType = AutoType | enums.AnchorType | tuple[AutoType | HAnchorType, AutoType | VAnchorType]
AutoAnchor = (
    Either(
        Auto,
        Enum(enums.Anchor),
        Tuple(Either(Auto, HAnchor), Either(Auto, VAnchor)),
    )
)

type TextAnchorType = AnchorType | AutoType
TextAnchor = Either(Anchor, Auto)

class XYType[T](TypedDict):
    x: NotRequired[T]
    y: NotRequired[T]

class LRTBType[T](TypedDict):
    left: NotRequired[T]
    right: NotRequired[T]
    top: NotRequired[T]
    bottom: NotRequired[T]

class CornersType[T](TypedDict):
    top_left: NotRequired[T]
    top_right: NotRequired[T]
    bottom_right: NotRequired[T]
    bottom_left: NotRequired[T]

type BorderRadiusType = (
    PixelsType |
    tuple[PixelsType, PixelsType, PixelsType, PixelsType] |
    CornersType[PixelsType]
)
BorderRadius = (
    Either(
        Pixels,
        Tuple(Pixels, Pixels, Pixels, Pixels),
        Struct[CornersType[PixelsType]](
            top_left=Optional(Pixels),
            top_right=Optional(Pixels),
            bottom_right=Optional(Pixels),
            bottom_left=Optional(Pixels),
        ),
    )
)

type PaddingType = (
    PixelsType |
    tuple[PixelsType, PixelsType] |
    tuple[PixelsType, PixelsType, PixelsType, PixelsType] |
    XYType[PixelsType] |
    LRTBType[PixelsType]
)
Padding = (
    Either(
        Pixels,
        Tuple(Pixels, Pixels),
        Struct[XYType[PixelsType]](
            x=Optional(Pixels),
            y=Optional(Pixels),
        ),
        Tuple(Pixels, Pixels, Pixels, Pixels),
        Struct[LRTBType[PixelsType]](
            left=Optional(Pixels),
            right=Optional(Pixels),
            top=Optional(Pixels),
            bottom=Optional(Pixels),
        ),
    )
)

type GridSpacingType = PixelsType | tuple[PixelsType, PixelsType]
GridSpacing = Either(Pixels, Tuple(Pixels, Pixels))

type TrackAlignType = Literal["start", "center", "end", "auto"]
TrackAlign = Enum[TrackAlignType]("start", "center", "end", "auto")

# CSS length, percentage, flex, max-content, min-content, auto, etc.
# See https://developer.mozilla.org/en-US/docs/Web/CSS/grid-template-columns.
type TrackSizeType = str
TrackSize = String()

class FullTrackSizeType(TypedDict):
    size: NotRequired[TrackSizeType]
    align: NotRequired[TrackAlignType]

type TrackSizingType = TrackSizeType | FullTrackSizeType
TrackSizing = Either(TrackSize, Struct[FullTrackSizeType](size=Optional(TrackSize), align=Optional(TrackAlign)))

type TracksSizingType = TrackSizingType | list[TrackSizingType] | dict[int, TrackSizingType]
TracksSizing = Either(TrackSizing, List(TrackSizing), Dict(Int, TrackSizing))

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
