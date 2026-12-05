#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Type aliases of values of Bokeh's data specifications (|DataSpec|).

``SpecValue[GetValue, SetValue]`` is the type of values of data spec properties
and ``SpecInput[SetValue, Units]`` is the type of values that can be assigned
to them. ``*Spec`` aliases are ``SpecInput`` of their respective value types
and ``*Arg`` aliases additionally accept vectors of values, as glyph methods
of ``figure`` do.

These aliases are evaluated lazily, so they can refer to models without
importing them at runtime.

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

from typing import (
    TYPE_CHECKING,
    Never,
    NotRequired,
    TypedDict,
)

if TYPE_CHECKING:
    from collections.abc import Sequence

    import numpy as np
    import numpy.typing as npt

    from ._types import (
        Color,
        Datetime,
        FontSize,
        FontStyle,
        NonNegative,
        TimeDelta,
    )
    from .core.enums import (
        AngleUnitsType as AngleUnits,
        CoordinateUnitsType as CoordinateUnits,
        HatchPatternAbbreviationType as HatchPatternAbbreviation,
        HatchPatternType as HatchPattern,
        LineCapType as LineCap,
        LineJoinType as LineJoin,
        MarkerTypeType as MarkerType,
        OutlineShapeNameType as OutlineShapeName,
        SpatialUnitsType as SpatialUnits,
        TextAlignType as TextAlign,
        TextBaselineType as TextBaseline,
    )
    from .core.property.vectorization import Expr, Field, Value
    from .core.property.visual import DashPatternType as DashPattern
    from .core.property_aliases import TextAnchorType as TextAnchor
    from .core.types import FactorSeqType
    from .models.expressions import Expression
    from .models.transforms import Transform

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

type FieldName = str

class ValueDict[ValueType, UnitsType = Never](TypedDict):
    value: ValueType
    transform: NotRequired[Transform]
    units: NotRequired[UnitsType]

class FieldDict[ValueType, UnitsType = Never](TypedDict):
    field: FieldName
    transform: NotRequired[Transform]
    units: NotRequired[UnitsType]

class ExprDict[ValueType, UnitsType = Never](TypedDict):
    expr: Expression
    transform: NotRequired[Transform]
    units: NotRequired[UnitsType]

type VectorInit[ValueType] = Value[ValueType] | Field | Expr
type VectorDict[ValueType, UnitsType = Never] = ValueDict[ValueType, UnitsType] | FieldDict[ValueType, UnitsType] | ExprDict[ValueType, UnitsType]
type VectorLike[ValueType, UnitsType = Never] = VectorInit[ValueType] | VectorDict[ValueType, UnitsType]

type Vectorized[ValueType, UnitsType = Never] = FieldName | ValueType | VectorLike[ValueType, UnitsType]

# Values of data spec properties. Assigned dicts are converted to ``Value``,
# ``Field`` and ``Expr``, expressions are wrapped in ``Expr`` and units are
# moved to ``*_units`` properties. Literal values can be converted, e.g. dates
# to numbers, though values wrapped in ``Value`` are preserved as assigned.
type SpecValue[GetValue, SetValue = GetValue] = FieldName | GetValue | Value[SetValue] | Field | Expr

# Values that can be assigned to data spec properties.
type SpecInput[SetValue, Units = Never] = Vectorized[SetValue, Units] | Expression

type IntArray = npt.NDArray[np.integer]
type FloatArray = npt.NDArray[np.floating]
type NumberArray = FloatArray | npt.NDArray[np.datetime64] | npt.NDArray[np.timedelta64]
type Number1dArray = NumberArray # TODO shape
type Number2dArray = NumberArray # TODO shape
type Number3dArray = NumberArray # TODO shape
type StringArray = npt.NDArray[np.str_]

type DataSpec[T] = SpecInput[T]
type DataSpecWithUnits[T, U] = SpecInput[T, U]

type BoolVal = bool
type BoolSpec = DataSpec[BoolVal]

type IntVal = int
type IntSpec = DataSpec[IntVal]
type IntArg = FieldName | IntVal | IntSpec | Sequence[IntVal] | IntArray

type FloatVal = float
type FloatSpec = DataSpec[FloatVal]
type FloatArg = FieldName | FloatVal | FloatSpec | Sequence[FloatVal] | FloatArray

type NumberVal = float | Datetime | TimeDelta
type NumberSpec = DataSpec[NumberVal]
type NumberArg = FieldName | NumberVal | NumberSpec | Sequence[NumberVal] | NumberArray

type Number1dVal = Sequence[float | Datetime | TimeDelta] | Number1dArray
type Number1dSpec = DataSpec[Number1dVal]
type Number1dArg = FieldName | Number1dVal | Number1dSpec | Sequence[Number1dVal] | Number1dArray

type Number2dVal = Sequence[Number1dVal]
type Number2dSpec = DataSpec[Number2dVal]
type Number2dArg = FieldName | Number2dVal | Number2dSpec | Sequence[Number2dVal] | Number2dArray

type Number3dVal = Sequence[Number2dVal]
type Number3dSpec = DataSpec[Number3dVal]
type Number3dArg = FieldName | Number3dVal | Number3dSpec | Sequence[Number3dVal] | Number3dArray

