#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import TypedDict, Unpack

from .._specs import NumberSpec
from .._types import NonNegative
from ..core.has_props import HasProps
from ..core.property.bases import Property
from ..model.model import Model, _ModelInit
from .coordinates import PlotMapping
from .graphics import PathPlacement
from .sources import IndexedDataSource

class _GlyphInit(_ModelInit, total=False):
    ...

class Glyph(Model):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_GlyphInit]) -> None: ...

    def coordinate_error(self, mapping: PlotMapping) -> str | None: ...

    @classmethod
    def check_source(cls, source: IndexedDataSource) -> None: ...

class _XYGlyphInit(_GlyphInit, total=False):
    ...

class XYGlyph(Glyph):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_XYGlyphInit]) -> None: ...

    x: Property[NumberSpec] = ...
    y: Property[NumberSpec] = ...

class _RThetaGlyphInit(_GlyphInit, total=False):
    ...

class RThetaGlyph(Glyph):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_RThetaGlyphInit]) -> None: ...

class _RadialGlyphInit(_XYGlyphInit, total=False):
    ...

class RadialGlyph(XYGlyph):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_RadialGlyphInit]) -> None: ...

class ConnectedGlyph(Glyph):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_GlyphInit]) -> None: ...

class _LineGlyphInit(TypedDict, total=False):
    ...

class LineGlyph(HasProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_LineGlyphInit]) -> None: ...

class _FillGlyphInit(TypedDict, total=False):
    ...

class FillGlyph(HasProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_FillGlyphInit]) -> None: ...

class _TextGlyphInit(TypedDict, total=False):
    ...

class TextGlyph(HasProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_TextGlyphInit]) -> None: ...

class _HatchGlyphInit(TypedDict, total=False):
    ...

class HatchGlyph(HasProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_HatchGlyphInit]) -> None: ...

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------

class SupportsPathMarkingInit(TypedDict, total=False):
    path_markings: list[PathPlacement]

class SupportsPathMarking(HasProps):
    path_markings: list[PathPlacement] = ...

class SupportsHitDilation(HasProps):
    hit_dilation: NonNegative[float] = ...

class SupportsStrokeHitDilation(SupportsHitDilation): ...

def require_polar_mapping(glyph: Glyph, mapping: PlotMapping) -> str | None: ...