type PositionArg = NumberArg | FactorSeqType | StringArray
type Position1dArg = Number1dArg | Sequence[FactorSeqType | StringArray]

type Image2dVal = Number2dArray
type Image2dSpec = DataSpec[Image2dVal]
type Image2dArg = FieldName | Image2dSpec | Sequence[Image2dVal]

type Image3dVal = Number3dArray
type Image3dSpec = DataSpec[Image3dVal]
type Image3dArg = FieldName | Image3dSpec | Sequence[Image3dVal]

type SizeVal = NonNegative[float] | Datetime | TimeDelta
type SizeSpec = DataSpec[SizeVal]
type SizeArg = FieldName | SizeVal | Sequence[SizeVal] | SizeSpec | NumberArray

type AlphaVal = FloatVal
type AlphaSpec = FloatSpec
type AlphaArg = FloatArg

type ColorVal = Color | None
type ColorSpec = DataSpec[Color | None]
type ColorArg = FieldName | ColorVal | Sequence[ColorVal] | ColorSpec | npt.NDArray[np.uint8] # TODO

type StringVal = str
type StringSpec = DataSpec[StringVal]
type StringArg = FieldName | StringVal | Sequence[StringVal] | StringSpec | StringArray

type NullStringVal = StringVal | None
type NullStringSpec = DataSpec[NullStringVal]
type NullStringArg = FieldName | NullStringVal | Sequence[NullStringVal] | NullStringSpec | StringArray

type FontSizeVal = FontSize
type FontSizeSpec = DataSpec[FontSizeVal]
type FontSizeArg = FieldName | FontSizeVal | Sequence[FontSizeVal] | FontSizeSpec | StringArray

type FontStyleVal = FontStyle
type FontStyleSpec = DataSpec[FontStyleVal]
type FontStyleArg = FieldName | FontStyleVal | Sequence[FontStyleVal] | FontStyleSpec | StringArray

type TextAlignVal = TextAlign
type TextAlignSpec = DataSpec[TextAlignVal]
type TextAlignArg = FieldName | TextAlignVal | Sequence[TextAlignVal] | TextAlignSpec | StringArray

type TextBaselineVal = TextBaseline
type TextBaselineSpec = DataSpec[TextBaselineVal]
type TextBaselineArg = FieldName | TextBaselineVal | Sequence[TextBaselineVal] | TextBaselineSpec | StringArray

type LineJoinVal = LineJoin
type LineJoinSpec = DataSpec[LineJoinVal]
type LineJoinArg = FieldName | LineJoinVal | Sequence[LineJoinVal] | LineJoinSpec | StringArray

type LineCapVal = LineCap
type LineCapSpec = DataSpec[LineCapVal]
type LineCapArg = FieldName | LineCapVal | Sequence[LineCapVal] | LineCapSpec | StringArray

type DashPatternVal = DashPattern
type DashPatternSpec = DataSpec[DashPatternVal]
type DashPatternArg = FieldName | DashPatternVal | Sequence[DashPatternVal] | DashPatternSpec | StringArray

type HatchPatternVal = HatchPattern | HatchPatternAbbreviation | None
type HatchPatternSpec = DataSpec[HatchPatternVal]
type HatchPatternArg = FieldName | HatchPatternVal | Sequence[HatchPatternVal] | HatchPatternSpec | StringArray

type MarkerVal = MarkerType | str
type MarkerSpec = DataSpec[MarkerVal]
type MarkerArg = FieldName | MarkerVal | Sequence[MarkerVal] | MarkerSpec | StringArray

type TextAnchorVal = TextAnchor
type TextAnchorSpec = DataSpec[TextAnchorVal]
type TextAnchorArg = FieldName | TextAnchorVal | Sequence[TextAnchorVal] | TextAnchorSpec | StringArray

type OutlineShapeNameVal = OutlineShapeName
type OutlineShapeNameSpec = DataSpec[OutlineShapeNameVal]
type OutlineShapeNameArg = FieldName | OutlineShapeNameVal | Sequence[OutlineShapeNameVal] | OutlineShapeNameSpec | StringArray

type AngleVal = float
type AngleSpec = DataSpecWithUnits[AngleVal, AngleUnits]
type AngleArg = FieldName | AngleVal | Sequence[AngleVal] | AngleSpec | FloatArray

type CoordinateVal = float | Datetime | TimeDelta
type CoordinateSpec = DataSpecWithUnits[float | Datetime | TimeDelta, CoordinateUnits]
type CoordinateArg = FieldName | CoordinateVal | CoordinateSpec | Sequence[CoordinateVal] | NumberArray

type DistanceVal = NonNegative[float] | Datetime | TimeDelta
type DistanceSpec = DataSpecWithUnits[DistanceVal, SpatialUnits]
type DistanceArg = FieldName | DistanceVal | DistanceSpec | Sequence[DistanceVal] | NumberArray

type NullDistanceVal = DistanceVal | None
type NullDistanceSpec = DataSpecWithUnits[NullDistanceVal, SpatialUnits]
type NullDistanceArg = FieldName | NullDistanceVal | NullDistanceSpec | Sequence[NullDistanceVal] | NumberArray

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
